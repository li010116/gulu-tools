use std::collections::HashSet;
use std::fs;
use std::thread;
use std::time::Duration;

use tauri::AppHandle;

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::logging::{log_event, LogLevel};
use crate::platform::windows::dialog::pick_save_file_dialog;
use crate::platform::windows::icons::ProcessIconCacheState;
use crate::platform::windows::process::{
    collect_process_details, current_pid, enumerate_processes, open_file_location,
    request_graceful_close, terminate_verified_process, WinControlOutcome,
};
use crate::platform::windows::services::{
    control_windows_service, query_service_details, WinServiceControlResult,
};

use super::diagnostics::{diagnose_port_in_snapshot, execute_port_release, lookup_in_snapshot};
use super::dto::{
    PortDiagnosticsReportDto, PortLookupResultDto, PortReleaseRequest, PortReleaseResultDto,
    ProcessActionOutcome, ProcessActionResultDto, ProcessControlRequest, ProcessDetailsDto,
    ProcessExportRequest, ProcessExportResultDto, ProcessOperationLogDto, ProcessSnapshotDto,
    ProcessTreeNodeDto, ServiceControlResultDto, WindowsServiceDetailsDto,
};
use super::operations::{escape_csv_cell, ProcessOperationsStore};
use super::safety::{assess_process_safety, collect_descendant_pids, is_critical_system_process};
use super::sampler::{build_process_tree, ProcessSamplerState};

#[derive(Debug, Default)]
pub struct ProcessModuleState {
    pub sampler: ProcessSamplerState,
    pub icons: ProcessIconCacheState,
    pub operations: ProcessOperationsStore,
}

impl ProcessModuleState {
    pub fn get_snapshot(&self) -> ProcessSnapshotDto {
        self.sampler.collect_snapshot()
    }

    pub fn get_tree(&self) -> Vec<ProcessTreeNodeDto> {
        let snapshot = self.sampler.collect_snapshot();
        build_process_tree(&snapshot.processes)
    }

    pub fn get_details(&self, pid: u32) -> ProcessDetailsDto {
        let snapshot = self.sampler.collect_snapshot();
        let raw_details = collect_process_details(pid);

        let summary = snapshot.processes.iter().find(|p| p.pid == pid).cloned();
        let parent_summary = summary.as_ref().filter(|s| s.parent_valid).and_then(|s| {
            snapshot
                .processes
                .iter()
                .find(|p| p.pid == s.parent_pid)
                .cloned()
        });
        let children: Vec<_> = snapshot
            .processes
            .iter()
            .filter(|p| p.parent_valid && p.parent_pid == pid)
            .cloned()
            .collect();
        let endpoints: Vec<_> = snapshot
            .endpoints
            .iter()
            .filter(|e| e.pid == pid)
            .cloned()
            .collect();
        let services: Vec<_> = snapshot
            .services
            .iter()
            .filter(|s| s.pid == Some(pid))
            .cloned()
            .collect();

        let mut dummy_cache = std::collections::HashMap::new();
        let raw_all = enumerate_processes(&mut dummy_cache);
        let raw_services = crate::platform::windows::services::enumerate_services();
        let safety = if let Some(raw_target) = raw_all.iter().find(|p| p.pid == pid) {
            assess_process_safety(raw_target, &raw_all, &raw_services)
        } else {
            super::dto::TargetSafetyAssessmentDto {
                pid,
                can_terminate: false,
                can_request_close: false,
                is_self: pid == current_pid(),
                is_critical_blocked: pid <= 4,
                is_protected: false,
                requires_elevation: false,
                hosted_services: Vec::new(),
                child_pids: Vec::new(),
                warning_keys: vec!["process:safety.targetExited".to_string()],
            }
        };

        ProcessDetailsDto {
            pid,
            exists: raw_details.exists,
            summary,
            creation_time_100ns: raw_details.creation_time_100ns,
            exe_path: raw_details.exe_path,
            command_line: raw_details.command_line,
            command_line_status: raw_details.command_line_status,
            file_version: raw_details.file_version,
            file_description: raw_details.file_description,
            product_name: raw_details.product_name,
            company_name: raw_details.company_name,
            signature_status: raw_details.signature_status,
            window_count: raw_details.window_count,
            is_elevated: raw_details.is_elevated,
            parent_summary,
            children,
            endpoints,
            services,
            safety,
        }
    }

