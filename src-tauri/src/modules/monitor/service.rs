use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::{EVENT_MONITOR_ALERT, EVENT_MONITOR_SAMPLE};
use crate::core::logging::{log_event, LogLevel};
use crate::core::notifications::notification_send_native;
use crate::core::tasks::{ServiceRunState, ServiceStatusSnapshot, TaskManagerState};
use crate::core::tray::update_monitor_tray_status;
use crate::modules::process::operations::escape_csv_cell;
use crate::modules::process::ProcessModuleState;
use crate::platform::windows::dialog::pick_save_file_dialog;
use crate::platform::windows::monitor_cpu::{
    collect_cpu_static_info, CpuSampler, MetricAvailability,
};
use crate::platform::windows::monitor_diagnostics::{
    run_dns_lookup, run_ping_batch, run_tcp_port_check, run_traceroute, send_single_icmp_echo,
    DnsLookupResult, PingSummaryResult, TcpCheckResult, TracerouteResult,
};
use crate::platform::windows::monitor_gpu::{enumerate_dxgi_adapters_static, GpuSampler};
use crate::platform::windows::monitor_hardware_power::{
    collect_power_battery_snapshot, collect_system_and_motherboard_info, SensorReading,
};
use crate::platform::windows::monitor_memory::{
    collect_memory_snapshot, collect_smbios_memory_dimms,
};
use crate::platform::windows::monitor_network::{
    collect_routing_table, collect_wifi_snapshots, default_dns_servers_from_adapters,
    enumerate_adapters, read_windows_hosts_entries, resolve_best_route_for_ip, NetworkSampler,
    RouteEntryInfo,
};
use crate::platform::windows::monitor_storage::{
    collect_logical_volumes, enumerate_physical_disks_static, DiskSampler,
};
use crate::storage::database::{
    current_day_key, now_epoch_ms, AlertHistoryEventDto, HistoryDbStats, HistorySeriesResponse,
    MonitorHistoryDb, QualityTargetDto, RawMetricRow, StoredAlertRule, TrafficDeltaRow,
    TrafficSummaryResponse,
};

use super::alerts::AlertEvaluator;
use super::models::{
    AlertRuleRuntimeDto, DnsLookupRequestDto, MonitorExportRequestDto, MonitorExportResultDto,
    MonitorPerformanceTelemetryDto, MonitorSampleDto, MonitorStaticInfoDto,
    MonitorSubscriptionConfigDto, NetworkRouteOverviewDto, PingRequestDto, ProcessRankingItemDto,
    QualityTargetStatusDto, SocketSummaryDto, TcpCheckRequestDto, TracerouteRequestDto,
};

#[derive(Debug, Clone)]
struct SubscriberState {
    interval_ms: u64,
    visible: bool,
    last_heartbeat: Instant,
}

type ProcRankingCache = (
    Instant,
    SocketSummaryDto,
    Vec<ProcessRankingItemDto>,
    Vec<ProcessRankingItemDto>,
    Vec<ProcessRankingItemDto>,
);

struct CollectorSamplers {
    cpu: CpuSampler,
    disk: DiskSampler,
    gpu: GpuSampler,
    network: NetworkSampler,
    seq: u64,
    cached_static: Option<MonitorStaticInfoDto>,
    last_sample: Option<MonitorSampleDto>,
    last_proc_sample: Option<ProcRankingCache>,
    collector_durations_ms: VecDeque<f64>,
    last_traffic_tick: Instant,
}

impl Default for CollectorSamplers {
    fn default() -> Self {
        Self {
            cpu: CpuSampler::default(),
            disk: DiskSampler::default(),
            gpu: GpuSampler::default(),
            network: NetworkSampler::new(),
            seq: 0,
            cached_static: None,
            last_sample: None,
            last_proc_sample: None,
            collector_durations_ms: VecDeque::with_capacity(64),
            last_traffic_tick: Instant::now(),
        }
    }
}

#[derive(Default)]
struct AlertRuntimeState {
    evaluator: AlertEvaluator,
    rules: Vec<StoredAlertRule>,
    runtimes: Vec<AlertRuleRuntimeDto>,
}

#[derive(Default)]
struct QualityTargetHistory {
    samples: VecDeque<(bool, Option<f64>)>,
    last_checked: Option<Instant>,
    last_checked_ms: Option<i64>,
    last_latency_ms: Option<f64>,
    reachable: Option<bool>,
    last_error: Option<String>,
}

#[derive(Default)]
struct QualityMonitorState {
    targets: Vec<QualityTargetDto>,
    stats: HashMap<String, QualityTargetHistory>,
}

pub struct MonitorModuleState {
    db: Mutex<Option<Arc<MonitorHistoryDb>>>,
    samplers: Mutex<CollectorSamplers>,
    subscriptions: Mutex<HashMap<String, SubscriberState>>,
    alerts: Mutex<AlertRuntimeState>,
    quality: Mutex<QualityMonitorState>,
    diag_cancels: Mutex<HashMap<String, Arc<AtomicBool>>>,
    pending_raw: Mutex<Vec<RawMetricRow>>,
    pending_traffic: Mutex<Vec<TrafficDeltaRow>>,
    recording_enabled: AtomicBool,
    tray_summary_enabled: AtomicBool,
    retention_days: AtomicU32,
    max_db_mb: AtomicU32,
    worker_started: AtomicBool,
    shutdown_flag: Arc<AtomicBool>,
}

