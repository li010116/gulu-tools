use std::collections::HashSet;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::thread;
use std::time::Duration;

use crate::core::error::{AppError, ErrorCode};
use crate::platform::windows::network::{
    default_windows_dynamic_port_range, probe_local_bind, TcpConnectionState, TransportProtocol,
};
use crate::platform::windows::process::{
    enumerate_processes, request_graceful_close, terminate_verified_process, WinControlOutcome,
};
use crate::platform::windows::services::{control_windows_service, WinServiceControlResult};

use super::dto::{
    PortDiagnosticsReportDto, PortLookupResultDto, PortReleaseRequest, PortReleaseResultDto,
    ProcessActionOutcome, ProcessSnapshotDto,
};
use super::operations::now_epoch_ms;
use super::safety::is_critical_system_process;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ParsedPortQuery {
    Ports(Vec<u16>),
    Pid(u32),
    ProcessName(String),
}

pub fn parse_port_lookup_query(raw: &str) -> Result<ParsedPortQuery, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(
            AppError::new(ErrorCode::InvalidArgument).with_message_key("process:errors.emptyQuery")
        );
    }

    if let Some(pid_str) = trimmed
        .strip_prefix("pid:")
        .or_else(|| trimmed.strip_prefix("PID:"))
    {
        let pid: u32 = pid_str.trim().parse().map_err(|_| {
            AppError::new(ErrorCode::InvalidArgument).with_message_key("process:errors.invalidPid")
        })?;
        return Ok(ParsedPortQuery::Pid(pid));
    }

    // Check comma-separated ports or range like `3000-3010` or single number.
    let mut ports = Vec::new();
    let mut all_port_tokens = true;
    for part in trimmed.split(',').map(str::trim).filter(|s| !s.is_empty()) {
        if let Some((a, b)) = part.split_once('-') {
            if let (Ok(start), Ok(end)) = (a.trim().parse::<u16>(), b.trim().parse::<u16>()) {
                if start > end || end.saturating_sub(start) > 200 {
                    return Err(AppError::new(ErrorCode::InvalidArgument)
                        .with_message_key("process:errors.invalidPortRange"));
                }
                for p in start..=end {
                    ports.push(p);
                }
            } else {
                all_port_tokens = false;
                break;
            }
        } else if let Ok(p) = part.parse::<u16>() {
            ports.push(p);
        } else {
            all_port_tokens = false;
            break;
        }
    }

    if all_port_tokens && !ports.is_empty() {
        ports.sort_unstable();
        ports.dedup();
        return Ok(ParsedPortQuery::Ports(ports));
    }

    // Fallback: process name substring search.
    Ok(ParsedPortQuery::ProcessName(trimmed.to_ascii_lowercase()))
}

pub fn lookup_in_snapshot(
    snapshot: &ProcessSnapshotDto,
    raw_query: &str,
) -> Result<PortLookupResultDto, AppError> {
    let parsed = parse_port_lookup_query(raw_query)?;
    let (parsed_ports, matched_endpoints) = match &parsed {
        ParsedPortQuery::Ports(ports) => {
            let port_set: HashSet<u16> = ports.iter().copied().collect();
            let eps: Vec<_> = snapshot
                .endpoints
                .iter()
                .filter(|e| port_set.contains(&e.local_port))
                .cloned()
                .collect();
            (ports.clone(), eps)
        }
        ParsedPortQuery::Pid(pid) => {
            let eps: Vec<_> = snapshot
                .endpoints
                .iter()
                .filter(|e| e.pid == *pid)
                .cloned()
                .collect();
            (vec![], eps)
        }
        ParsedPortQuery::ProcessName(needle) => {
            let eps: Vec<_> = snapshot
                .endpoints
                .iter()
                .filter(|e| {
                    e.process_name
                        .as_deref()
                        .map(|n| n.to_ascii_lowercase().contains(needle))
                        .unwrap_or(false)
                })
                .cloned()
                .collect();
            (vec![], eps)
        }
    };

    let matched_pids: HashSet<u32> = matched_endpoints.iter().map(|e| e.pid).collect();
    let processes: Vec<_> = snapshot
        .processes
        .iter()
        .filter(|p| {
            matched_pids.contains(&p.pid)
                || matches!(&parsed, ParsedPortQuery::Pid(target) if p.pid == *target)
                || matches!(&parsed, ParsedPortQuery::ProcessName(needle) if p.name.to_ascii_lowercase().contains(needle))
        })
        .cloned()
        .collect();

    let has_ephemeral_zero =
        parsed_ports.contains(&0) || matched_endpoints.iter().any(|e| e.local_port == 0);

    Ok(PortLookupResultDto {
        query: raw_query.trim().to_string(),
        parsed_ports,
        endpoints: matched_endpoints,
        processes,
        has_ephemeral_zero,
        sampled_at_ms: snapshot.metrics.sampled_at_ms,
    })
}