    pub fn get_icon(&self, exe_path: &str) -> Option<String> {
        self.icons.resolve_icon(exe_path)
    }

    pub fn open_location(&self, exe_path: &str) -> AppResult<()> {
        open_file_location(exe_path).map_err(|msg| {
            AppError::new(ErrorCode::NotFound)
                .with_message_key("process:errors.openLocationFailed")
                .with_params(serde_json::json!({ "detail": msg }))
        })
    }

    pub fn request_close(
        &self,
        app: &AppHandle,
        req: &ProcessControlRequest,
        retention_days: u32,
    ) -> ProcessActionResultDto {
        let mut cache = std::collections::HashMap::new();
        let all = enumerate_processes(&mut cache);
        let Some(target) = all.iter().find(|p| p.pid == req.pid) else {
            return ProcessActionResultDto {
                outcome: ProcessActionOutcome::ProcessExited,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![],
                message_key: "process:outcomes.processExited".to_string(),
                detail: None,
            };
        };

        if req.pid == current_pid() || is_critical_system_process(target) {
            self.operations.record(
                app,
                "request_close",
                &format!("{} (PID {})", target.name, req.pid),
                "blockedCritical",
                None,
                retention_days,
            );
            return ProcessActionResultDto {
                outcome: ProcessActionOutcome::BlockedCritical,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.blockedCritical".to_string(),
                detail: None,
            };
        }

        let res = match request_graceful_close(req.pid, req.expected_creation_time_100ns) {
            WinControlOutcome::Signaled { windows_signaled } => ProcessActionResultDto {
                outcome: ProcessActionOutcome::GracefulSignaled,
                pid: req.pid,
                affected_pids: vec![req.pid],
                failed_pids: vec![],
                message_key: "process:outcomes.gracefulSignaled".to_string(),
                detail: Some(format!("{windows_signaled} window(s) signaled")),
            },
            WinControlOutcome::NoCloseWindow => ProcessActionResultDto {
                outcome: ProcessActionOutcome::NoCloseWindow,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.noCloseWindow".to_string(),
                detail: None,
            },
            WinControlOutcome::PermissionDenied => ProcessActionResultDto {
                outcome: ProcessActionOutcome::PermissionDenied,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.permissionDenied".to_string(),
                detail: None,
            },
            WinControlOutcome::IdentityMismatch => ProcessActionResultDto {
                outcome: ProcessActionOutcome::TargetIdentityChanged,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.identityChanged".to_string(),
                detail: None,
            },
            WinControlOutcome::NotFound => ProcessActionResultDto {
                outcome: ProcessActionOutcome::ProcessExited,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![],
                message_key: "process:outcomes.processExited".to_string(),
                detail: None,
            },
            WinControlOutcome::Terminated => ProcessActionResultDto {
                outcome: ProcessActionOutcome::Terminated,
                pid: req.pid,
                affected_pids: vec![req.pid],
                failed_pids: vec![],
                message_key: "process:outcomes.terminated".to_string(),
                detail: None,
            },
            WinControlOutcome::Failed(msg) => ProcessActionResultDto {
                outcome: ProcessActionOutcome::Failed,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.failed".to_string(),
                detail: Some(msg),
            },
        };

        self.operations.record(
            app,
            "request_close",
            &format!("{} (PID {})", target.name, req.pid),
            &format!("{:?}", res.outcome),
            res.detail.clone(),
            retention_days,
        );
        res
    }