impl Default for MonitorModuleState {
    fn default() -> Self {
        Self {
            db: Mutex::new(None),
            samplers: Mutex::new(CollectorSamplers::default()),
            subscriptions: Mutex::new(HashMap::new()),
            alerts: Mutex::new(AlertRuntimeState::default()),
            quality: Mutex::new(QualityMonitorState::default()),
            diag_cancels: Mutex::new(HashMap::new()),
            pending_raw: Mutex::new(Vec::new()),
            pending_traffic: Mutex::new(Vec::new()),
            recording_enabled: AtomicBool::new(true),
            tray_summary_enabled: AtomicBool::new(true),
            retention_days: AtomicU32::new(14),
            max_db_mb: AtomicU32::new(128),
            worker_started: AtomicBool::new(false),
            shutdown_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

impl MonitorModuleState {
    pub fn initialize(&self, app: &AppHandle) {
        let db_path = app
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join("monitor-history.sqlite3");

        match MonitorHistoryDb::open(db_path.clone()) {
            Ok(database) => {
                let db_arc = Arc::new(database);
                if let Ok(rules) = db_arc.list_alert_rules() {
                    if let Ok(mut guard) = self.alerts.lock() {
                        guard.rules = rules;
                    }
                }
                if let Ok(targets) = db_arc.list_quality_targets() {
                    if let Ok(mut guard) = self.quality.lock() {
                        guard.targets = targets;
                    }
                }
                if let Ok(mut guard) = self.db.lock() {
                    *guard = Some(db_arc);
                }
                log_event(
                    LogLevel::Info,
                    "monitor::service",
                    &format!("Initialized SQLite monitor DB at {}", db_path.display()),
                );
            }
            Err(err) => {
                log_event(
                    LogLevel::Error,
                    "monitor::service",
                    &format!("Failed to open monitor SQLite DB: {err}"),
                );
            }
        }

        self.start_background_worker(app.clone());
    }

    pub fn shutdown(&self) {
        self.shutdown_flag.store(true, Ordering::SeqCst);
        self.flush_pending_to_db();
    }

    pub fn get_static_info(&self) -> AppResult<MonitorStaticInfoDto> {
        let mut guard = self
            .samplers
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        if let Some(cached) = &guard.cached_static {
            return Ok(cached.clone());
        }
        let cpu = collect_cpu_static_info();
        let memory_dimms = collect_smbios_memory_dimms();
        let dimms_availability = if memory_dimms.is_empty() {
            MetricAvailability::Unavailable
        } else {
            MetricAvailability::Available
        };
        let physical_disks = enumerate_physical_disks_static();
        let gpus = enumerate_dxgi_adapters_static();
        let system_hardware = collect_system_and_motherboard_info();
        let info = MonitorStaticInfoDto {
            cpu,
            memory_dimms,
            dimms_availability,
            physical_disks,
            gpus,
            system_hardware,
        };
        guard.cached_static = Some(info.clone());
        Ok(info)
    }

    pub fn upsert_subscription(&self, config: MonitorSubscriptionConfigDto) {
        let safe_id = config.subscriber_id.trim().to_string();
        if safe_id.is_empty() {
            return;
        }
        let interval = config.interval_ms.clamp(500, 10_000);
        if let Ok(mut guard) = self.subscriptions.lock() {
            guard.insert(
                safe_id,
                SubscriberState {
                    interval_ms: interval,
                    visible: config.visible,
                    last_heartbeat: Instant::now(),
                },
            );
        }
    }

    pub fn remove_subscription(&self, subscriber_id: &str) {
        if let Ok(mut guard) = self.subscriptions.lock() {
            guard.remove(subscriber_id.trim());
        }
    }

    pub fn configure_runtime(
        &self,
        recording_enabled: Option<bool>,
        tray_summary_enabled: Option<bool>,
        retention_days: Option<u32>,
        max_db_mb: Option<u32>,
    ) {
        if let Some(rec) = recording_enabled {
            self.recording_enabled.store(rec, Ordering::Relaxed);
        }
        if let Some(tray) = tray_summary_enabled {
            self.tray_summary_enabled.store(tray, Ordering::Relaxed);
        }
        if let Some(days) = retention_days {
            self.retention_days
                .store(days.clamp(1, 365), Ordering::Relaxed);
        }
        if let Some(mb) = max_db_mb {
            self.max_db_mb.store(mb.clamp(16, 2048), Ordering::Relaxed);
        }
    }

    pub fn collect_snapshot_now(&self, app: &AppHandle) -> AppResult<MonitorSampleDto> {
        let mut sample = self.collect_sample_internal(app, 1000)?;
        self.evaluate_alerts_and_update_counts(app, &mut sample);
        Ok(sample)
    }

    fn collect_sample_internal(
        &self,
        app: &AppHandle,
        interval_ms: u64,
    ) -> AppResult<MonitorSampleDto> {
        let t_start = Instant::now();

        let (
            cpu_sample,
            memory_sample,
            volumes,
            disks,
            gpus,
            gpu_top_processes,
            adapters,
            adapter_samples,
            wifi,
            power,
            sensors,
            socket_summary,
            top_cpu,
            top_mem,
            top_io,
            seq,
            traffic_deltas,
        ) = {
            let mut guard = self
                .samplers
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;

            if guard.cached_static.is_none() {
                let cpu_static = collect_cpu_static_info();
                let memory_dimms = collect_smbios_memory_dimms();
                let dimms_availability = if memory_dimms.is_empty() {
                    MetricAvailability::Unavailable
                } else {
                    MetricAvailability::Available
                };
                let physical_disks = enumerate_physical_disks_static();
                let gpus_static = enumerate_dxgi_adapters_static();
                let system_hardware = collect_system_and_motherboard_info();
                guard.cached_static = Some(MonitorStaticInfoDto {
                    cpu: cpu_static,
                    memory_dimms,
                    dimms_availability,
                    physical_disks,
                    gpus: gpus_static,
                    system_hardware,
                });
            }
            let (static_disks, static_gpus) = match &guard.cached_static {
                Some(st) => (st.physical_disks.clone(), st.gpus.clone()),
                None => (Vec::new(), Vec::new()),
            };

            let cpu_sample = guard.cpu.sample();
            let memory_sample = collect_memory_snapshot();
            let volumes = collect_logical_volumes();
            let disks = guard.disk.sample(&static_disks);
            let (gpus, gpu_top_processes) = guard.gpu.sample(&static_gpus);
            let (adapters, adapter_samples) = guard.network.sample_adapters();
            let wifi = collect_wifi_snapshots();
            let power = collect_power_battery_snapshot();

            let mut sensors = Vec::new();
            for gpu in &gpus {
                if let Some(temp) = gpu.temperature_c {
                    sensors.push(SensorReading {
                        id: format!("gpu-temp-{}", gpu.id),
                        label: format!("{} Core Temp", gpu.name),
                        category: "temperature".to_string(),
                        value: Some(temp),
                        unit: "°C".to_string(),
                        source: gpu
                            .vendor_metrics_source
                            .clone()
                            .unwrap_or_else(|| gpu.vendor.clone()),
                        availability: gpu.availability,
                        note_key: None,
                    });
                }
                if let Some(pwr) = gpu.power_watts {
                    sensors.push(SensorReading {
                        id: format!("gpu-power-{}", gpu.id),
                        label: format!("{} Board Power", gpu.name),
                        category: "power".to_string(),
                        value: Some(pwr),
                        unit: "W".to_string(),
                        source: gpu
                            .vendor_metrics_source
                            .clone()
                            .unwrap_or_else(|| gpu.vendor.clone()),
                        availability: gpu.availability,
                        note_key: None,
                    });
                }
                if let Some(fan) = gpu.fan_speed_percent {
                    sensors.push(SensorReading {
                        id: format!("gpu-fan-{}", gpu.id),
                        label: format!("{} Fan", gpu.name),
                        category: "fan".to_string(),
                        value: Some(f64::from(fan)),
                        unit: "%".to_string(),
                        source: gpu
                            .vendor_metrics_source
                            .clone()
                            .unwrap_or_else(|| gpu.vendor.clone()),
                        availability: gpu.availability,
                        note_key: None,
                    });
                }
            }
            if let Some(freq) = cpu_sample.current_frequency_mhz {
                sensors.push(SensorReading {
                    id: "cpu-clock".to_string(),
                    label: "CPU Average Effective Clock".to_string(),
                    category: "clock".to_string(),
                    value: Some(f64::from(freq)),
                    unit: "MHz".to_string(),
                    source: "Windows PDH".to_string(),
                    availability: MetricAvailability::Available,
                    note_key: None,
                });
            }
            // Honest hardware-sensor note for CPU Package Temp / Motherboard Fan without kernel driver
            sensors.push(SensorReading {
                id: "cpu-temp-msr".to_string(),
                label: "CPU Package Temperature".to_string(),
                category: "temperature".to_string(),
                value: None,
                unit: "°C".to_string(),
                source: "SMBIOS / ACPI".to_string(),
                availability: MetricAvailability::UnsupportedHardware,
                note_key: Some("monitor:sensors.noKernelDriverNote".to_string()),
            });
            if let Some(rate_mw) = power.charge_rate_mw {
                sensors.push(SensorReading {
                    id: "battery-rate".to_string(),
                    label: "Battery Charge / Discharge Rate".to_string(),
                    category: "power".to_string(),
                    value: Some(f64::from(rate_mw) / 1000.0),
                    unit: "W".to_string(),
                    source: "Win32 Power".to_string(),
                    availability: power.availability,
                    note_key: None,
                });
            }

            // Reuse TASK-015 ProcessModuleState with cache >= 1600ms
            let refresh_proc = match &guard.last_proc_sample {
                None => true,
                Some((when, ..)) => when.elapsed() >= Duration::from_millis(1600),
            };
            if refresh_proc {
                if let Some(proc_state) = app.try_state::<ProcessModuleState>() {
                    let proc_snap = proc_state.get_snapshot();
                    let gpu_map: HashMap<u32, f64> = gpu_top_processes
                        .iter()
                        .map(|p| (p.pid, p.utilization_percent))
                        .collect();

                    let mut self_cpu = None;
                    let mut self_ws = None;
                    let mut webview_count = 0usize;
                    let mut webview_ws = 0u64;

                    let mut items: Vec<ProcessRankingItemDto> = proc_snap
                        .processes
                        .iter()
                        .map(|p| {
                            if p.is_self {
                                self_cpu = p.cpu_total_percent;
                                self_ws = p.working_set_bytes;
                            }
                            let lower_exe = p.exe_name.to_ascii_lowercase();
                            if lower_exe == "msedgewebview2.exe" {
                                webview_count += 1;
                                webview_ws =
                                    webview_ws.saturating_add(p.working_set_bytes.unwrap_or(0));
                            }
                            let io_sum = match (p.io_read_bytes, p.io_write_bytes) {
                                (Some(r), Some(w)) => Some(r.saturating_add(w)),
                                (Some(r), None) => Some(r),
                                (None, Some(w)) => Some(w),
                                (None, None) => None,
                            };
                            ProcessRankingItemDto {
                                pid: p.pid,
                                name: p.name.clone(),
                                exe_name: p.exe_name.clone(),
                                cpu_percent: p.cpu_total_percent,
                                working_set_bytes: p.working_set_bytes,
                                io_bytes: io_sum,
                                gpu_percent: gpu_map.get(&p.pid).copied(),
                                listening_ports: p.listening_port_count,
                                is_self: p.is_self,
                            }
                        })
                        .collect();

                    let mut top_cpu = items.clone();
                    top_cpu.sort_by(|a, b| {
                        b.cpu_percent
                            .unwrap_or(-1.0)
                            .total_cmp(&a.cpu_percent.unwrap_or(-1.0))
                    });
                    top_cpu.truncate(8);

                    let mut top_mem = items.clone();
                    top_mem.sort_by(|a, b| {
                        b.working_set_bytes
                            .unwrap_or(0)
                            .cmp(&a.working_set_bytes.unwrap_or(0))
                    });
                    top_mem.truncate(8);

                    items.sort_by_key(|b| std::cmp::Reverse(b.io_bytes.unwrap_or(0)));
                    items.truncate(8);

                    let sock = SocketSummaryDto {
                        total_processes: proc_snap.metrics.total_processes,
                        total_threads: proc_snap.metrics.total_threads,
                        tcp_listening_count: proc_snap.metrics.tcp_listening_count,
                        tcp_established_count: proc_snap.metrics.tcp_established_count,
                        udp_bound_count: proc_snap.metrics.udp_bound_count,
                        self_pid: proc_snap.metrics.self_pid,
                        self_elevated: proc_snap.metrics.self_elevated,
                        self_cpu_percent: self_cpu,
                        self_working_set_bytes: self_ws,
                        webview_process_count: webview_count,
                        webview_working_set_bytes: webview_ws,
                    };
                    guard.last_proc_sample = Some((Instant::now(), sock, top_cpu, top_mem, items));
                }
            }

            let (socket_summary, top_cpu, top_mem, top_io) = match &guard.last_proc_sample {
                Some((_, s, c, m, i)) => (s.clone(), c.clone(), m.clone(), i.clone()),
                None => (
                    SocketSummaryDto {
                        total_processes: 0,
                        total_threads: 0,
                        tcp_listening_count: 0,
                        tcp_established_count: 0,
                        udp_bound_count: 0,
                        self_pid: std::process::id(),
                        self_elevated: false,
                        self_cpu_percent: None,
                        self_working_set_bytes: None,
                        webview_process_count: 0,
                        webview_working_set_bytes: 0,
                    },
                    Vec::new(),
                    Vec::new(),
                    Vec::new(),
                ),
            };

            guard.seq = guard.seq.saturating_add(1);
            let seq = guard.seq;

            let now_inst = Instant::now();
            let elapsed_secs = now_inst
                .duration_since(guard.last_traffic_tick)
                .as_secs()
                .max(1);
            let gap_observed = elapsed_secs > 12;
            guard.last_traffic_tick = now_inst;
            let day_key = current_day_key();

            let traffic_deltas: Vec<TrafficDeltaRow> = adapter_samples
                .iter()
                .filter(|s| s.delta_rx_bytes > 0 || s.delta_tx_bytes > 0)
                .map(|s| TrafficDeltaRow {
                    day_key: day_key.clone(),
                    adapter_luid: s.luid,
                    adapter_name: s.friendly_name.clone(),
                    is_virtual: s.is_virtual,
                    delta_rx_bytes: s.delta_rx_bytes,
                    delta_tx_bytes: s.delta_tx_bytes,
                    active_seconds: if elapsed_secs > 10 { 1 } else { elapsed_secs },
                    gap_observed,
                })
                .collect();

            (
                cpu_sample,
                memory_sample,
                volumes,
                disks,
                gpus,
                gpu_top_processes,
                adapters,
                adapter_samples,
                wifi,
                power,
                sensors,
                socket_summary,
                top_cpu,
                top_mem,
                top_io,
                seq,
                traffic_deltas,
            )
        };

        let primary_adapter_luid = adapter_samples
            .iter()
            .find(|a| a.is_up && !a.is_virtual && !a.is_loopback)
            .or_else(|| adapter_samples.iter().find(|a| a.is_up && !a.is_loopback))
            .map(|a| a.luid);

        let physical_samples: Vec<_> = adapter_samples
            .iter()
            .filter(|a| a.is_up && !a.is_virtual && !a.is_loopback)
            .collect();
        let active_for_sum = if !physical_samples.is_empty() {
            physical_samples
        } else {
            adapter_samples
                .iter()
                .filter(|a| a.is_up && !a.is_loopback)
                .collect()
        };

        let mut up_sum = 0.0f64;
        let mut down_sum = 0.0f64;
        let mut has_net_rate = false;
        for a in active_for_sum {
            if let (Some(u), Some(d)) = (a.upload_bytes_per_sec, a.download_bytes_per_sec) {
                up_sum += u;
                down_sum += d;
                has_net_rate = true;
            }
        }
        let total_net_up_bps = if has_net_rate { Some(up_sum) } else { None };
        let total_net_down_bps = if has_net_rate { Some(down_sum) } else { None };

        let dur_ms = t_start.elapsed().as_secs_f64() * 1000.0;
        let now_ms = now_epoch_ms();

        {
            if let Ok(mut guard) = self.samplers.lock() {
                if guard.collector_durations_ms.len() >= 60 {
                    guard.collector_durations_ms.pop_front();
                }
                guard.collector_durations_ms.push_back(dur_ms);
            }
        }

        if self.recording_enabled.load(Ordering::Relaxed) {
            let total_disk_read: f64 = disks.iter().filter_map(|d| d.read_bytes_per_sec).sum();
            let total_disk_write: f64 = disks.iter().filter_map(|d| d.write_bytes_per_sec).sum();
            let raw = RawMetricRow {
                ts_ms: now_ms,
                cpu_pct: cpu_sample.total_percent,
                cpu_freq_mhz: cpu_sample.current_frequency_mhz.map(f64::from),
                mem_pct: Some(memory_sample.usage_percent),
                mem_used_bytes: Some(memory_sample.used_physical_bytes as i64),
                gpu_pct: gpus.first().and_then(|g| g.total_utilization_percent),
                gpu_mem_pct: gpus.first().and_then(|g| {
                    g.dedicated_vram_used_bytes.and_then(|u| {
                        if g.dedicated_vram_total_bytes > 0 {
                            Some((u as f64 / g.dedicated_vram_total_bytes as f64) * 100.0)
                        } else {
                            None
                        }
                    })
                }),
                gpu_temp_c: gpus.first().and_then(|g| g.temperature_c),
                disk_read_bps: if disks.is_empty() {
                    None
                } else {
                    Some(total_disk_read)
                },
                disk_write_bps: if disks.is_empty() {
                    None
                } else {
                    Some(total_disk_write)
                },
                net_up_bps: total_net_up_bps,
                net_down_bps: total_net_down_bps,
                cpu_temp_c: None,
            };
            if let Ok(mut buf) = self.pending_raw.lock() {
                if buf.len() < 300 {
                    buf.push(raw);
                }
            }
            if !traffic_deltas.is_empty() {
                if let Ok(mut tbuf) = self.pending_traffic.lock() {
                    if tbuf.len() < 400 {
                        tbuf.extend(traffic_deltas);
                    }
                }
            }
        }

        let sample = MonitorSampleDto {
            seq,
            sampled_at_ms: now_ms,
            interval_ms,
            collector_duration_ms: dur_ms,
            cpu: cpu_sample,
            memory: memory_sample,
            volumes,
            disks,
            gpus,
            gpu_top_processes,
            adapters,
            adapter_samples,
            primary_adapter_luid,
            total_net_up_bps,
            total_net_down_bps,
            wifi,
            power,
            sensors,
            socket_summary,
            top_cpu_processes: top_cpu,
            top_memory_processes: top_mem,
            top_io_processes: top_io,
            active_alert_count: 0,
            critical_alert_count: 0,
            history_recording: self.recording_enabled.load(Ordering::Relaxed),
        };

        if let Ok(mut guard) = self.samplers.lock() {
            guard.last_sample = Some(sample.clone());
        }

        Ok(sample)
    }

    fn evaluate_alerts_and_update_counts(&self, app: &AppHandle, sample: &mut MonitorSampleDto) {
        let now_ms = sample.sampled_at_ms;
        let quality_statuses = self.list_quality_target_statuses();

        let transitions = {
            let Ok(mut guard) = self.alerts.lock() else {
                return;
            };
            let rules_snapshot = guard.rules.clone();
            let (runtimes, transitions) =
                guard
                    .evaluator
                    .evaluate_rules(&rules_snapshot, sample, &quality_statuses, now_ms);
            sample.active_alert_count = runtimes.iter().filter(|r| r.state == "firing").count();
            sample.critical_alert_count = runtimes
                .iter()
                .filter(|r| r.state == "firing" && r.severity == "critical")
                .count();
            guard.runtimes = runtimes;
            transitions
        };

        if !transitions.is_empty() {
            let db_opt = self.db.lock().ok().and_then(|g| g.clone());
            for ev in transitions {
                if let Some(ref db) = db_opt {
                    let _ = db.append_alert_event(
                        &ev.rule_id,
                        &ev.rule_name,
                        &ev.severity,
                        &ev.state_from,
                        &ev.state_to,
                        ev.observed_value,
                        ev.threshold,
                        &ev.message,
                        ev.triggered_at_ms,
                    );
                }
                let _ = app.emit(
                    EVENT_MONITOR_ALERT,
                    serde_json::json!({
                        "ruleId": ev.rule_id,
                        "ruleName": ev.rule_name,
                        "severity": ev.severity,
                        "stateFrom": ev.state_from,
                        "stateTo": ev.state_to,
                        "observedValue": ev.observed_value,
                        "threshold": ev.threshold,
                        "message": ev.message,
                        "triggeredAtMs": ev.triggered_at_ms,
                    }),
                );
                if ev.notify_toast && ev.state_to == "firing" {
                    let _ = notification_send_native(
                        app.clone(),
                        format!("Desktop Tools Alert: {}", ev.rule_name),
                        ev.message,
                    );
                }
            }
        }
    }

    fn flush_pending_to_db(&self) {
        let db_opt = self.db.lock().ok().and_then(|g| g.clone());
        let Some(db) = db_opt else {
            return;
        };

        let samples: Vec<RawMetricRow> = self
            .pending_raw
            .lock()
            .map(|mut b| std::mem::take(&mut *b))
            .unwrap_or_default();
        let deltas: Vec<TrafficDeltaRow> = self
            .pending_traffic
            .lock()
            .map(|mut b| std::mem::take(&mut *b))
            .unwrap_or_default();

        if !samples.is_empty() || !deltas.is_empty() {
            if let Err(err) = db.flush_batch(&samples, &deltas) {
                log_event(
                    LogLevel::Warn,
                    "monitor::service",
                    &format!("SQLite batch flush warning: {err}"),
                );
            }
        }
    }

    fn start_background_worker(&self, app: AppHandle) {
        if self.worker_started.swap(true, Ordering::SeqCst) {
            return;
        }
        let shutdown = self.shutdown_flag.clone();

        thread::Builder::new()
            .name("monitor-collector".to_string())
            .spawn(move || {
                let mut last_flush = Instant::now();
                let mut last_rollup = Instant::now();
                let mut last_tray_update = Instant::now();

                if let Some(tasks) = app.try_state::<TaskManagerState>() {
                    let _ = tasks.update_service_status(
                        &app,
                        ServiceStatusSnapshot {
                            id: "monitor-collector".to_string(),
                            module_id: "monitor".to_string(),
                            name: "System & Network Collector".to_string(),
                            status: ServiceRunState::Running,
                            detail: Some("Adaptive 1000 ms".to_string()),
                            updated_at_ms: now_epoch_ms() as u64,
                        },
                    );
                }

                if let Some(mon) = app.try_state::<MonitorModuleState>() {
                    let _ = mon.collect_sample_internal(&app, 1000);
                }

                while !shutdown.load(Ordering::Relaxed) {
                    let Some(mon) = app.try_state::<MonitorModuleState>() else {
                        break;
                    };

                    let (active_visible, min_interval, has_subscribers) = {
                        let Ok(mut subs) = mon.subscriptions.lock() else {
                            thread::sleep(Duration::from_millis(1000));
                            continue;
                        };
                        subs.retain(|_, s| s.last_heartbeat.elapsed() < Duration::from_secs(15));
                        let visible_min = subs
                            .values()
                            .filter(|s| s.visible)
                            .map(|s| s.interval_ms)
                            .min();
                        let hidden_min = subs.values().map(|s| s.interval_ms).min();
                        (
                            visible_min.is_some(),
                            visible_min.or(hidden_min).unwrap_or(5000),
                            !subs.is_empty(),
                        )
                    };

                    let recording = mon.recording_enabled.load(Ordering::Relaxed);
                    let has_enabled_rules = mon
                        .alerts
                        .lock()
                        .map(|a| a.rules.iter().any(|r| r.enabled))
                        .unwrap_or(false);
                    let has_enabled_targets = mon
                        .quality
                        .lock()
                        .map(|q| q.targets.iter().any(|t| t.enabled))
                        .unwrap_or(false);

                    if !has_subscribers && !recording && !has_enabled_rules && !has_enabled_targets
                    {
                        thread::sleep(Duration::from_millis(1000));
                        continue;
                    }

                    let effective_interval_ms = if active_visible {
                        min_interval.clamp(500, 10_000)
                    } else {
                        min_interval.max(3000).clamp(3000, 10_000)
                    };

                    if has_enabled_targets {
                        mon.tick_quality_targets();
                    }

                    if let Ok(mut sample) = mon.collect_sample_internal(&app, effective_interval_ms)
                    {
                        mon.evaluate_alerts_and_update_counts(&app, &mut sample);

                        if has_subscribers {
                            let _ = app.emit(EVENT_MONITOR_SAMPLE, &sample);
                        }

                        if last_tray_update.elapsed() >= Duration::from_secs(2) {
                            last_tray_update = Instant::now();
                            if mon.tray_summary_enabled.load(Ordering::Relaxed) {
                                let cpu_txt = sample
                                    .cpu
                                    .total_percent
                                    .map(|c| format!("{c:.0}%"))
                                    .unwrap_or_else(|| "--".to_string());
                                let mem_txt = format!("{:.0}%", sample.memory.usage_percent);
                                let up_txt = format_compact_rate(sample.total_net_up_bps);
                                let dn_txt = format_compact_rate(sample.total_net_down_bps);
                                let summary =
                                    format!("CPU {cpu_txt} | RAM {mem_txt} | ↑{up_txt} ↓{dn_txt}");
                                update_monitor_tray_status(&app, Some(summary));
                            } else {
                                update_monitor_tray_status(&app, None);
                            }
                        }
                    }

                    if last_flush.elapsed() >= Duration::from_secs(8) {
                        last_flush = Instant::now();
                        mon.flush_pending_to_db();
                    }

                    if last_rollup.elapsed() >= Duration::from_secs(60) {
                        last_rollup = Instant::now();
                        let days = mon.retention_days.load(Ordering::Relaxed);
                        let mb = mon.max_db_mb.load(Ordering::Relaxed);
                        let db_opt = mon.db.lock().ok().and_then(|g| g.clone());
                        if let Some(db) = db_opt {
                            let _ = db.run_rollups_and_prune(days, mb);
                        }
                    }

                    thread::sleep(Duration::from_millis(effective_interval_ms));
                }
            })
            .ok();
    }

    fn tick_quality_targets(&self) {
        let due_targets: Vec<QualityTargetDto> = {
            let Ok(guard) = self.quality.lock() else {
                return;
            };
            guard
                .targets
                .iter()
                .filter(|t| t.enabled)
                .filter(|t| {
                    guard
                        .stats
                        .get(&t.id)
                        .and_then(|s| s.last_checked)
                        .map(|inst| {
                            inst.elapsed()
                                >= Duration::from_secs(u64::from(t.interval_seconds.max(5)))
                        })
                        .unwrap_or(true)
                })
                .cloned()
                .collect()
        };

        for target in due_targets {
            let (ok, rtt_ms, err_msg) = if target.mode == "tcp" {
                let res = run_tcp_port_check(&target.host, target.port.unwrap_or(443), 2000);
                (res.connected, res.latency_ms, res.error)
            } else {
                match crate::platform::windows::monitor_diagnostics::resolve_target_ip(
                    &target.host,
                    None,
                ) {
                    Ok(ip) => {
                        let res = send_single_icmp_echo(1, ip, 1500, 32, 128);
                        let err = if res.success {
                            None
                        } else {
                            Some(res.status.clone())
                        };
                        (res.success, res.rtt_ms, err)
                    }
                    Err(e) => (false, None, Some(e)),
                }
            };

            if let Ok(mut guard) = self.quality.lock() {
                let entry = guard.stats.entry(target.id.clone()).or_default();
                if entry.samples.len() >= 30 {
                    entry.samples.pop_front();
                }
                entry.samples.push_back((ok, rtt_ms));
                entry.last_checked = Some(Instant::now());
                entry.last_checked_ms = Some(now_epoch_ms());
                entry.last_latency_ms = rtt_ms;
                entry.reachable = Some(ok);
                entry.last_error = err_msg;
            }
        }
    }

    pub fn list_quality_target_statuses(&self) -> Vec<QualityTargetStatusDto> {
        let Ok(guard) = self.quality.lock() else {
            return Vec::new();
        };
        guard
            .targets
            .iter()
            .map(|t| {
                let st = guard.stats.get(&t.id);
                let (avg_latency_ms, loss_percent) = if let Some(h) = st {
                    let total = h.samples.len();
                    let ok_rtts: Vec<f64> = h
                        .samples
                        .iter()
                        .filter(|(ok, _)| *ok)
                        .filter_map(|(_, r)| *r)
                        .collect();
                    let ok_count = h.samples.iter().filter(|(ok, _)| *ok).count();
                    let avg = if !ok_rtts.is_empty() {
                        Some(ok_rtts.iter().sum::<f64>() / ok_rtts.len() as f64)
                    } else {
                        None
                    };
                    let loss = if total > 0 {
                        ((total - ok_count) as f64 / total as f64) * 100.0
                    } else {
                        0.0
                    };
                    (avg, loss)
                } else {
                    (None, 0.0)
                };
                QualityTargetStatusDto {
                    target_id: t.id.clone(),
                    label: t.label.clone(),
                    host: t.host.clone(),
                    mode: t.mode.clone(),
                    port: t.port,
                    interval_seconds: t.interval_seconds,
                    enabled: t.enabled,
                    last_checked_ms: st.and_then(|s| s.last_checked_ms),
                    last_latency_ms: st.and_then(|s| s.last_latency_ms),
                    avg_latency_ms,
                    loss_percent,
                    reachable: st.and_then(|s| s.reachable),
                    last_error: st.and_then(|s| s.last_error.clone()),
                }
            })
            .collect()
    }

    pub fn upsert_quality_target(
        &self,
        mut target: QualityTargetDto,
    ) -> AppResult<Vec<QualityTargetStatusDto>> {
        if target.host.trim().is_empty() || target.label.trim().is_empty() {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }
        target.interval_seconds = target.interval_seconds.clamp(5, 3600);
        if target.id.trim().is_empty() {
            target.id = format!("qt-{}", now_epoch_ms());
        }
        if target.created_at_ms == 0 {
            target.created_at_ms = now_epoch_ms();
        }
        let db = self.db.lock().ok().and_then(|g| g.clone());
        if let Some(db) = db {
            db.upsert_quality_target(&target)
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        }
        if let Ok(mut guard) = self.quality.lock() {
            if let Some(pos) = guard.targets.iter().position(|x| x.id == target.id) {
                guard.targets[pos] = target;
            } else if guard.targets.len() < 12 {
                guard.targets.push(target);
            } else {
                return Err(AppError::invalid_argument("errors:monitor.tooManyTargets"));
            }
        }
        Ok(self.list_quality_target_statuses())
    }

    pub fn delete_quality_target(&self, id: &str) -> AppResult<Vec<QualityTargetStatusDto>> {
        if let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) {
            let _ = db.delete_quality_target(id);
        }
        if let Ok(mut guard) = self.quality.lock() {
            guard.targets.retain(|t| t.id != id);
            guard.stats.remove(id);
        }
        Ok(self.list_quality_target_statuses())
    }

    pub fn list_alert_rules_runtime(&self) -> Vec<AlertRuleRuntimeDto> {
        if let Ok(guard) = self.alerts.lock() {
            if !guard.runtimes.is_empty() {
                return guard.runtimes.clone();
            }
            return guard
                .rules
                .iter()
                .map(|r| AlertRuleRuntimeDto {
                    id: r.id.clone(),
                    name: r.name.clone(),
                    metric: r.metric.clone(),
                    operator: r.operator.clone(),
                    threshold: r.threshold,
                    duration_seconds: r.duration_seconds,
                    hysteresis: r.hysteresis,
                    cooldown_seconds: r.cooldown_seconds,
                    severity: r.severity.clone(),
                    enabled: r.enabled,
                    target_id: r.target_id.clone(),
                    notify_toast: r.notify_toast,
                    notify_tray: r.notify_tray,
                    state: if r.enabled { "normal" } else { "disabled" }.to_string(),
                    last_value: None,
                    last_changed_ms: r.updated_at_ms,
                })
                .collect();
        }
        Vec::new()
    }

    pub fn upsert_alert_rule(
        &self,
        mut rule: StoredAlertRule,
    ) -> AppResult<Vec<AlertRuleRuntimeDto>> {
        if rule.name.trim().is_empty() || rule.metric.trim().is_empty() {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }
        if rule.id.trim().is_empty() {
            rule.id = format!("rule-{}", now_epoch_ms());
        }
        rule.duration_seconds = rule.duration_seconds.clamp(0, 3600);
        rule.cooldown_seconds = rule.cooldown_seconds.clamp(5, 86_400);
        rule.updated_at_ms = now_epoch_ms();
        if let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) {
            db.upsert_alert_rule(&rule)
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        }
        if let Ok(mut guard) = self.alerts.lock() {
            if let Some(pos) = guard.rules.iter().position(|r| r.id == rule.id) {
                guard.rules[pos] = rule;
            } else {
                guard.rules.push(rule);
            }
        }
        Ok(self.list_alert_rules_runtime())
    }

    pub fn delete_alert_rule(&self, id: &str) -> AppResult<Vec<AlertRuleRuntimeDto>> {
        if let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) {
            let _ = db.delete_alert_rule(id);
        }
        if let Ok(mut guard) = self.alerts.lock() {
            guard.rules.retain(|r| r.id != id);
            guard.runtimes.retain(|r| r.id != id);
        }
        Ok(self.list_alert_rules_runtime())
    }

