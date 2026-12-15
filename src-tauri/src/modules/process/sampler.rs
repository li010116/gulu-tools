use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use crate::platform::windows::network::{
    enumerate_network_endpoints, RawNetworkEndpoint, TcpConnectionState, TransportProtocol,
};
use crate::platform::windows::process::{
    current_pid, enumerate_processes, is_self_elevated, system_cpu_sample, FieldAvailability,
    ProcessAccessLevel, RawProcessRecord,
};
use crate::platform::windows::services::{
    enumerate_services, is_critical_system_service, WindowsServiceState,
};

use super::dto::{
    DevServiceMatchDto, NetworkEndpointDto, ProcessSnapshotDto, ProcessSummaryDto,
    ProcessTreeNodeDto, SystemSnapshotMetricsDto, WindowsServiceDto,
};
use super::safety::{collect_descendant_pids, is_critical_system_process};

const MAX_CONNECTION_FIRST_SEEN: usize = 4096;
const FILETIME_EPOCH_DIFF_100NS: u64 = 116_444_736_000_000_000;

#[derive(Debug, Default)]
pub struct ProcessSamplerState {
    snapshot_seq: AtomicU64,
    prev_wall: Mutex<Option<Instant>>,
    prev_proc_cpu: Mutex<HashMap<(u32, u64), u64>>,
    user_cache: Mutex<HashMap<(u32, u64), String>>,
    first_seen_endpoints: Mutex<HashMap<String, u64>>,
}

fn epoch_ms_now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn filetime_100ns_to_uptime_ms(creation_100ns: Option<u64>, now_ms: u64) -> Option<u64> {
    let ft = creation_100ns?;
    if ft <= FILETIME_EPOCH_DIFF_100NS {
        return None;
    }
    let unix_100ns = ft - FILETIME_EPOCH_DIFF_100NS;
    let create_ms = unix_100ns / 10_000;
    Some(now_ms.saturating_sub(create_ms))
}

pub fn common_port_hint(port: u16) -> Option<&'static str> {
    match port {
        22 => Some("Commonly used by SSH"),
        80 => Some("Commonly used by HTTP"),
        443 => Some("Commonly used by HTTPS"),
        1433 => Some("Commonly used by SQL Server"),
        3000 => Some("Commonly used by Node.js / Dev Server"),
        3306 => Some("Commonly used by MySQL / MariaDB"),
        5173 => Some("Commonly used by Vite Dev Server"),
        5432 => Some("Commonly used by PostgreSQL"),
        6379 => Some("Commonly used by Redis"),
        7000 | 7443 | 7500 => Some("Commonly used by FRP (frps / frpc)"),
        8000 | 8080 => Some("Commonly used by HTTP Proxy / Web Service"),
        27017 => Some("Commonly used by MongoDB"),
        _ => None,
    }
}

/// Identifies common developer stacks ONLY when corroborated by executable name or path.
pub fn identify_dev_service_from_process(
    name: &str,
    exe_path: Option<&str>,
) -> Option<(&'static str, String)> {
    let lower_name = name.trim().to_ascii_lowercase();
    let lower_path = exe_path.unwrap_or("").to_ascii_lowercase();

    if lower_name == "node.exe" || lower_path.ends_with("\\node.exe") {
        return Some(("Node.js", format!("Matched executable '{name}'")));
    }
    if lower_name == "java.exe" || lower_name == "javaw.exe" {
        return Some(("Java", format!("Matched JVM executable '{name}'")));
    }
    if lower_name == "python.exe" || lower_name == "pythonw.exe" || lower_name == "python3.exe" {
        return Some(("Python", format!("Matched Python runtime '{name}'")));
    }
    if lower_name == "dotnet.exe" {
        return Some((".NET", format!("Matched .NET host '{name}'")));
    }
    if lower_name == "mysqld.exe" {
        return Some(("MySQL", format!("Matched database binary '{name}'")));
    }
    if lower_name == "redis-server.exe" {
        return Some(("Redis", format!("Matched database binary '{name}'")));
    }
    if lower_name == "postgres.exe" {
        return Some(("PostgreSQL", format!("Matched database binary '{name}'")));
    }
    if lower_name == "nginx.exe" {
        return Some(("Nginx", format!("Matched web server binary '{name}'")));
    }
    if lower_name == "docker.exe"
        || lower_name == "dockerd.exe"
        || lower_name == "com.docker.backend.exe"
    {
        return Some(("Docker", format!("Matched Docker binary '{name}'")));
    }
    if lower_name == "frpc.exe" || lower_name == "frps.exe" {
        return Some(("FRPC", format!("Matched FRP tunnel binary '{name}'")));
    }
    None
}