    pub fn terminate_single(
        &self,
        app: &AppHandle,
        req: &ProcessControlRequest,
        retention_days: u32,
    ) -> ProcessActionResultDto {
        let mut cache = std::collections::HashMap::new();
        let all = enumerate_processes(&mut cache);
        let Some(target) = all.iter().find(|p| p.pid == req.pid) else {
            return ProcessActionResultDto {
                outcome: ProcessActionOutcome::ProcessExited,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![],
                message_key: "process:outcomes.processExited".to_string(),
                detail: None,
            };
        };

        if req.pid == current_pid() || is_critical_system_process(target) {
            self.operations.record(
                app,
                "terminate_process",
                &format!("{} (PID {})", target.name, req.pid),
                "blockedCritical",
                None,
                retention_days,
            );
            return ProcessActionResultDto {
                outcome: ProcessActionOutcome::BlockedCritical,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.blockedCritical".to_string(),
                detail: None,
            };
        }

        let res = match terminate_verified_process(req.pid, req.expected_creation_time_100ns) {
            WinControlOutcome::Terminated => ProcessActionResultDto {
                outcome: ProcessActionOutcome::Terminated,
                pid: req.pid,
                affected_pids: vec![req.pid],
                failed_pids: vec![],
                message_key: "process:outcomes.terminated".to_string(),
                detail: None,
            },
            WinControlOutcome::PermissionDenied => ProcessActionResultDto {
                outcome: ProcessActionOutcome::PermissionDenied,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.permissionDenied".to_string(),
                detail: None,
            },
            WinControlOutcome::IdentityMismatch => ProcessActionResultDto {
                outcome: ProcessActionOutcome::TargetIdentityChanged,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.identityChanged".to_string(),
                detail: None,
            },
            WinControlOutcome::NotFound => ProcessActionResultDto {
                outcome: ProcessActionOutcome::ProcessExited,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![],
                message_key: "process:outcomes.processExited".to_string(),
                detail: None,
            },
            WinControlOutcome::Failed(msg) => ProcessActionResultDto {
                outcome: ProcessActionOutcome::Failed,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![req.pid],
                message_key: "process:outcomes.failed".to_string(),
                detail: Some(msg),
            },
            WinControlOutcome::Signaled { .. } | WinControlOutcome::NoCloseWindow => {
                ProcessActionResultDto {
                    outcome: ProcessActionOutcome::Failed,
                    pid: req.pid,
                    affected_pids: vec![],
                    failed_pids: vec![req.pid],
                    message_key: "process:outcomes.failed".to_string(),
                    detail: None,
                }
            }
        };

        log_event(
            LogLevel::Info,
            "modules::process",
            &format!("terminate pid={} outcome={:?}", req.pid, res.outcome),
        );
        self.operations.record(
            app,
            "terminate_process",
            &format!("{} (PID {})", target.name, req.pid),
            &format!("{:?}", res.outcome),
            res.detail.clone(),
            retention_days,
        );
        res
    }

    pub fn terminate_tree(
        &self,
        app: &AppHandle,
        req: &ProcessControlRequest,
        retention_days: u32,
    ) -> ProcessActionResultDto {
        let mut cache = std::collections::HashMap::new();
        let all = enumerate_processes(&mut cache);
        let Some(root) = all.iter().find(|p| p.pid == req.pid) else {
            return ProcessActionResultDto {
                outcome: ProcessActionOutcome::ProcessExited,
                pid: req.pid,
                affected_pids: vec![],
                failed_pids: vec![],
                message_key: "process:outcomes.processExited".to_string(),
                detail: None,
            };
        };

        if let Some(expected_ct) = req.expected_creation_time_100ns {
            if root.creation_time_100ns != Some(expected_ct) {
                return ProcessActionResultDto {
                    outcome: ProcessActionOutcome::TargetIdentityChanged,
                    pid: req.pid,
                    affected_pids: vec![],
                    failed_pids: vec![req.pid],
                    message_key: "process:outcomes.identityChanged".to_string(),
                    detail: None,
                };
            }
        }

        let self_pid = current_pid();
        let descendants = collect_descendant_pids(req.pid, root.creation_time_100ns, &all);

        // Terminate bottom-up (children first, then root), checking safety per node.
        let mut ordered: Vec<u32> = descendants.into_iter().rev().collect();
        ordered.push(req.pid);

        let mut affected_pids = Vec::new();
        let mut failed_pids = Vec::new();

        for target_pid in ordered {
            if target_pid == self_pid {
                failed_pids.push(target_pid);
                continue;
            }
            let Some(rec) = all.iter().find(|p| p.pid == target_pid) else {
                continue;
            };
            if is_critical_system_process(rec) {
                failed_pids.push(target_pid);
                continue;
            }
            match terminate_verified_process(target_pid, rec.creation_time_100ns) {
                WinControlOutcome::Terminated | WinControlOutcome::NotFound => {
                    affected_pids.push(target_pid);
                }
                _ => {
                    failed_pids.push(target_pid);
                }
            }
        }

        thread::sleep(Duration::from_millis(120));
        let outcome = if affected_pids.is_empty() && !failed_pids.is_empty() {
            ProcessActionOutcome::PermissionDenied
        } else {
            ProcessActionOutcome::TreeTerminated
        };

        self.operations.record(
            app,
            "terminate_tree",
            &format!("{} (PID {})", root.name, req.pid),
            &format!(
                "{:?} ({} stopped, {} failed)",
                outcome,
                affected_pids.len(),
                failed_pids.len()
            ),
            None,
            retention_days,
        );

        ProcessActionResultDto {
            outcome,
            pid: req.pid,
            affected_pids,
            failed_pids,
            message_key: "process:outcomes.treeTerminated".to_string(),
            detail: None,
        }
    }

