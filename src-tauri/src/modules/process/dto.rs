use serde::{Deserialize, Serialize};

mod opt_u64_str {
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(val: &Option<u64>, s: S) -> Result<S::Ok, S::Error> {
        match val {
            Some(v) => s.serialize_str(&v.to_string()),
            None => s.serialize_none(),
        }
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Option<u64>, D::Error> {
        let opt = Option::<serde_json::Value>::deserialize(d)?;
        match opt {
            None | Some(serde_json::Value::Null) => Ok(None),
            Some(serde_json::Value::String(text)) => text
                .trim()
                .parse::<u64>()
                .map(Some)
                .map_err(serde::de::Error::custom),
            Some(serde_json::Value::Number(num)) => num
                .as_u64()
                .map(Some)
                .ok_or_else(|| serde::de::Error::custom("invalid u64")),
            _ => Err(serde::de::Error::custom("expected string, number, or null")),
        }
    }
}

use crate::platform::windows::network::{
    AddressFamilyKind, BindProbeResult, BindScope, DynamicPortRangeInfo, TcpConnectionState,
    TransportProtocol,
};
use crate::platform::windows::process::{FieldAvailability, ProcessAccessLevel, SignatureStatus};
use crate::platform::windows::services::{WindowsServiceStartType, WindowsServiceState};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessSummaryDto {
    pub pid: u32,
    pub parent_pid: u32,
    pub parent_valid: bool,
    pub name: String,
    pub exe_name: String,
    pub exe_path: Option<String>,
    pub exe_path_status: FieldAvailability,
    #[serde(with = "opt_u64_str")]
    pub creation_time_100ns: Option<u64>,
    pub uptime_ms: Option<u64>,
    pub user_name: Option<String>,
    pub user_status: FieldAvailability,
    pub session_id: Option<u32>,
    pub arch: Option<String>,
    pub cpu_total_percent: Option<f64>,
    pub cpu_single_core_percent: Option<f64>,
    pub cpu_status: FieldAvailability,
    pub working_set_bytes: Option<u64>,
    pub private_bytes: Option<u64>,
    pub memory_status: FieldAvailability,
    pub thread_count: u32,
    pub handle_count: Option<u32>,
    pub io_read_bytes: Option<u64>,
    pub io_write_bytes: Option<u64>,
    pub listening_port_count: usize,
    pub established_connection_count: usize,
    pub service_names: Vec<String>,
    pub dev_service_hint: Option<String>,
    pub access_level: ProcessAccessLevel,
    pub is_protected: bool,
    pub is_critical_blocked: bool,
    pub requires_elevation: bool,
    pub is_self: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessTreeNodeDto {
    pub pid: u32,
    pub parent_pid: u32,
    pub name: String,
    pub exe_path: Option<String>,
    #[serde(with = "opt_u64_str")]
    pub creation_time_100ns: Option<u64>,
    pub cpu_total_percent: Option<f64>,
    pub working_set_bytes: Option<u64>,
    pub listening_port_count: usize,
    pub service_count: usize,
    pub is_protected: bool,
    pub is_critical_blocked: bool,
    pub is_self: bool,
    pub parent_status: String,
    pub children: Vec<ProcessTreeNodeDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkEndpointDto {
    pub id: String,
    pub protocol: TransportProtocol,
    pub family: AddressFamilyKind,
    pub local_addr: String,
    pub local_port: u16,
    pub remote_addr: Option<String>,
    pub remote_port: Option<u16>,
    pub pid: u32,
    pub process_name: Option<String>,
    pub process_exe_path: Option<String>,
    pub process_user: Option<String>,
    #[serde(with = "opt_u64_str")]
    pub process_creation_time_100ns: Option<u64>,
    pub tcp_state: Option<TcpConnectionState>,
    pub is_listening: bool,
    pub bind_scope: BindScope,
    pub service_names: Vec<String>,
    pub dev_service_hint: Option<String>,
    pub common_port_hint: Option<String>,
    pub first_observed_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsServiceDto {
    pub service_name: String,
    pub display_name: String,
    pub state: WindowsServiceState,
    pub pid: Option<u32>,
    pub process_name: Option<String>,
    pub service_type_label: String,
    pub can_stop: bool,
    pub is_protected_critical: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsServiceDetailsDto {
    pub service_name: String,
    pub display_name: String,
    pub state: WindowsServiceState,
    pub pid: Option<u32>,
    pub process_name: Option<String>,
    pub start_type: WindowsServiceStartType,
    pub binary_path: Option<String>,
    pub account_name: Option<String>,
    pub description: Option<String>,
    pub can_control: bool,
    pub is_protected_critical: bool,
    pub access_denied: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevServiceMatchDto {
    pub kind: String,
    pub pid: u32,
    pub process_name: String,
    pub exe_path: Option<String>,
    pub evidence: String,
    pub listening_ports: Vec<u16>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemSnapshotMetricsDto {
    pub total_processes: usize,
    pub accessible_processes: usize,
    pub total_threads: u64,
    pub logical_processors: u32,
    pub cpu_sampling_ready: bool,
    pub tcp_listening_count: usize,
    pub udp_bound_count: usize,
    pub ipv4_endpoint_count: usize,
    pub ipv6_endpoint_count: usize,
    pub tcp_established_count: usize,
    pub running_services_count: usize,
    pub self_pid: u32,
    pub self_elevated: bool,
    pub sampled_at_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessSnapshotDto {
    pub snapshot_seq: u64,
    pub metrics: SystemSnapshotMetricsDto,
    pub processes: Vec<ProcessSummaryDto>,
    pub endpoints: Vec<NetworkEndpointDto>,
    pub services: Vec<WindowsServiceDto>,
    pub dev_services: Vec<DevServiceMatchDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessDetailsDto {
    pub pid: u32,
    pub exists: bool,
    pub summary: Option<ProcessSummaryDto>,
    #[serde(with = "opt_u64_str")]
    pub creation_time_100ns: Option<u64>,
    pub exe_path: Option<String>,
    pub command_line: Option<String>,
    pub command_line_status: FieldAvailability,
    pub file_version: Option<String>,
    pub file_description: Option<String>,
    pub product_name: Option<String>,
    pub company_name: Option<String>,
    pub signature_status: SignatureStatus,
    pub window_count: usize,
    pub is_elevated: Option<bool>,
    pub parent_summary: Option<ProcessSummaryDto>,
    pub children: Vec<ProcessSummaryDto>,
    pub endpoints: Vec<NetworkEndpointDto>,
    pub services: Vec<WindowsServiceDto>,
    pub safety: TargetSafetyAssessmentDto,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetSafetyAssessmentDto {
    pub pid: u32,
    pub can_terminate: bool,
    pub can_request_close: bool,
    pub is_self: bool,
    pub is_critical_blocked: bool,
    pub is_protected: bool,
    pub requires_elevation: bool,
    pub hosted_services: Vec<String>,
    pub child_pids: Vec<u32>,
    pub warning_keys: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessControlRequest {
    pub pid: u32,
    #[serde(with = "opt_u64_str")]
    pub expected_creation_time_100ns: Option<u64>,
    pub expected_name: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProcessActionOutcome {
    GracefulSignaled,
    GracefulExited,
    Terminated,
    TreeTerminated,
    NoCloseWindow,
    PermissionDenied,
    BlockedCritical,
    ProcessExited,
    TargetIdentityChanged,
    ServiceRestarted,
    PortStillOccupiedByOther,
    PortNotYetReleased,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessActionResultDto {
    pub outcome: ProcessActionOutcome,
    pub pid: u32,
    pub affected_pids: Vec<u32>,
    pub failed_pids: Vec<u32>,
    pub message_key: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortLookupResultDto {
    pub query: String,
    pub parsed_ports: Vec<u16>,
    pub endpoints: Vec<NetworkEndpointDto>,
    pub processes: Vec<ProcessSummaryDto>,
    pub has_ephemeral_zero: bool,
    pub sampled_at_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortDiagnosticsReportDto {
    pub port: u16,
    pub sampled_at_ms: u64,
    pub is_occupied_tcp: bool,
    pub is_occupied_udp: bool,
    pub has_time_wait_or_residual: bool,
    pub in_dynamic_ephemeral_range: bool,
    pub dynamic_range: DynamicPortRangeInfo,
    pub endpoints: Vec<NetworkEndpointDto>,
    pub related_processes: Vec<ProcessSummaryDto>,
    pub related_services: Vec<WindowsServiceDto>,
    pub bind_probes: Vec<BindProbeResult>,
    pub observation_keys: Vec<String>,
    pub possible_cause_keys: Vec<String>,
    pub recommendation_keys: Vec<String>,
    pub limitation_keys: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortReleaseRequest {
    pub port: u16,
    pub target_pid: u32,
    #[serde(with = "opt_u64_str")]
    pub expected_creation_time_100ns: Option<u64>,
    pub mode: String, // "graceful" | "terminate" | "service_stop"
    pub service_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortReleaseResultDto {
    pub port: u16,
    pub target_pid: u32,
    pub outcome: ProcessActionOutcome,
    pub port_free_after: bool,
    pub remaining_endpoints: Vec<NetworkEndpointDto>,
    pub target_still_running: bool,
    pub detail: Option<String>,
    pub verified_at_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceControlResultDto {
    pub service_name: String,
    pub succeeded: bool,
    pub permission_denied: bool,
    pub critical_blocked: bool,
    pub new_state: WindowsServiceState,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessOperationLogDto {
    pub id: String,
    pub timestamp_ms: u64,
    pub operation_type: String,
    pub target_label: String,
    pub outcome: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_detail: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessExportRequest {
    pub format: String, // "csv" | "json" | "txt"
    pub scope: String,  // "processes" | "ports" | "connections"
    pub include_sensitive_fields: bool,
    pub pids_filter: Option<Vec<u32>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessExportResultDto {
    pub cancelled: bool,
    pub saved_path: Option<String>,
    pub row_count: usize,
    pub excluded_sensitive_fields: bool,
}
