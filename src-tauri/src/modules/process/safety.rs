use std::collections::{HashMap, HashSet};

use crate::platform::windows::process::{current_pid, ProcessAccessLevel, RawProcessRecord};
use crate::platform::windows::services::RawWindowsServiceEntry;

use super::dto::TargetSafetyAssessmentDto;

const CRITICAL_SYSTEM_EXE_NAMES: &[&str] = &[
    "csrss.exe",
    "smss.exe",
    "lsass.exe",
    "wininit.exe",
    "services.exe",
    "winlogon.exe",
    "fontdrvhost.exe",
    "lsaiso.exe",
    "registry",
    "memory compression",
];

pub fn is_critical_system_process(rec: &RawProcessRecord) -> bool {
    if rec.pid == 0 || rec.pid == 4 || rec.access_level == ProcessAccessLevel::SystemPseudo {
        return true;
    }
    let lower = rec.name.trim().to_ascii_lowercase();
    let is_session_zero_or_protected =
        rec.session_id == Some(0) || rec.is_protected || rec.requires_elevation;
    if is_session_zero_or_protected && CRITICAL_SYSTEM_EXE_NAMES.iter().any(|k| *k == lower) {
        return true;
    }
    // Never allow terminating Windows System binary under SystemRoot\System32 for critical core binaries.
    if let Some(ref exe) = rec.exe_path {
        let exe_lower = exe.to_ascii_lowercase();
        if exe_lower.contains("\\windows\\system32\\")
            && CRITICAL_SYSTEM_EXE_NAMES.iter().any(|k| *k == lower)
        {
            return true;
        }
    }
    false
}

pub fn assess_process_safety(
    target: &RawProcessRecord,
    all_processes: &[RawProcessRecord],
    services: &[RawWindowsServiceEntry],
) -> TargetSafetyAssessmentDto {
    let self_pid = current_pid();
    let is_self = target.pid == self_pid;
    let is_critical_blocked = is_critical_system_process(target);

    let hosted_services: Vec<String> = services
        .iter()
        .filter(|s| s.pid == Some(target.pid))
        .map(|s| {
            if s.display_name.is_empty() {
                s.service_name.clone()
            } else {
                format!("{} ({})", s.display_name, s.service_name)
            }
        })
        .collect();

    let child_pids = collect_descendant_pids(target.pid, target.creation_time_100ns, all_processes);

    let mut warning_keys = Vec::new();
    if is_self {
        warning_keys.push("process:safety.selfProcess".to_string());
    }
    if is_critical_blocked {
        warning_keys.push("process:safety.criticalSystem".to_string());
    }
    if target.is_protected && !is_critical_blocked {
        warning_keys.push("process:safety.protectedProcess".to_string());
    }
    if hosted_services.len() > 1
        || target.name.eq_ignore_ascii_case("svchost.exe") && !hosted_services.is_empty()
    {
        warning_keys.push("process:safety.sharedServiceHost".to_string());
    }
    if child_pids.len() >= 3 {
        warning_keys.push("process:safety.manyChildren".to_string());
    }
    if target.requires_elevation && !is_critical_blocked {
        warning_keys.push("process:safety.mayRequireElevation".to_string());
    }

    let can_terminate = !is_self && !is_critical_blocked;
    let can_request_close = !is_self && !is_critical_blocked && target.pid > 4;

    TargetSafetyAssessmentDto {
        pid: target.pid,
        can_terminate,
        can_request_close,
        is_self,
        is_critical_blocked,
        is_protected: target.is_protected,
        requires_elevation: target.requires_elevation,
        hosted_services,
        child_pids,
        warning_keys,
    }
}

/// Collects verified descendant PIDs using creation time validation to reject PID reuse & cycles.
pub fn collect_descendant_pids(
    root_pid: u32,
    root_creation_time: Option<u64>,
    all_processes: &[RawProcessRecord],
) -> Vec<u32> {
    let mut children_by_parent: HashMap<u32, Vec<&RawProcessRecord>> = HashMap::new();
    for proc_rec in all_processes {
        if proc_rec.pid == 0 || proc_rec.pid == proc_rec.parent_pid {
            continue;
        }
        children_by_parent
            .entry(proc_rec.parent_pid)
            .or_default()
            .push(proc_rec);
    }

    let mut visited = HashSet::new();
    visited.insert(root_pid);
    let mut queue = Vec::new();
    let mut descendants = Vec::new();

    if let Some(direct) = children_by_parent.get(&root_pid) {
        for child in direct {
            let valid_age = match (root_creation_time, child.creation_time_100ns) {
                (Some(pt), Some(ct)) => ct >= pt,
                _ => true,
            };
            if valid_age && visited.insert(child.pid) {
                descendants.push(child.pid);
                queue.push((child.pid, child.creation_time_100ns));
            }
        }
    }

    while let Some((curr_pid, curr_ct)) = queue.pop() {
        if let Some(next_children) = children_by_parent.get(&curr_pid) {
            for child in next_children {
                let valid_age = match (curr_ct, child.creation_time_100ns) {
                    (Some(pt), Some(ct)) => ct >= pt,
                    _ => true,
                };
                if valid_age && visited.insert(child.pid) {
                    descendants.push(child.pid);
                    queue.push((child.pid, child.creation_time_100ns));
                }
            }
        }
    }

    descendants
}