    pub fn lookup_ports(&self, query: &str) -> AppResult<PortLookupResultDto> {
        let snapshot = self.sampler.collect_snapshot();
        lookup_in_snapshot(&snapshot, query)
    }

    pub fn diagnose_port(&self, port: u16) -> PortDiagnosticsReportDto {
        let snapshot = self.sampler.collect_snapshot();
        diagnose_port_in_snapshot(&snapshot, port)
    }

    pub fn release_port(
        &self,
        app: &AppHandle,
        req: &PortReleaseRequest,
        retention_days: u32,
    ) -> PortReleaseResultDto {
        let result = execute_port_release(req, || self.sampler.collect_snapshot());
        self.operations.record(
            app,
            "port_release",
            &format!("Port {} (PID {})", req.port, req.target_pid),
            &format!("{:?} (free={})", result.outcome, result.port_free_after),
            result.detail.clone(),
            retention_days,
        );
        result
    }

    pub fn get_service_details(&self, service_name: &str) -> AppResult<WindowsServiceDetailsDto> {
        let details = query_service_details(service_name).ok_or_else(|| {
            AppError::new(ErrorCode::NotFound).with_message_key("process:errors.serviceNotFound")
        })?;
        let snap = self.sampler.collect_snapshot();
        let process_name = details.pid.and_then(|pid| {
            snap.processes
                .iter()
                .find(|p| p.pid == pid)
                .map(|p| p.name.clone())
        });
        Ok(WindowsServiceDetailsDto {
            service_name: details.service_name,
            display_name: details.display_name,
            state: details.state,
            pid: details.pid,
            process_name,
            start_type: details.start_type,
            binary_path: details.binary_path,
            account_name: details.account_name,
            description: details.description,
            can_control: details.can_control,
            is_protected_critical: details.is_protected_critical,
            access_denied: details.access_denied,
        })
    }