pub fn endpoint_identity_key(ep: &RawNetworkEndpoint) -> String {
    let proto = match ep.protocol {
        TransportProtocol::Tcp => "tcp",
        TransportProtocol::Udp => "udp",
    };
    let fam = match ep.family {
        crate::platform::windows::network::AddressFamilyKind::Ipv4 => "v4",
        crate::platform::windows::network::AddressFamilyKind::Ipv6 => "v6",
    };
    format!(
        "{}:{}:{}:{}:{}:{}:{}",
        proto,
        fam,
        ep.local_addr,
        ep.local_port,
        ep.remote_addr.as_deref().unwrap_or("*"),
        ep.remote_port.unwrap_or(0),
        ep.pid
    )
}

impl ProcessSamplerState {
    pub fn collect_snapshot(&self) -> ProcessSnapshotDto {
        let now_ms = epoch_ms_now();
        let seq = self.snapshot_seq.fetch_add(1, Ordering::Relaxed) + 1;

        let sys_sample = system_cpu_sample();
        let logical_processors = sys_sample.map(|s| s.logical_processors).unwrap_or(1).max(1);

        let raw_processes = {
            let mut cache = self.user_cache.lock().unwrap_or_else(|p| p.into_inner());
            enumerate_processes(&mut cache)
        };
        let raw_endpoints = enumerate_network_endpoints();
        let raw_services = enumerate_services();

        // CPU delta accounting with sleep/time-jump/PID-reuse protection.
        let now_instant = Instant::now();
        let wall_delta_100ns: Option<u64> = {
            let mut prev = self.prev_wall.lock().unwrap_or_else(|p| p.into_inner());
            let delta = prev.and_then(|last| {
                let elapsed = now_instant.saturating_duration_since(last);
                let secs = elapsed.as_secs_f64();
                // Ignore sub-50ms duplicate calls or sleep-resume jumps (> 120s).
                if !(0.05..=120.0).contains(&secs) {
                    None
                } else {
                    Some((secs * 10_000_000.0) as u64)
                }
            });
            *prev = Some(now_instant);
            delta
        };

        let mut next_cpu_map: HashMap<(u32, u64), u64> =
            HashMap::with_capacity(raw_processes.len());
        let prev_cpu_snapshot = {
            let guard = self.prev_proc_cpu.lock().unwrap_or_else(|p| p.into_inner());
            guard.clone()
        };

        // Group services and endpoints by PID cleanly.
        let mut services_by_pid: HashMap<u32, Vec<String>> = HashMap::new();
        for svc in &raw_services {
            if let Some(pid) = svc.pid {
                services_by_pid
                    .entry(pid)
                    .or_default()
                    .push(svc.service_name.clone());
            }
        }

        let mut listen_count_by_pid: HashMap<u32, usize> = HashMap::new();
        let mut estab_count_by_pid: HashMap<u32, usize> = HashMap::new();
        let mut listen_ports_by_pid: HashMap<u32, Vec<u16>> = HashMap::new();
        for ep in &raw_endpoints {
            if ep.is_listening {
                *listen_count_by_pid.entry(ep.pid).or_insert(0) += 1;
                listen_ports_by_pid
                    .entry(ep.pid)
                    .or_default()
                    .push(ep.local_port);
            }
            if ep.tcp_state == Some(TcpConnectionState::Established) {
                *estab_count_by_pid.entry(ep.pid).or_insert(0) += 1;
            }
        }

        // Map known PIDs + creation times for parent validation.
        let pid_creation_map: HashMap<u32, Option<u64>> = raw_processes
            .iter()
            .map(|p| (p.pid, p.creation_time_100ns))
            .collect();

        let self_pid = current_pid();
        let mut any_cpu_ready = false;
        let mut accessible_count = 0usize;
        let mut total_threads = 0u64;

        let mut proc_by_pid: HashMap<u32, ProcessSummaryDto> =
            HashMap::with_capacity(raw_processes.len());
        let mut processes = Vec::with_capacity(raw_processes.len());
        let mut dev_services = Vec::new();

        for rec in &raw_processes {
            total_threads += rec.thread_count as u64;
            if rec.access_level == ProcessAccessLevel::FullQuery
                || rec.access_level == ProcessAccessLevel::Limited
            {
                accessible_count += 1;
            }

            let (cpu_total_percent, cpu_single_core_percent, cpu_status) = match (
                rec.creation_time_100ns,
                rec.kernel_time_100ns,
                rec.user_time_100ns,
            ) {
                (Some(ct), Some(k), Some(u)) => {
                    let total_proc_100ns = k.saturating_add(u);
                    next_cpu_map.insert((rec.pid, ct), total_proc_100ns);
                    if let (Some(wall_100ns), Some(&prev_total)) =
                        (wall_delta_100ns, prev_cpu_snapshot.get(&(rec.pid, ct)))
                    {
                        let delta = total_proc_100ns.saturating_sub(prev_total);
                        let single = (delta as f64 / wall_100ns as f64) * 100.0;
                        let single_clamped = single.clamp(0.0, 100.0 * logical_processors as f64);
                        let total = (single_clamped / logical_processors as f64).clamp(0.0, 100.0);
                        any_cpu_ready = true;
                        (
                            Some((total * 100.0).round() / 100.0),
                            Some((single_clamped * 100.0).round() / 100.0),
                            FieldAvailability::Available,
                        )
                    } else {
                        (None, None, FieldAvailability::Sampling)
                    }
                }
                _ => {
                    let status = if rec.access_level == ProcessAccessLevel::ProtectedOrDenied
                        || rec.access_level == ProcessAccessLevel::SystemPseudo
                    {
                        FieldAvailability::PermissionDenied
                    } else {
                        FieldAvailability::Unavailable
                    };
                    (None, None, status)
                }
            };

            let memory_status = if rec.working_set_bytes.is_some() {
                FieldAvailability::Available
            } else if rec.access_level == ProcessAccessLevel::ProtectedOrDenied
                || rec.access_level == ProcessAccessLevel::SystemPseudo
            {
                FieldAvailability::PermissionDenied
            } else {
                FieldAvailability::Unavailable
            };

            let parent_valid = if rec.parent_pid == 0 || rec.parent_pid == rec.pid {
                false
            } else if let Some(parent_ct) = pid_creation_map.get(&rec.parent_pid) {
                match (*parent_ct, rec.creation_time_100ns) {
                    (Some(pt), Some(ct)) => ct >= pt,
                    _ => true,
                }
            } else {
                false
            };

            let service_names = services_by_pid.get(&rec.pid).cloned().unwrap_or_default();
            let dev_match = identify_dev_service_from_process(&rec.name, rec.exe_path.as_deref());
            let dev_service_hint = dev_match.as_ref().map(|(kind, _)| (*kind).to_string());

            let listening_port_count = listen_count_by_pid.get(&rec.pid).copied().unwrap_or(0);
            let established_connection_count =
                estab_count_by_pid.get(&rec.pid).copied().unwrap_or(0);

            if let Some((kind, evidence)) = dev_match {
                let mut ports = listen_ports_by_pid
                    .get(&rec.pid)
                    .cloned()
                    .unwrap_or_default();
                ports.sort_unstable();
                ports.dedup();
                dev_services.push(DevServiceMatchDto {
                    kind: kind.to_string(),
                    pid: rec.pid,
                    process_name: rec.name.clone(),
                    exe_path: rec.exe_path.clone(),
                    evidence,
                    listening_ports: ports,
                });
            }

            let exe_name = rec
                .exe_path
                .as_deref()
                .and_then(|p| p.rsplit(['\\', '/']).next())
                .filter(|s| !s.is_empty())
                .unwrap_or(&rec.name)
                .to_string();

            let summary = ProcessSummaryDto {
                pid: rec.pid,
                parent_pid: rec.parent_pid,
                parent_valid,
                name: rec.name.clone(),
                exe_name,
                exe_path: rec.exe_path.clone(),
                exe_path_status: rec.exe_path_status,
                creation_time_100ns: rec.creation_time_100ns,
                uptime_ms: filetime_100ns_to_uptime_ms(rec.creation_time_100ns, now_ms),
                user_name: rec.user_name.clone(),
                user_status: rec.user_status,
                session_id: rec.session_id,
                arch: rec.arch.clone(),
                cpu_total_percent,
                cpu_single_core_percent,
                cpu_status,
                working_set_bytes: rec.working_set_bytes,
                private_bytes: rec.private_bytes,
                memory_status,
                thread_count: rec.thread_count,
                handle_count: rec.handle_count,
                io_read_bytes: rec.io_read_bytes,
                io_write_bytes: rec.io_write_bytes,
                listening_port_count,
                established_connection_count,
                service_names,
                dev_service_hint,
                access_level: rec.access_level,
                is_protected: rec.is_protected,
                is_critical_blocked: is_critical_system_process(rec),
                requires_elevation: rec.requires_elevation,
                is_self: rec.pid == self_pid,
            };
            proc_by_pid.insert(summary.pid, summary.clone());
            processes.push(summary);
        }

        {
            let mut prev_cpu_guard = self.prev_proc_cpu.lock().unwrap_or_else(|p| p.into_inner());
            *prev_cpu_guard = next_cpu_map;
        }

        // Update first_observed_ms cache for connections.
        let endpoints: Vec<NetworkEndpointDto> = {
            let mut seen_guard = self
                .first_seen_endpoints
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            let mut current_keys = HashSet::with_capacity(raw_endpoints.len());
            let mut list = Vec::with_capacity(raw_endpoints.len());

            for ep in &raw_endpoints {
                let id = endpoint_identity_key(ep);
                current_keys.insert(id.clone());
                let first_observed_ms = *seen_guard.entry(id.clone()).or_insert(now_ms);
                let proc_info = proc_by_pid.get(&ep.pid);
                list.push(NetworkEndpointDto {
                    id,
                    protocol: ep.protocol,
                    family: ep.family,
                    local_addr: ep.local_addr.clone(),
                    local_port: ep.local_port,
                    remote_addr: ep.remote_addr.clone(),
                    remote_port: ep.remote_port,
                    pid: ep.pid,
                    process_name: proc_info.map(|p| p.name.clone()),
                    process_exe_path: proc_info.and_then(|p| p.exe_path.clone()),
                    process_user: proc_info.and_then(|p| p.user_name.clone()),
                    process_creation_time_100ns: proc_info.and_then(|p| p.creation_time_100ns),
                    tcp_state: ep.tcp_state,
                    is_listening: ep.is_listening,
                    bind_scope: ep.bind_scope,
                    service_names: proc_info
                        .map(|p| p.service_names.clone())
                        .unwrap_or_default(),
                    dev_service_hint: proc_info.and_then(|p| p.dev_service_hint.clone()),
                    common_port_hint: common_port_hint(ep.local_port).map(str::to_string),
                    first_observed_ms,
                });
            }

            if seen_guard.len() > MAX_CONNECTION_FIRST_SEEN {
                seen_guard.retain(|k, _| current_keys.contains(k));
            }
            list
        };

        let services: Vec<WindowsServiceDto> = raw_services
            .into_iter()
            .map(|svc| {
                let process_name = svc
                    .pid
                    .and_then(|pid| proc_by_pid.get(&pid).map(|p| p.name.clone()));
                let critical = is_critical_system_service(&svc.service_name);
                WindowsServiceDto {
                    service_name: svc.service_name,
                    display_name: svc.display_name,
                    state: svc.state,
                    pid: svc.pid,
                    process_name,
                    service_type_label: svc.service_type_label,
                    can_stop: svc.can_stop && !critical,
                    is_protected_critical: critical,
                }
            })
            .collect();

        let tcp_listening_count = endpoints
            .iter()
            .filter(|e| e.protocol == TransportProtocol::Tcp && e.is_listening)
            .count();
        let udp_bound_count = endpoints
            .iter()
            .filter(|e| e.protocol == TransportProtocol::Udp)
            .count();
        let ipv4_endpoint_count = endpoints
            .iter()
            .filter(|e| e.family == crate::platform::windows::network::AddressFamilyKind::Ipv4)
            .count();
        let ipv6_endpoint_count = endpoints
            .iter()
            .filter(|e| e.family == crate::platform::windows::network::AddressFamilyKind::Ipv6)
            .count();
        let tcp_established_count = endpoints
            .iter()
            .filter(|e| e.tcp_state == Some(TcpConnectionState::Established))
            .count();
        let running_services_count = services
            .iter()
            .filter(|s| s.state == WindowsServiceState::Running)
            .count();

        ProcessSnapshotDto {
            snapshot_seq: seq,
            metrics: SystemSnapshotMetricsDto {
                total_processes: processes.len(),
                accessible_processes: accessible_count,
                total_threads,
                logical_processors,
                cpu_sampling_ready: any_cpu_ready,
                tcp_listening_count,
                udp_bound_count,
                ipv4_endpoint_count,
                ipv6_endpoint_count,
                tcp_established_count,
                running_services_count,
                self_pid,
                self_elevated: is_self_elevated(),
                sampled_at_ms: now_ms,
            },
            processes,
            endpoints,
            services,
            dev_services,
        }
    }
}