    pub fn list_alert_history(&self, limit: usize) -> AppResult<Vec<AlertHistoryEventDto>> {
        let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) else {
            return Ok(Vec::new());
        };
        db.list_alert_history(limit)
            .map_err(|_| AppError::new(ErrorCode::InternalError))
    }

    pub fn acknowledge_alert(&self, id: Option<i64>) -> AppResult<()> {
        if let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) {
            db.acknowledge_alert_history(id)
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        }
        Ok(())
    }

    pub fn clear_alert_history(&self) -> AppResult<()> {
        if let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) {
            db.clear_alert_history()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        }
        Ok(())
    }

    pub fn query_history(
        &self,
        range: &str,
        max_points: usize,
    ) -> AppResult<HistorySeriesResponse> {
        self.flush_pending_to_db();
        let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) else {
            return Ok(HistorySeriesResponse {
                range: range.to_string(),
                granularity: "raw".to_string(),
                points: Vec::new(),
            });
        };
        db.query_history(range, max_points)
            .map_err(|_| AppError::new(ErrorCode::InternalError))
    }

    pub fn query_traffic_summary(&self, days: u32) -> AppResult<TrafficSummaryResponse> {
        self.flush_pending_to_db();
        let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) else {
            return Ok(TrafficSummaryResponse {
                today_rx_bytes: 0,
                today_tx_bytes: 0,
                month_rx_bytes: 0,
                month_tx_bytes: 0,
                has_gaps: false,
                daily_rows: Vec::new(),
            });
        };
        db.query_traffic_summary(days)
            .map_err(|_| AppError::new(ErrorCode::InternalError))
    }

    pub fn db_stats(&self) -> AppResult<HistoryDbStats> {
        self.flush_pending_to_db();
        let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) else {
            return Err(AppError::new(ErrorCode::InternalError));
        };
        db.db_stats()
            .map_err(|_| AppError::new(ErrorCode::InternalError))
    }

    pub fn clear_history(&self) -> AppResult<()> {
        if let Ok(mut b) = self.pending_raw.lock() {
            b.clear();
        }
        if let Ok(mut t) = self.pending_traffic.lock() {
            t.clear();
        }
        if let Some(db) = self.db.lock().ok().and_then(|g| g.clone()) {
            db.clear_history()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        }
        Ok(())
    }

    pub fn get_network_route_overview(&self) -> NetworkRouteOverviewDto {
        let adapters = enumerate_adapters();
        NetworkRouteOverviewDto {
            routes: collect_routing_table(160),
            hosts: read_windows_hosts_entries(200),
            dns_servers: default_dns_servers_from_adapters(&adapters),
        }
    }

    pub fn resolve_best_route(&self, host: &str) -> AppResult<Option<RouteEntryInfo>> {
        let ip = crate::platform::windows::monitor_diagnostics::resolve_target_ip(host, None)
            .map_err(|_| AppError::invalid_argument("errors:monitor.invalidHost"))?;
        Ok(resolve_best_route_for_ip(ip))
    }

    pub fn cancel_diagnostic_task(&self, task_key: &str) {
        if let Ok(guard) = self.diag_cancels.lock() {
            if let Some(flag) = guard.get(task_key) {
                flag.store(true, Ordering::SeqCst);
            }
        }
    }

    pub fn run_ping(&self, req: PingRequestDto) -> PingSummaryResult {
        let cancel_flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut guard) = self.diag_cancels.lock() {
            guard.insert("ping".to_string(), cancel_flag.clone());
        }
        let res = run_ping_batch(
            &req.host,
            req.count.unwrap_or(4),
            req.timeout_ms.unwrap_or(2000),
            req.interval_ms.unwrap_or(500),
            req.payload_bytes.unwrap_or(32),
            req.prefer_ipv6,
            &cancel_flag,
        );
        if let Ok(mut guard) = self.diag_cancels.lock() {
            guard.remove("ping");
        }
        res
    }

    pub fn run_tcp_check(&self, req: TcpCheckRequestDto) -> TcpCheckResult {
        run_tcp_port_check(&req.host, req.port, req.timeout_ms.unwrap_or(3000))
    }

    pub fn run_dns(&self, req: DnsLookupRequestDto) -> DnsLookupResult {
        run_dns_lookup(
            &req.domain,
            &req.record_type,
            req.custom_server.as_deref(),
            req.timeout_ms.unwrap_or(3000),
        )
    }

    pub fn run_traceroute(&self, req: TracerouteRequestDto) -> TracerouteResult {
        let cancel_flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut guard) = self.diag_cancels.lock() {
            guard.insert("traceroute".to_string(), cancel_flag.clone());
        }
        let res = run_traceroute(
            &req.host,
            req.max_hops.unwrap_or(24),
            req.timeout_ms.unwrap_or(1500),
            req.probes_per_hop.unwrap_or(2),
            req.resolve_hostnames.unwrap_or(true),
            &cancel_flag,
        );
        if let Ok(mut guard) = self.diag_cancels.lock() {
            guard.remove("traceroute");
        }
        res
    }

    pub fn export_report(
        &self,
        _app: &AppHandle,
        req: MonitorExportRequestDto,
    ) -> AppResult<MonitorExportResultDto> {
        let fmt = req.format.trim().to_ascii_lowercase();
        let (ext, filter_name) = match fmt.as_str() {
            "csv" => ("csv", "CSV (*.csv)"),
            "txt" => ("txt", "Text (*.txt)"),
            _ => ("json", "JSON (*.json)"),
        };
        let default_name = format!("desktop-tools-monitor-{}.{}", now_epoch_ms(), ext);
        let Some(path) =
            pick_save_file_dialog("Export Monitor Report", &default_name, filter_name, ext)
        else {
            return Ok(MonitorExportResultDto {
                cancelled: true,
                file_path: None,
                row_count: 0,
                byte_size: 0,
            });
        };

        let static_info = if req.include_hardware {
            Some(self.get_static_info()?)
        } else {
            None
        };
        let history = if req.include_history {
            Some(self.query_history(&req.range, 1200)?)
        } else {
            None
        };
        let traffic = if req.include_traffic {
            Some(self.query_traffic_summary(30)?)
        } else {
            None
        };
        let current_sample = self
            .samplers
            .lock()
            .ok()
            .and_then(|g| g.last_sample.clone());

        let (content, row_count) = if ext == "csv" {
            let mut lines = Vec::new();
            lines.push("ts_ms,cpu_avg,cpu_max,mem_avg,mem_max,gpu_avg,disk_read_bps,disk_write_bps,net_up_bps,net_down_bps".to_string());
            let pts = history.as_ref().map(|h| h.points.as_slice()).unwrap_or(&[]);
            for pt in pts {
                lines.push(
                    [
                        escape_csv_cell(&pt.ts_ms.to_string()),
                        escape_csv_cell(&opt_f64_str(pt.cpu_avg)),
                        escape_csv_cell(&opt_f64_str(pt.cpu_max)),
                        escape_csv_cell(&opt_f64_str(pt.mem_avg)),
                        escape_csv_cell(&opt_f64_str(pt.mem_max)),
                        escape_csv_cell(&opt_f64_str(pt.gpu_avg)),
                        escape_csv_cell(&opt_f64_str(pt.disk_read_avg)),
                        escape_csv_cell(&opt_f64_str(pt.disk_write_avg)),
                        escape_csv_cell(&opt_f64_str(pt.net_up_avg)),
                        escape_csv_cell(&opt_f64_str(pt.net_down_avg)),
                    ]
                    .join(","),
                );
            }
            (lines.join("\n"), pts.len())
        } else if ext == "txt" {
            let mut lines = Vec::new();
            lines.push("=== Desktop Tools System & Network Report ===".to_string());
            if let Some(mut hw) = static_info {
                if req.redact_sensitive {
                    hw.system_hardware.host_name = "[REDACTED]".to_string();
                }
                lines.push(format!("Host: {}", hw.system_hardware.host_name));
                lines.push(format!(
                    "OS: {} ({})",
                    hw.system_hardware.os_name, hw.system_hardware.os_build
                ));
                lines.push(format!(
                    "CPU: {} ({} physical / {} logical)",
                    hw.cpu.model_name, hw.cpu.physical_cores, hw.cpu.logical_processors
                ));
            }
            if let Some(s) = current_sample {
                lines.push(format!(
                    "CPU Usage: {:.1}% | Memory: {:.1}%",
                    s.cpu.total_percent.unwrap_or(0.0),
                    s.memory.usage_percent
                ));
            }
            let count = history.as_ref().map(|h| h.points.len()).unwrap_or(0);
            lines.push(format!("History Points Included: {count}"));
            (lines.join("\n"), count)
        } else {
            let mut hw_json = static_info;
            if req.redact_sensitive {
                if let Some(ref mut hw) = hw_json {
                    hw.system_hardware.host_name = "[REDACTED]".to_string();
                }
            }
            let mut sample_json = current_sample;
            if req.redact_sensitive {
                if let Some(ref mut s) = sample_json {
                    for w in &mut s.wifi {
                        w.ssid = w.ssid.as_ref().map(|_| "[REDACTED]".to_string());
                        w.bssid = w.bssid.as_ref().map(|_| "[REDACTED]".to_string());
                    }
                    for a in &mut s.adapters {
                        a.mac_address = a.mac_address.as_ref().map(|_| "[REDACTED]".to_string());
                        a.ipv4_addresses.clear();
                        a.ipv6_addresses.clear();
                    }
                }
            }
            let payload = serde_json::json!({
                "exportedAtMs": now_epoch_ms(),
                "redacted": req.redact_sensitive,
                "hardware": hw_json,
                "latestSample": sample_json,
                "history": history,
                "traffic": traffic,
            });
            let text = serde_json::to_string_pretty(&payload)
                .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))?;
            let pts = payload["history"]["points"]
                .as_array()
                .map(|a| a.len())
                .unwrap_or(1);
            (text, pts)
        };

        let bytes = content.as_bytes();
        fs::write(&path, bytes)
            .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))?;
        Ok(MonitorExportResultDto {
            cancelled: false,
            file_path: Some(path.to_string_lossy().into_owned()),
            row_count,
            byte_size: bytes.len(),
        })
    }

    pub fn get_performance_telemetry(
        &self,
        app: &AppHandle,
    ) -> AppResult<MonitorPerformanceTelemetryDto> {
        let last = match self
            .samplers
            .lock()
            .ok()
            .and_then(|g| g.last_sample.clone())
        {
            Some(s) => s,
            None => self.collect_sample_internal(app, 1000)?,
        };

        let active_subscribers = self
            .subscriptions
            .lock()
            .map(|s| {
                s.values()
                    .filter(|v| v.last_heartbeat.elapsed() < Duration::from_secs(15))
                    .count()
            })
            .unwrap_or(0);

        let (collector_avg_ms, collector_last_ms) = self
            .samplers
            .lock()
            .map(|g| {
                let last_ms = g.collector_durations_ms.back().copied().unwrap_or(0.0);
                let avg = if g.collector_durations_ms.is_empty() {
                    0.0
                } else {
                    g.collector_durations_ms.iter().sum::<f64>()
                        / g.collector_durations_ms.len() as f64
                };
                (avg, last_ms)
            })
            .unwrap_or((0.0, 0.0));

        let pending_db_buffer = self.pending_raw.lock().map(|b| b.len()).unwrap_or(0);
        let stats = self.db_stats().ok();

        Ok(MonitorPerformanceTelemetryDto {
            sampled_at_ms: last.sampled_at_ms,
            active_subscribers,
            current_interval_ms: last.interval_ms,
            collector_avg_ms,
            collector_last_ms,
            cpu_total_percent: last.cpu.total_percent,
            memory_used_percent: last.memory.usage_percent,
            gpu_total_percent: last.gpus.first().and_then(|g| g.total_utilization_percent),
            self_pid: last.socket_summary.self_pid,
            self_cpu_percent: last.socket_summary.self_cpu_percent,
            self_working_set_bytes: last.socket_summary.self_working_set_bytes,
            self_private_bytes: None,
            webview_process_count: last.socket_summary.webview_process_count,
            webview_working_set_bytes: last.socket_summary.webview_working_set_bytes,
            db_size_bytes: stats.as_ref().map(|s| s.file_size_bytes).unwrap_or(0),
            db_raw_rows: stats.as_ref().map(|s| s.raw_rows).unwrap_or(0),
            db_rollup_rows: stats
                .as_ref()
                .map(|s| s.rollup_1m_rows + s.rollup_1h_rows)
                .unwrap_or(0),
            pending_db_buffer,
        })
    }
}

fn opt_f64_str(v: Option<f64>) -> String {
    v.map(|x| format!("{x:.2}")).unwrap_or_default()
}

fn format_compact_rate(bps: Option<f64>) -> String {
    let Some(bytes_per_sec) = bps else {
        return "--".to_string();
    };
    if bytes_per_sec < 1024.0 {
        format!("{bytes_per_sec:.0}B/s")
    } else if bytes_per_sec < 1024.0 * 1024.0 {
        format!("{:.1}K/s", bytes_per_sec / 1024.0)
    } else {
        format!("{:.1}M/s", bytes_per_sec / (1024.0 * 1024.0))
    }
}