    pub fn control_service(
        &self,
        app: &AppHandle,
        service_name: &str,
        start: bool,
        retention_days: u32,
    ) -> ServiceControlResultDto {
        let op_name = if start {
            "service_start"
        } else {
            "service_stop"
        };
        let res = match control_windows_service(service_name, start) {
            WinServiceControlResult::Succeeded(state) => ServiceControlResultDto {
                service_name: service_name.to_string(),
                succeeded: true,
                permission_denied: false,
                critical_blocked: false,
                new_state: state,
                detail: None,
            },
            WinServiceControlResult::PermissionDenied => ServiceControlResultDto {
                service_name: service_name.to_string(),
                succeeded: false,
                permission_denied: true,
                critical_blocked: false,
                new_state: crate::platform::windows::services::WindowsServiceState::Unknown,
                detail: Some(
                    "Administrator privileges required to control this service.".to_string(),
                ),
            },
            WinServiceControlResult::CriticalBlocked => ServiceControlResultDto {
                service_name: service_name.to_string(),
                succeeded: false,
                permission_denied: false,
                critical_blocked: true,
                new_state: crate::platform::windows::services::WindowsServiceState::Unknown,
                detail: Some("Critical system service cannot be controlled.".to_string()),
            },
            WinServiceControlResult::NotFound => ServiceControlResultDto {
                service_name: service_name.to_string(),
                succeeded: false,
                permission_denied: false,
                critical_blocked: false,
                new_state: crate::platform::windows::services::WindowsServiceState::Unknown,
                detail: Some("Service not found.".to_string()),
            },
            WinServiceControlResult::Failed(err) => ServiceControlResultDto {
                service_name: service_name.to_string(),
                succeeded: false,
                permission_denied: false,
                critical_blocked: false,
                new_state: crate::platform::windows::services::WindowsServiceState::Unknown,
                detail: Some(err),
            },
        };
        self.operations.record(
            app,
            op_name,
            service_name,
            if res.succeeded { "succeeded" } else { "failed" },
            res.detail.clone(),
            retention_days,
        );
        res
    }

    pub fn list_operations(
        &self,
        app: &AppHandle,
        retention_days: u32,
    ) -> Vec<ProcessOperationLogDto> {
        self.operations.list(app, retention_days)
    }

    pub fn clear_operations(&self, app: &AppHandle) {
        self.operations.clear(app);
    }

    pub fn export_snapshot(
        &self,
        app: &AppHandle,
        req: &ProcessExportRequest,
        retention_days: u32,
    ) -> AppResult<ProcessExportResultDto> {
        let ext = match req.format.as_str() {
            "csv" => "csv",
            "txt" => "txt",
            _ => "json",
        };
        let default_name = format!("desktop-tools-{}-export.{ext}", req.scope);
        let filter_label = format!("{} (*.{ext})", ext.to_ascii_uppercase());
        let Some(target_path) =
            pick_save_file_dialog("Export Process Snapshot", &default_name, &filter_label, ext)
        else {
            return Ok(ProcessExportResultDto {
                cancelled: true,
                saved_path: None,
                row_count: 0,
                excluded_sensitive_fields: !req.include_sensitive_fields,
            });
        };

        let snapshot = self.sampler.collect_snapshot();
        let pid_filter: Option<HashSet<u32>> = req
            .pids_filter
            .as_ref()
            .filter(|list| !list.is_empty())
            .map(|list| list.iter().copied().collect());

        let (content, row_count) = build_export_payload(&snapshot, req, pid_filter.as_ref());
        fs::write(&target_path, content).map_err(|err| {
            AppError::new(ErrorCode::StorageError)
                .with_message_key("process:errors.exportWriteFailed")
                .with_params(serde_json::json!({ "detail": err.to_string() }))
        })?;

        let saved_display = target_path.to_string_lossy().into_owned();
        self.operations.record(
            app,
            "export",
            &format!("{} ({} rows)", req.scope, row_count),
            "succeeded",
            None,
            retention_days,
        );

        Ok(ProcessExportResultDto {
            cancelled: false,
            saved_path: Some(saved_display),
            row_count,
            excluded_sensitive_fields: !req.include_sensitive_fields,
        })
    }
}