/// Builds a cycle-free process tree checking parent existence and creation time ordering.
pub fn build_process_tree(processes: &[ProcessSummaryDto]) -> Vec<ProcessTreeNodeDto> {
    let by_pid: HashMap<u32, &ProcessSummaryDto> = processes.iter().map(|p| (p.pid, p)).collect();
    let mut children_map: HashMap<u32, Vec<u32>> = HashMap::new();
    let mut root_pids = Vec::new();
    let mut parent_status_by_pid: HashMap<u32, &'static str> = HashMap::new();

    for p in processes {
        if p.pid == 0 || p.parent_pid == 0 || p.parent_pid == p.pid {
            root_pids.push(p.pid);
            parent_status_by_pid.insert(p.pid, "root");
            continue;
        }
        if let Some(parent) = by_pid.get(&p.parent_pid) {
            let valid_age = match (parent.creation_time_100ns, p.creation_time_100ns) {
                (Some(pt), Some(ct)) => ct >= pt,
                _ => true,
            };
            if valid_age {
                children_map.entry(parent.pid).or_default().push(p.pid);
                parent_status_by_pid.insert(p.pid, "linked");
            } else {
                root_pids.push(p.pid);
                parent_status_by_pid.insert(p.pid, "pidReusedOrUnverified");
            }
        } else {
            root_pids.push(p.pid);
            parent_status_by_pid.insert(p.pid, "parentExited");
        }
    }

    root_pids.sort_unstable();
    let mut visited = HashSet::new();

    fn build_node(
        pid: u32,
        by_pid: &HashMap<u32, &ProcessSummaryDto>,
        children_map: &HashMap<u32, Vec<u32>>,
        parent_status_by_pid: &HashMap<u32, &'static str>,
        visited: &mut HashSet<u32>,
    ) -> Option<ProcessTreeNodeDto> {
        if !visited.insert(pid) {
            return None;
        }
        let p = by_pid.get(&pid)?;
        let mut child_pids = children_map.get(&pid).cloned().unwrap_or_default();
        child_pids.sort_unstable();
        let mut children = Vec::new();
        for cpid in child_pids {
            if let Some(node) =
                build_node(cpid, by_pid, children_map, parent_status_by_pid, visited)
            {
                children.push(node);
            }
        }
        Some(ProcessTreeNodeDto {
            pid: p.pid,
            parent_pid: p.parent_pid,
            name: p.name.clone(),
            exe_path: p.exe_path.clone(),
            creation_time_100ns: p.creation_time_100ns,
            cpu_total_percent: p.cpu_total_percent,
            working_set_bytes: p.working_set_bytes,
            listening_port_count: p.listening_port_count,
            service_count: p.service_names.len(),
            is_protected: p.is_protected,
            is_critical_blocked: p.is_critical_blocked,
            is_self: p.is_self,
            parent_status: (*parent_status_by_pid.get(&pid).unwrap_or(&"root")).to_string(),
            children,
        })
    }

    let mut roots = Vec::new();
    for root in root_pids {
        if let Some(node) = build_node(
            root,
            &by_pid,
            &children_map,
            &parent_status_by_pid,
            &mut visited,
        ) {
            roots.push(node);
        }
    }

    // Any residual cycle members become top-level roots safely.
    let mut residual: Vec<u32> = processes
        .iter()
        .map(|p| p.pid)
        .filter(|pid| !visited.contains(pid))
        .collect();
    residual.sort_unstable();
    for rpid in residual {
        if let Some(node) = build_node(
            rpid,
            &by_pid,
            &children_map,
            &parent_status_by_pid,
            &mut visited,
        ) {
            roots.push(node);
        }
    }
    roots
}