pub fn diagnose_port_in_snapshot(
    snapshot: &ProcessSnapshotDto,
    port: u16,
) -> PortDiagnosticsReportDto {
    let endpoints: Vec<_> = snapshot
        .endpoints
        .iter()
        .filter(|e| e.local_port == port)
        .cloned()
        .collect();

    let is_occupied_tcp = endpoints
        .iter()
        .any(|e| e.protocol == TransportProtocol::Tcp && e.is_listening);
    let is_occupied_udp = endpoints
        .iter()
        .any(|e| e.protocol == TransportProtocol::Udp);
    let has_time_wait_or_residual = endpoints.iter().any(|e| {
        matches!(
            e.tcp_state,
            Some(
                TcpConnectionState::TimeWait
                    | TcpConnectionState::CloseWait
                    | TcpConnectionState::FinWait1
                    | TcpConnectionState::FinWait2
                    | TcpConnectionState::LastAck
            )
        )
    });

    let related_pids: HashSet<u32> = endpoints.iter().map(|e| e.pid).collect();
    let related_processes: Vec<_> = snapshot
        .processes
        .iter()
        .filter(|p| related_pids.contains(&p.pid))
        .cloned()
        .collect();

    let mut related_services = Vec::new();
    for proc_item in &related_processes {
        for svc_name in &proc_item.service_names {
            if let Some(svc) = snapshot
                .services
                .iter()
                .find(|s| &s.service_name == svc_name)
            {
                related_services.push(svc.clone());
            }
        }
    }

    let dynamic_range = default_windows_dynamic_port_range();
    let in_dynamic_ephemeral_range = port >= dynamic_range.tcp_v4_start;

    // Brief non-blocking bind probe immediately dropped.
    let bind_probes = if port == 0 {
        Vec::new()
    } else {
        vec![
            probe_local_bind(
                TransportProtocol::Tcp,
                IpAddr::V4(Ipv4Addr::LOCALHOST),
                port,
            ),
            probe_local_bind(
                TransportProtocol::Tcp,
                IpAddr::V6(Ipv6Addr::LOCALHOST),
                port,
            ),
            probe_local_bind(
                TransportProtocol::Udp,
                IpAddr::V4(Ipv4Addr::LOCALHOST),
                port,
            ),
        ]
    };

    let mut observation_keys = Vec::new();
    let mut possible_cause_keys = Vec::new();
    let mut recommendation_keys = Vec::new();
    let limitation_keys = vec![
        "process:diagnostics.limitations.probeIsTransient".to_string(),
        "process:diagnostics.limitations.excludedPortsRequireIpHelper".to_string(),
    ];

    if port == 0 {
        observation_keys.push("process:diagnostics.observations.ephemeralZero".to_string());
    }
    if is_occupied_tcp {
        observation_keys.push("process:diagnostics.observations.tcpListening".to_string());
        possible_cause_keys.push("process:diagnostics.causes.activeTcpListener".to_string());
    }
    if is_occupied_udp {
        observation_keys.push("process:diagnostics.observations.udpBound".to_string());
        possible_cause_keys.push("process:diagnostics.causes.activeUdpEndpoint".to_string());
    }
    if has_time_wait_or_residual {
        observation_keys.push("process:diagnostics.observations.residualTcpStates".to_string());
        possible_cause_keys.push("process:diagnostics.causes.timeWaitReuse".to_string());
        recommendation_keys
            .push("process:diagnostics.recommendations.waitTimeWaitOrReuseAddr".to_string());
    }
    if !is_occupied_tcp && !is_occupied_udp && bind_probes.iter().any(|p| !p.bind_succeeded) {
        observation_keys
            .push("process:diagnostics.observations.probeFailedWithoutOwner".to_string());
        possible_cause_keys.push("process:diagnostics.causes.excludedRangeOrPrivilege".to_string());
        recommendation_keys
            .push("process:diagnostics.recommendations.checkExcludedPortsOrChangePort".to_string());
    }
    if in_dynamic_ephemeral_range {
        observation_keys.push("process:diagnostics.observations.inEphemeralRange".to_string());
        possible_cause_keys
            .push("process:diagnostics.causes.ephemeralReservationConflict".to_string());
    }
    if !related_services.is_empty() {
        recommendation_keys
            .push("process:diagnostics.recommendations.stopManagedService".to_string());
    } else if !related_processes.is_empty() {
        recommendation_keys
            .push("process:diagnostics.recommendations.closeOrTerminateOwner".to_string());
    }
    if endpoints.is_empty() && bind_probes.iter().all(|p| p.bind_succeeded) {
        observation_keys.push("process:diagnostics.observations.portCurrentlyBindable".to_string());
    }

    PortDiagnosticsReportDto {
        port,
        sampled_at_ms: snapshot.metrics.sampled_at_ms,
        is_occupied_tcp,
        is_occupied_udp,
        has_time_wait_or_residual,
        in_dynamic_ephemeral_range,
        dynamic_range,
        endpoints,
        related_processes,
        related_services,
        bind_probes,
        observation_keys,
        possible_cause_keys,
        recommendation_keys,
        limitation_keys,
    }
}

