use std::collections::HashMap;

use crate::storage::database::StoredAlertRule;

use super::models::{AlertRuleRuntimeDto, MonitorSampleDto, QualityTargetStatusDto};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AlertState {
    Normal,
    Pending,
    Firing,
    Recovering,
    Recovered,
    Unknown,
    Disabled,
}

impl AlertState {
    pub fn as_str(self) -> &'static str {
        match self {
            AlertState::Normal => "normal",
            AlertState::Pending => "pending",
            AlertState::Firing => "firing",
            AlertState::Recovering => "recovering",
            AlertState::Recovered => "recovered",
            AlertState::Unknown => "unknown",
            AlertState::Disabled => "disabled",
        }
    }
}

#[derive(Debug, Clone)]
struct RuleRuntimeTracker {
    state: AlertState,
    breach_since_ms: Option<i64>,
    recover_since_ms: Option<i64>,
    last_fired_ms: Option<i64>,
    last_changed_ms: i64,
    last_value: Option<f64>,
}

impl Default for RuleRuntimeTracker {
    fn default() -> Self {
        Self {
            state: AlertState::Normal,
            breach_since_ms: None,
            recover_since_ms: None,
            last_fired_ms: None,
            last_changed_ms: 0,
            last_value: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct AlertTransitionEvent {
    pub rule_id: String,
    pub rule_name: String,
    pub severity: String,
    pub state_from: String,
    pub state_to: String,
    pub observed_value: Option<f64>,
    pub threshold: f64,
    pub notify_toast: bool,
    pub notify_tray: bool,
    pub message: String,
    pub triggered_at_ms: i64,
}

#[derive(Debug, Default)]
pub struct AlertEvaluator {
    trackers: HashMap<String, RuleRuntimeTracker>,
}

impl AlertEvaluator {
    pub fn evaluate_rules(
        &mut self,
        rules: &[StoredAlertRule],
        sample: &MonitorSampleDto,
        quality_targets: &[QualityTargetStatusDto],
        now_ms: i64,
    ) -> (Vec<AlertRuleRuntimeDto>, Vec<AlertTransitionEvent>) {
        let mut runtimes = Vec::with_capacity(rules.len());
        let mut transitions = Vec::new();

        for rule in rules {
            let tracker = self.trackers.entry(rule.id.clone()).or_default();
            let prev_state = tracker.state;

            if !rule.enabled {
                tracker.state = AlertState::Disabled;
                tracker.breach_since_ms = None;
                tracker.recover_since_ms = None;
                tracker.last_value = None;
                if prev_state != AlertState::Disabled {
                    tracker.last_changed_ms = now_ms;
                }
                runtimes.push(build_runtime_dto(rule, tracker));
                continue;
            }

            let observed = extract_metric_value(
                &rule.metric,
                rule.target_id.as_deref(),
                sample,
                quality_targets,
            );
            tracker.last_value = observed;

            let Some(val) = observed else {
                tracker.state = AlertState::Unknown;
                tracker.breach_since_ms = None;
                tracker.recover_since_ms = None;
                if prev_state != AlertState::Unknown {
                    tracker.last_changed_ms = now_ms;
                }
                runtimes.push(build_runtime_dto(rule, tracker));
                continue;
            };

            let breached = compare_threshold(val, &rule.operator, rule.threshold);
            let recovered = compare_recovered(val, &rule.operator, rule.threshold, rule.hysteresis);
            let duration_ms = (rule.duration_seconds as i64) * 1000;
            let cooldown_ms = (rule.cooldown_seconds as i64) * 1000;

            let next_state = match prev_state {
                AlertState::Disabled | AlertState::Unknown => {
                    if breached {
                        if duration_ms == 0 {
                            AlertState::Firing
                        } else {
                            tracker.breach_since_ms = Some(now_ms);
                            AlertState::Pending
                        }
                    } else {
                        AlertState::Normal
                    }
                }
                AlertState::Normal | AlertState::Recovered => {
                    if breached {
                        if duration_ms == 0
                            && cooldown_ready(tracker.last_fired_ms, cooldown_ms, now_ms)
                        {
                            AlertState::Firing
                        } else {
                            tracker.breach_since_ms = Some(now_ms);
                            AlertState::Pending
                        }
                    } else {
                        tracker.breach_since_ms = None;
                        AlertState::Normal
                    }
                }
                AlertState::Pending => {
                    if breached {
                        let since = tracker.breach_since_ms.unwrap_or(now_ms);
                        if now_ms.saturating_sub(since) >= duration_ms
                            && cooldown_ready(tracker.last_fired_ms, cooldown_ms, now_ms)
                        {
                            AlertState::Firing
                        } else {
                            AlertState::Pending
                        }
                    } else {
                        tracker.breach_since_ms = None;
                        AlertState::Normal
                    }
                }
                AlertState::Firing => {
                    if recovered {
                        tracker.recover_since_ms = Some(now_ms);
                        AlertState::Recovering
                    } else {
                        AlertState::Firing
                    }
                }
                AlertState::Recovering => {
                    if breached {
                        tracker.recover_since_ms = None;
                        AlertState::Firing
                    } else if recovered {
                        let rec_since = tracker.recover_since_ms.unwrap_or(now_ms);
                        if now_ms.saturating_sub(rec_since) >= (duration_ms / 2).max(2000) {
                            AlertState::Recovered
                        } else {
                            AlertState::Recovering
                        }
                    } else {
                        AlertState::Recovering
                    }
                }
            };

            if next_state != prev_state {
                tracker.state = next_state;
                tracker.last_changed_ms = now_ms;
                if next_state == AlertState::Firing {
                    tracker.last_fired_ms = Some(now_ms);
                    transitions.push(AlertTransitionEvent {
                        rule_id: rule.id.clone(),
                        rule_name: rule.name.clone(),
                        severity: rule.severity.clone(),
                        state_from: prev_state.as_str().to_string(),
                        state_to: next_state.as_str().to_string(),
                        observed_value: Some(val),
                        threshold: rule.threshold,
                        notify_toast: rule.notify_toast,
                        notify_tray: rule.notify_tray,
                        message: format!(
                            "{}: {:.1} {} {:.1}",
                            rule.name, val, rule.operator, rule.threshold
                        ),
                        triggered_at_ms: now_ms,
                    });
                } else if next_state == AlertState::Recovered
                    && prev_state == AlertState::Recovering
                {
                    transitions.push(AlertTransitionEvent {
                        rule_id: rule.id.clone(),
                        rule_name: rule.name.clone(),
                        severity: "info".to_string(),
                        state_from: prev_state.as_str().to_string(),
                        state_to: next_state.as_str().to_string(),
                        observed_value: Some(val),
                        threshold: rule.threshold,
                        notify_toast: false,
                        notify_tray: false,
                        message: format!("{}: recovered ({:.1})", rule.name, val),
                        triggered_at_ms: now_ms,
                    });
                }
            }

            runtimes.push(build_runtime_dto(rule, tracker));
        }

        (runtimes, transitions)
    }
}

fn build_runtime_dto(rule: &StoredAlertRule, tracker: &RuleRuntimeTracker) -> AlertRuleRuntimeDto {
    AlertRuleRuntimeDto {
        id: rule.id.clone(),
        name: rule.name.clone(),
        metric: rule.metric.clone(),
        operator: rule.operator.clone(),
        threshold: rule.threshold,
        duration_seconds: rule.duration_seconds,
        hysteresis: rule.hysteresis,
        cooldown_seconds: rule.cooldown_seconds,
        severity: rule.severity.clone(),
        enabled: rule.enabled,
        target_id: rule.target_id.clone(),
        notify_toast: rule.notify_toast,
        notify_tray: rule.notify_tray,
        state: tracker.state.as_str().to_string(),
        last_value: tracker.last_value,
        last_changed_ms: tracker.last_changed_ms,
    }
}

fn cooldown_ready(last_fired_ms: Option<i64>, cooldown_ms: i64, now_ms: i64) -> bool {
    match last_fired_ms {
        None => true,
        Some(ts) => now_ms.saturating_sub(ts) >= cooldown_ms,
    }
}

fn compare_threshold(value: f64, op: &str, threshold: f64) -> bool {
    match op {
        "gt" | ">" => value > threshold,
        "gte" | ">=" => value >= threshold,
        "lt" | "<" => value < threshold,
        "lte" | "<=" => value <= threshold,
        _ => value > threshold,
    }
}

fn compare_recovered(value: f64, op: &str, threshold: f64, hysteresis: f64) -> bool {
    let hyst = hysteresis.max(0.0);
    match op {
        "gt" | ">" | "gte" | ">=" => value < (threshold - hyst),
        "lt" | "<" | "lte" | "<=" => value > (threshold + hyst),
        _ => value < (threshold - hyst),
    }
}

pub fn extract_metric_value(
    metric: &str,
    target_id: Option<&str>,
    sample: &MonitorSampleDto,
    quality_targets: &[QualityTargetStatusDto],
) -> Option<f64> {
    match metric {
        "cpu_usage" => sample.cpu.total_percent,
        "memory_usage" => Some(sample.memory.usage_percent),
        "gpu_usage" => sample
            .gpus
            .first()
            .and_then(|g| g.total_utilization_percent),
        "gpu_temp" => sample.gpus.first().and_then(|g| g.temperature_c),
        "disk_active" => sample
            .disks
            .iter()
            .filter_map(|d| d.active_time_percent)
            .reduce(f64::max),
        "disk_free_min_pct" => sample
            .volumes
            .iter()
            .filter(|v| v.total_bytes > 0)
            .map(|v| (v.available_bytes as f64 / v.total_bytes as f64) * 100.0)
            .reduce(f64::min),
        "net_up_mbps" => sample.total_net_up_bps.map(|b| (b * 8.0) / 1_000_000.0),
        "net_down_mbps" => sample.total_net_down_bps.map(|b| (b * 8.0) / 1_000_000.0),
        "battery_pct" => sample.power.charge_percent.map(f64::from),
        "target_latency_ms" => quality_targets
            .iter()
            .find(|t| target_id.map(|id| id == t.target_id).unwrap_or(true))
            .and_then(|t| t.last_latency_ms),
        "target_loss_pct" => quality_targets
            .iter()
            .find(|t| target_id.map(|id| id == t.target_id).unwrap_or(true))
            .map(|t| t.loss_percent),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::monitor::models::SocketSummaryDto;
    use crate::platform::windows::monitor_cpu::{CpuSampleData, MetricAvailability};
    use crate::platform::windows::monitor_hardware_power::PowerBatterySnapshot;
    use crate::platform::windows::monitor_memory::MemorySnapshotData;

    fn fake_sample(cpu: Option<f64>, mem_pct: f64) -> MonitorSampleDto {
        MonitorSampleDto {
            seq: 1,
            sampled_at_ms: 1000,
            interval_ms: 1000,
            collector_duration_ms: 2.0,
            cpu: CpuSampleData {
                total_percent: cpu,
                user_percent: None,
                kernel_percent: None,
                idle_percent: None,
                dpc_percent: None,
                interrupt_percent: None,
                utility_percent: None,
                current_frequency_mhz: None,
                per_core_percent: vec![],
                uptime_ms: 1000,
                availability: if cpu.is_some() {
                    MetricAvailability::Available
                } else {
                    MetricAvailability::Unavailable
                },
                per_core_availability: MetricAvailability::Unavailable,
            },
            memory: MemorySnapshotData {
                total_physical_bytes: 16_000,
                available_physical_bytes: 8_000,
                used_physical_bytes: 8_000,
                usage_percent: mem_pct,
                hardware_reserved_bytes: None,
                committed_bytes: 8_000,
                commit_limit_bytes: 24_000,
                commit_peak_bytes: 9_000,
                page_file_total_bytes: 8_000,
                page_file_available_bytes: 8_000,
                page_file_used_bytes: 0,
                system_cache_bytes: 2_000,
                kernel_total_bytes: 800,
                kernel_paged_bytes: 500,
                kernel_nonpaged_bytes: 300,
                page_size_bytes: 4096,
                availability: MetricAvailability::Available,
            },
            volumes: vec![],
            disks: vec![],
            gpus: vec![],
            gpu_top_processes: vec![],
            adapters: vec![],
            adapter_samples: vec![],
            primary_adapter_luid: None,
            total_net_up_bps: None,
            total_net_down_bps: None,
            wifi: vec![],
            power: PowerBatterySnapshot {
                has_battery: false,
                ac_online: Some(true),
                charging_status: "acFull".to_string(),
                charge_percent: None,
                estimated_remaining_seconds: None,
                max_capacity_mwh: None,
                remaining_capacity_mwh: None,
                charge_rate_mw: None,
                availability: MetricAvailability::Unavailable,
                note_key: String::new(),
            },
            sensors: vec![],
            socket_summary: SocketSummaryDto {
                total_processes: 0,
                total_threads: 0,
                tcp_listening_count: 0,
                tcp_established_count: 0,
                udp_bound_count: 0,
                self_pid: 1,
                self_elevated: false,
                self_cpu_percent: None,
                self_working_set_bytes: None,
                webview_process_count: 0,
                webview_working_set_bytes: 0,
            },
            top_cpu_processes: vec![],
            top_memory_processes: vec![],
            top_io_processes: vec![],
            active_alert_count: 0,
            critical_alert_count: 0,
            history_recording: true,
        }
    }

    #[test]
    fn alert_state_machine_handles_duration_hysteresis_and_unknown() {
        let mut eval = AlertEvaluator::default();
        let rule = StoredAlertRule {
            id: "cpu-hi".to_string(),
            name: "CPU High".to_string(),
            metric: "cpu_usage".to_string(),
            operator: "gt".to_string(),
            threshold: 80.0,
            duration_seconds: 5,
            hysteresis: 10.0,
            cooldown_seconds: 30,
            severity: "warning".to_string(),
            enabled: true,
            target_id: None,
            notify_toast: true,
            notify_tray: true,
            updated_at_ms: 0,
        };

        let (rt, ev) = eval.evaluate_rules(
            std::slice::from_ref(&rule),
            &fake_sample(None, 50.0),
            &[],
            1000,
        );
        assert_eq!(rt[0].state, "unknown");
        assert!(ev.is_empty());

        let (rt, ev) = eval.evaluate_rules(
            std::slice::from_ref(&rule),
            &fake_sample(Some(85.0), 50.0),
            &[],
            2000,
        );
        assert_eq!(rt[0].state, "pending");
        assert!(ev.is_empty());

        let (rt, ev) = eval.evaluate_rules(
            std::slice::from_ref(&rule),
            &fake_sample(Some(88.0), 50.0),
            &[],
            7500,
        );
        assert_eq!(rt[0].state, "firing");
        assert_eq!(ev.len(), 1);
        assert_eq!(ev[0].state_to, "firing");

        let (rt, _) = eval.evaluate_rules(
            std::slice::from_ref(&rule),
            &fake_sample(Some(75.0), 50.0),
            &[],
            8500,
        );
        assert_eq!(rt[0].state, "firing");

        let (rt, _) = eval.evaluate_rules(
            std::slice::from_ref(&rule),
            &fake_sample(Some(65.0), 50.0),
            &[],
            9500,
        );
        assert_eq!(rt[0].state, "recovering");

        let (rt, ev) = eval.evaluate_rules(&[rule], &fake_sample(Some(60.0), 50.0), &[], 13000);
        assert_eq!(rt[0].state, "recovered");
        assert_eq!(ev.len(), 1);
        assert_eq!(ev[0].state_to, "recovered");
    }
}