#[allow(dead_code)]
fn _keep_descendants_used(records: &[RawProcessRecord]) -> Vec<u32> {
    collect_descendant_pids(0, None, records)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::windows::process::ProcessAccessLevel;

    fn sample_summary(pid: u32, parent_pid: u32, creation_time: u64) -> ProcessSummaryDto {
        ProcessSummaryDto {
            pid,
            parent_pid,
            parent_valid: true,
            name: format!("proc-{pid}.exe"),
            exe_name: format!("proc-{pid}.exe"),
            exe_path: None,
            exe_path_status: FieldAvailability::Available,
            creation_time_100ns: Some(creation_time),
            uptime_ms: Some(1000),
            user_name: None,
            user_status: FieldAvailability::Available,
            session_id: Some(1),
            arch: Some("x64".to_string()),
            cpu_total_percent: Some(0.0),
            cpu_single_core_percent: Some(0.0),
            cpu_status: FieldAvailability::Available,
            working_set_bytes: Some(1024),
            private_bytes: Some(1024),
            memory_status: FieldAvailability::Available,
            thread_count: 1,
            handle_count: Some(10),
            io_read_bytes: None,
            io_write_bytes: None,
            listening_port_count: 0,
            established_connection_count: 0,
            service_names: vec![],
            dev_service_hint: None,
            access_level: ProcessAccessLevel::FullQuery,
            is_protected: false,
            is_critical_blocked: false,
            requires_elevation: false,
            is_self: false,
        }
    }

    #[test]
    fn tree_builder_breaks_cycles_and_detects_pid_reuse_timestamps() {
        let mut p1 = sample_summary(100, 999, 5000);
        p1.parent_pid = 200; // Cycle 100 <-> 200
        let p2 = sample_summary(200, 100, 5000);
        // Child 300 claims parent 100, but 300 was created BEFORE 100 -> PID reuse!
        let p3 = sample_summary(300, 100, 1000);
        let tree = build_process_tree(&[p1, p2, p3]);
        assert!(!tree.is_empty());
        let p3_root = tree.iter().find(|n| n.pid == 300);
        assert!(p3_root.is_some());
        assert_eq!(
            p3_root.map(|n| n.parent_status.as_str()),
            Some("pidReusedOrUnverified")
        );
    }

    #[test]
    fn dev_service_detection_requires_executable_evidence() {
        assert_eq!(
            identify_dev_service_from_process(
                "node.exe",
                Some("C:\\Program Files\\nodejs\\node.exe")
            )
            .map(|v| v.0),
            Some("Node.js")
        );
        assert!(identify_dev_service_from_process("randomapp.exe", None).is_none());
    }
}