fn build_export_payload(
    snapshot: &ProcessSnapshotDto,
    req: &ProcessExportRequest,
    pid_filter: Option<&HashSet<u32>>,
) -> (String, usize) {
    let sensitive = req.include_sensitive_fields;
    match req.scope.as_str() {
        "ports" | "connections" => {
            let listening_only = req.scope == "ports";
            let rows: Vec<_> = snapshot
                .endpoints
                .iter()
                .filter(|e| {
                    (!listening_only || e.is_listening)
                        && pid_filter.as_ref().map_or(true, |f| f.contains(&e.pid))
                })
                .collect();
            let count = rows.len();
            if req.format == "csv" {
                let mut lines = vec![
                    "protocol,family,localAddr,localPort,remoteAddr,remotePort,pid,processName,state,bindScope".to_string()
                ];
                for r in rows {
                    let remote = if sensitive {
                        r.remote_addr.as_deref().unwrap_or("")
                    } else {
                        ""
                    };
                    lines.push(format!(
                        "{},{},{},{},{},{},{},{},{},{}",
                        escape_csv_cell(&format!("{:?}", r.protocol)),
                        escape_csv_cell(&format!("{:?}", r.family)),
                        escape_csv_cell(&r.local_addr),
                        r.local_port,
                        escape_csv_cell(remote),
                        r.remote_port.map(|p| p.to_string()).unwrap_or_default(),
                        r.pid,
                        escape_csv_cell(r.process_name.as_deref().unwrap_or("")),
                        escape_csv_cell(
                            &r.tcp_state
                                .map(|s| format!("{s:?}"))
                                .unwrap_or_else(|| "UDP".to_string())
                        ),
                        escape_csv_cell(&format!("{:?}", r.bind_scope)),
                    ));
                }
                (lines.join("\n"), count)
            } else if req.format == "txt" {
                let lines: Vec<String> = rows
                    .iter()
                    .map(|r| {
                        format!(
                            "{:?}\t{}:{}\tPID:{}\t{}",
                            r.protocol,
                            r.local_addr,
                            r.local_port,
                            r.pid,
                            r.process_name.as_deref().unwrap_or("-")
                        )
                    })
                    .collect();
                (lines.join("\n"), count)
            } else {
                let redacted: Vec<_> = rows
                    .into_iter()
                    .map(|r| {
                        let mut clone = r.clone();
                        if !sensitive {
                            clone.remote_addr = None;
                            clone.process_user = None;
                            clone.process_exe_path = None;
                        }
                        clone
                    })
                    .collect();
                (
                    serde_json::to_string_pretty(&redacted).unwrap_or_else(|_| "[]".to_string()),
                    count,
                )
            }
        }
        _ => {
            let rows: Vec<_> = snapshot
                .processes
                .iter()
                .filter(|p| pid_filter.as_ref().map_or(true, |f| f.contains(&p.pid)))
                .collect();
            let count = rows.len();
            if req.format == "csv" {
                let mut lines = vec![
                    "pid,parentPid,name,cpuTotalPercent,workingSetBytes,threads,listeningPorts,user,exePath".to_string()
                ];
                for p in rows {
                    lines.push(format!(
                        "{},{},{},{},{},{},{},{},{}",
                        p.pid,
                        p.parent_pid,
                        escape_csv_cell(&p.name),
                        p.cpu_total_percent
                            .map(|v| format!("{v:.2}"))
                            .unwrap_or_default(),
                        p.working_set_bytes
                            .map(|v| v.to_string())
                            .unwrap_or_default(),
                        p.thread_count,
                        p.listening_port_count,
                        escape_csv_cell(if sensitive {
                            p.user_name.as_deref().unwrap_or("")
                        } else {
                            "[redacted]"
                        }),
                        escape_csv_cell(if sensitive {
                            p.exe_path.as_deref().unwrap_or("")
                        } else {
                            &p.exe_name
                        }),
                    ));
                }
                (lines.join("\n"), count)
            } else if req.format == "txt" {
                let lines: Vec<String> = rows
                    .iter()
                    .map(|p| {
                        format!(
                            "PID:{}\t{}\tCPU:{}%\tMem:{}B\tPorts:{}",
                            p.pid,
                            p.name,
                            p.cpu_total_percent
                                .map(|v| format!("{v:.2}"))
                                .unwrap_or_else(|| "-".to_string()),
                            p.working_set_bytes.unwrap_or(0),
                            p.listening_port_count
                        )
                    })
                    .collect();
                (lines.join("\n"), count)
            } else {
                let redacted: Vec<_> = rows
                    .into_iter()
                    .map(|p| {
                        let mut clone = p.clone();
                        if !sensitive {
                            clone.user_name = None;
                            clone.exe_path = None;
                        }
                        clone
                    })
                    .collect();
                (
                    serde_json::to_string_pretty(&redacted).unwrap_or_else(|_| "[]".to_string()),
                    count,
                )
            }
        }
    }
}