pub fn execute_port_release(
    req: &PortReleaseRequest,
    collect_fresh: impl Fn() -> ProcessSnapshotDto,
) -> PortReleaseResultDto {
    let mut cache = std::collections::HashMap::new();
    let live_raw = enumerate_processes(&mut cache);
    let target_raw = live_raw.iter().find(|p| p.pid == req.target_pid);

    let initial_outcome: ProcessActionOutcome = match req.mode.as_str() {
        "service_stop" => {
            let Some(ref svc_name) = req.service_name else {
                return PortReleaseResultDto {
                    port: req.port,
                    target_pid: req.target_pid,
                    outcome: ProcessActionOutcome::Failed,
                    port_free_after: false,
                    remaining_endpoints: Vec::new(),
                    target_still_running: target_raw.is_some(),
                    detail: Some("Missing service name".to_string()),
                    verified_at_ms: now_epoch_ms(),
                };
            };
            match control_windows_service(svc_name, false) {
                WinServiceControlResult::Succeeded(_) => ProcessActionOutcome::GracefulSignaled,
                WinServiceControlResult::CriticalBlocked => ProcessActionOutcome::BlockedCritical,
                WinServiceControlResult::PermissionDenied => ProcessActionOutcome::PermissionDenied,
                WinServiceControlResult::NotFound => ProcessActionOutcome::ProcessExited,
                WinServiceControlResult::Failed(e) => {
                    return PortReleaseResultDto {
                        port: req.port,
                        target_pid: req.target_pid,
                        outcome: ProcessActionOutcome::Failed,
                        port_free_after: false,
                        remaining_endpoints: Vec::new(),
                        target_still_running: target_raw.is_some(),
                        detail: Some(e),
                        verified_at_ms: now_epoch_ms(),
                    };
                }
            }
        }
        "graceful" | "terminate" => {
            let Some(rec) = target_raw else {
                let verified = collect_fresh();
                let remaining: Vec<_> = verified
                    .endpoints
                    .into_iter()
                    .filter(|e| e.local_port == req.port)
                    .collect();
                return PortReleaseResultDto {
                    port: req.port,
                    target_pid: req.target_pid,
                    outcome: ProcessActionOutcome::ProcessExited,
                    port_free_after: remaining.is_empty(),
                    remaining_endpoints: remaining,
                    target_still_running: false,
                    detail: None,
                    verified_at_ms: now_epoch_ms(),
                };
            };

            if is_critical_system_process(rec) {
                return PortReleaseResultDto {
                    port: req.port,
                    target_pid: req.target_pid,
                    outcome: ProcessActionOutcome::BlockedCritical,
                    port_free_after: false,
                    remaining_endpoints: Vec::new(),
                    target_still_running: true,
                    detail: Some("Critical system process cannot be terminated.".to_string()),
                    verified_at_ms: now_epoch_ms(),
                };
            }

            let ctrl_res = if req.mode == "graceful" {
                request_graceful_close(req.target_pid, req.expected_creation_time_100ns)
            } else {
                terminate_verified_process(req.target_pid, req.expected_creation_time_100ns)
            };

            match ctrl_res {
                WinControlOutcome::Signaled { .. } => ProcessActionOutcome::GracefulSignaled,
                WinControlOutcome::Terminated => ProcessActionOutcome::Terminated,
                WinControlOutcome::NoCloseWindow => ProcessActionOutcome::NoCloseWindow,
                WinControlOutcome::NotFound => ProcessActionOutcome::ProcessExited,
                WinControlOutcome::IdentityMismatch => ProcessActionOutcome::TargetIdentityChanged,
                WinControlOutcome::PermissionDenied => ProcessActionOutcome::PermissionDenied,
                WinControlOutcome::Failed(err) => {
                    return PortReleaseResultDto {
                        port: req.port,
                        target_pid: req.target_pid,
                        outcome: ProcessActionOutcome::Failed,
                        port_free_after: false,
                        remaining_endpoints: Vec::new(),
                        target_still_running: true,
                        detail: Some(err),
                        verified_at_ms: now_epoch_ms(),
                    };
                }
            }
        }
        _ => ProcessActionOutcome::Failed,
    };

    if matches!(
        initial_outcome,
        ProcessActionOutcome::NoCloseWindow
            | ProcessActionOutcome::PermissionDenied
            | ProcessActionOutcome::TargetIdentityChanged
            | ProcessActionOutcome::BlockedCritical
            | ProcessActionOutcome::Failed
    ) {
        let verified = collect_fresh();
        let remaining: Vec<_> = verified
            .endpoints
            .into_iter()
            .filter(|e| e.local_port == req.port)
            .collect();
        return PortReleaseResultDto {
            port: req.port,
            target_pid: req.target_pid,
            outcome: initial_outcome,
            port_free_after: remaining.is_empty(),
            remaining_endpoints: remaining,
            target_still_running: verified.processes.iter().any(|p| p.pid == req.target_pid),
            detail: None,
            verified_at_ms: now_epoch_ms(),
        };
    }

    // Re-query OS state after brief grace period to verify true port release!
    thread::sleep(Duration::from_millis(240));
    let after = collect_fresh();
    let remaining_endpoints: Vec<_> = after
        .endpoints
        .iter()
        .filter(|e| e.local_port == req.port && e.is_listening)
        .cloned()
        .collect();
    let target_still_running = after.processes.iter().any(|p| {
        p.pid == req.target_pid && p.creation_time_100ns == req.expected_creation_time_100ns
    });

    let port_free_after = remaining_endpoints.is_empty();
    let final_outcome = if port_free_after {
        if req.mode == "graceful" {
            ProcessActionOutcome::GracefulExited
        } else {
            ProcessActionOutcome::Terminated
        }
    } else if req.mode == "service_stop"
        && req.service_name.as_ref().is_some_and(|svc_name| {
            after.services.iter().any(|s| {
                &s.service_name == svc_name
                    && s.state == crate::platform::windows::services::WindowsServiceState::Running
            })
        })
    {
        ProcessActionOutcome::ServiceRestarted
    } else if remaining_endpoints.iter().any(|e| e.pid != req.target_pid) {
        ProcessActionOutcome::PortStillOccupiedByOther
    } else {
        ProcessActionOutcome::PortNotYetReleased
    };

    PortReleaseResultDto {
        port: req.port,
        target_pid: req.target_pid,
        outcome: final_outcome,
        port_free_after,
        remaining_endpoints,
        target_still_running,
        detail: None,
        verified_at_ms: now_epoch_ms(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_single_list_range_pid_and_name_queries() {
        assert_eq!(
            parse_port_lookup_query("8080").ok(),
            Some(ParsedPortQuery::Ports(vec![8080]))
        );
        assert_eq!(
            parse_port_lookup_query("3000, 5173, 3000").ok(),
            Some(ParsedPortQuery::Ports(vec![3000, 5173]))
        );
        assert_eq!(
            parse_port_lookup_query("3000-3002").ok(),
            Some(ParsedPortQuery::Ports(vec![3000, 3001, 3002]))
        );
        assert_eq!(
            parse_port_lookup_query("pid:1234").ok(),
            Some(ParsedPortQuery::Pid(1234))
        );
        assert_eq!(
            parse_port_lookup_query("node.exe").ok(),
            Some(ParsedPortQuery::ProcessName("node.exe".to_string()))
        );
    }

    #[test]
    fn rejects_empty_or_oversized_port_ranges() {
        assert!(parse_port_lookup_query("   ").is_err());
        assert!(parse_port_lookup_query("1000-2000").is_err());
    }
}
