use serde::{Deserialize, Serialize};

use crate::platform::windows::monitor_cpu::{CpuSampleData, CpuStaticInfo, MetricAvailability};
use crate::platform::windows::monitor_gpu::{GpuAdapterSample, GpuAdapterStatic, ProcessGpuUsage};
use crate::platform::windows::monitor_hardware_power::{
    PowerBatterySnapshot, SensorReading, SystemAndMotherboardInfo,
};
use crate::platform::windows::monitor_memory::{MemoryDimmInfo, MemorySnapshotData};
use crate::platform::windows::monitor_network::{
    HostsEntryInfo, NetworkAdapterInfo, NetworkAdapterSample, RouteEntryInfo, WifiInterfaceSnapshot,
};
use crate::platform::windows::monitor_storage::{
    LogicalVolumeInfo, PhysicalDiskSample, PhysicalDiskStatic,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessRankingItemDto {
    pub pid: u32,
    pub name: String,
    pub exe_name: String,
    pub cpu_percent: Option<f64>,
    pub working_set_bytes: Option<u64>,
    pub io_bytes: Option<u64>,
    pub gpu_percent: Option<f64>,
    pub listening_ports: usize,
    pub is_self: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SocketSummaryDto {
    pub total_processes: usize,
    pub total_threads: u64,
    pub tcp_listening_count: usize,
    pub tcp_established_count: usize,
    pub udp_bound_count: usize,
    pub self_pid: u32,
    pub self_elevated: bool,
    pub self_cpu_percent: Option<f64>,
    pub self_working_set_bytes: Option<u64>,
    pub webview_process_count: usize,
    pub webview_working_set_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorStaticInfoDto {
    pub cpu: CpuStaticInfo,
    pub memory_dimms: Vec<MemoryDimmInfo>,
    pub dimms_availability: MetricAvailability,
    pub physical_disks: Vec<PhysicalDiskStatic>,
    pub gpus: Vec<GpuAdapterStatic>,
    pub system_hardware: SystemAndMotherboardInfo,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorSampleDto {
    pub seq: u64,
    pub sampled_at_ms: i64,
    pub interval_ms: u64,
    pub collector_duration_ms: f64,
    pub cpu: CpuSampleData,
    pub memory: MemorySnapshotData,
    pub volumes: Vec<LogicalVolumeInfo>,
    pub disks: Vec<PhysicalDiskSample>,
    pub gpus: Vec<GpuAdapterSample>,
    pub gpu_top_processes: Vec<ProcessGpuUsage>,
    pub adapters: Vec<NetworkAdapterInfo>,
    pub adapter_samples: Vec<NetworkAdapterSample>,
    pub primary_adapter_luid: Option<u64>,
    pub total_net_up_bps: Option<f64>,
    pub total_net_down_bps: Option<f64>,
    pub wifi: Vec<WifiInterfaceSnapshot>,
    pub power: PowerBatterySnapshot,
    pub sensors: Vec<SensorReading>,
    pub socket_summary: SocketSummaryDto,
    pub top_cpu_processes: Vec<ProcessRankingItemDto>,
    pub top_memory_processes: Vec<ProcessRankingItemDto>,
    pub top_io_processes: Vec<ProcessRankingItemDto>,
    pub active_alert_count: usize,
    pub critical_alert_count: usize,
    pub history_recording: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkRouteOverviewDto {
    pub routes: Vec<RouteEntryInfo>,
    pub hosts: Vec<HostsEntryInfo>,
    pub dns_servers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PingRequestDto {
    pub host: String,
    pub count: Option<u32>,
    pub timeout_ms: Option<u32>,
    pub interval_ms: Option<u32>,
    pub payload_bytes: Option<usize>,
    pub prefer_ipv6: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TcpCheckRequestDto {
    pub host: String,
    pub port: u16,
    pub timeout_ms: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsLookupRequestDto {
    pub domain: String,
    pub record_type: String,
    pub custom_server: Option<String>,
    pub timeout_ms: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TracerouteRequestDto {
    pub host: String,
    pub max_hops: Option<u8>,
    pub timeout_ms: Option<u32>,
    pub probes_per_hop: Option<u8>,
    pub resolve_hostnames: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualityTargetStatusDto {
    pub target_id: String,
    pub label: String,
    pub host: String,
    pub mode: String,
    pub port: Option<u16>,
    pub interval_seconds: u32,
    pub enabled: bool,
    pub last_checked_ms: Option<i64>,
    pub last_latency_ms: Option<f64>,
    pub avg_latency_ms: Option<f64>,
    pub loss_percent: f64,
    pub reachable: Option<bool>,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertRuleRuntimeDto {
    pub id: String,
    pub name: String,
    pub metric: String,
    pub operator: String,
    pub threshold: f64,
    pub duration_seconds: u32,
    pub hysteresis: f64,
    pub cooldown_seconds: u32,
    pub severity: String,
    pub enabled: bool,
    pub target_id: Option<String>,
    pub notify_toast: bool,
    pub notify_tray: bool,
    pub state: String,
    pub last_value: Option<f64>,
    pub last_changed_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorExportRequestDto {
    pub format: String,
    pub range: String,
    pub redact_sensitive: bool,
    pub include_hardware: bool,
    pub include_history: bool,
    pub include_traffic: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorExportResultDto {
    pub cancelled: bool,
    pub file_path: Option<String>,
    pub row_count: usize,
    pub byte_size: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorPerformanceTelemetryDto {
    pub sampled_at_ms: i64,
    pub active_subscribers: usize,
    pub current_interval_ms: u64,
    pub collector_avg_ms: f64,
    pub collector_last_ms: f64,
    pub cpu_total_percent: Option<f64>,
    pub memory_used_percent: f64,
    pub gpu_total_percent: Option<f64>,
    pub self_pid: u32,
    pub self_cpu_percent: Option<f64>,
    pub self_working_set_bytes: Option<u64>,
    pub self_private_bytes: Option<u64>,
    pub webview_process_count: usize,
    pub webview_working_set_bytes: u64,
    pub db_size_bytes: u64,
    pub db_raw_rows: u64,
    pub db_rollup_rows: u64,
    pub pending_db_buffer: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorSubscriptionConfigDto {
    pub subscriber_id: String,
    pub interval_ms: u64,
    pub visible: bool,
}
