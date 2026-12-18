use serde::{Deserialize, Serialize};

use crate::platform::windows::frp_credentials::CredentialMetadataDto;
use crate::platform::windows::frp_service::FrpServiceStatusDto;
use crate::storage::frp_db::{ConfigHistoryRow, OperationHistoryRow};

use super::models::{ConfigFormat, FrpcProfile, InstalledVersionRecord, ServerProfile};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProcessRunState {
    Stopped,
    Starting,
    Running,
    Stopping,
    Exited,
    Crashed,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ConnectionState {
    Unknown,
    Connecting,
    Connected,
    Reconnecting,
    AuthenticationFailed,
    ConnectionFailed,
    Disconnected,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProxyRunState {
    Disabled,
    Pending,
    Registered,
    Running,
    Error,
    Unknown,
    Stopped,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProxyHealthGrade {
    Healthy,
    Degraded,
    Unhealthy,
    Unknown,
    Disabled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyHealthBreakdownDto {
    pub registration: String, // "registered" | "error" | "pending" | "disabled" | "unknown"
    pub local_service: String, // "reachable" | "unreachable" | "not_applicable" | "unknown"
    pub tunnel: String,       // "active" | "disconnected" | "p2p_fallback" | "unknown"
    pub external_reachability: String, // "reachable" | "unreachable" | "not_tested"
    pub health_check: String, // "configured" | "not_configured"
    pub grade: ProxyHealthGrade,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyRuntimeStatusDto {
    pub name: String,
    pub proxy_type: String,
    pub state: ProxyRunState,
    pub err: Option<String>,
    pub local_addr: Option<String>,
    pub remote_addr: Option<String>,
    pub plugin: Option<String>,
    pub health: ProxyHealthBreakdownDto,
    pub today_traffic_in_bytes: Option<u64>,
    pub today_traffic_out_bytes: Option<u64>,
    pub cur_conns: Option<u64>,
    pub data_source: String, // "frpc_admin_api" | "frps_dashboard" | "log_inference" | "none"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileRuntimeStateDto {
    pub profile_id: String,
    pub profile_name: String,
    pub process_state: ProcessRunState,
    pub connection_state: ConnectionState,
    pub pid: Option<u32>,
    pub creation_time_100ns: Option<u64>,
    pub binary_path: Option<String>,
    pub binary_version: Option<String>,
    pub admin_port: Option<u16>,
    pub started_at_ms: Option<i64>,
    pub last_connected_at_ms: Option<i64>,
    pub exit_code: Option<i32>,
    pub restart_count: u32,
    pub last_error: Option<String>,
    pub matched_diagnostic_rule_id: Option<String>,
    pub cpu_percent: Option<f64>,
    pub memory_bytes: Option<u64>,
    pub thread_count: Option<u32>,
    pub handle_count: Option<u32>,
    pub pending_restart: bool,
    pub proxies: Vec<ProxyRuntimeStatusDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalFrpcProcessDto {
    pub pid: u32,
    pub name: String,
    pub exe_path: Option<String>,
    pub command_line: Option<String>,
    pub cpu_percent: Option<f64>,
    pub memory_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseAssetDto {
    pub name: String,
    pub arch: String,
    pub download_url: String,
    pub size_bytes: u64,
    pub official_digest: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseInfoDto {
    pub tag_name: String,
    pub version: String,
    pub name: String,
    pub prerelease: bool,
    pub published_at: String,
    pub html_url: String,
    pub body: String,
    pub checksums_url: Option<String>,
    pub assets: Vec<ReleaseAssetDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpMirrorProbeTargetDto {
    pub id: String,
    pub label: String,
    pub mirror_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpMirrorProbeResultDto {
    pub id: String,
    pub label: String,
    pub mirror_url: Option<String>,
    pub list_reachable: bool,
    pub list_status: Option<u16>,
    pub download_reachable: bool,
    pub download_status: Option<u16>,
    pub latency_ms: Option<u64>,
    pub error_detail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryHealthDto {
    pub version_id: String,
    pub exists: bool,
    pub detected_version: Option<String>,
    pub actual_sha256: Option<String>,
    pub hash_matches_record: bool,
    pub possibly_quarantined: bool,
    pub message_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionCapabilitiesDto {
    pub version_label: String,
    pub major: u32,
    pub minor: u32,
    pub patch: u32,
    pub is_custom_unknown: bool,
    pub supports_toml: bool,
    pub supports_yaml: bool,
    pub supports_json: bool,
    pub supports_ini_only: bool,
    pub supports_verify_cmd: bool,
    pub supports_reload_cmd: bool,
    pub supports_web_server: bool,
    pub supports_feature_gates: bool,
    pub supports_store_api: bool,
    pub supports_hot_cert_reload: bool,
    pub supported_proxy_types: Vec<String>,
    pub supported_visitor_types: Vec<String>,
    pub supported_transports: Vec<String>,
    pub supported_plugins: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationIssueDto {
    pub layer: String, // "syntax" | "schema" | "frpc_verify" | "environment" | "connectivity"
    pub severity: String, // "error" | "warning" | "info"
    pub field: Option<String>,
    pub line: Option<u32>,
    pub message_key: String,
    pub raw_detail: Option<String>,
    pub params: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationReportDto {
    pub valid: bool,
    pub ran_frpc_verify: bool,
    pub frpc_verify_output: Option<String>,
    pub issues: Vec<ValidationIssueDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigSyncResultDto {
    pub profile: FrpcProfile,
    pub rendered_source: String,
    pub preserved_unknown_count: usize,
    pub has_unrepresentable_source: bool,
    pub warning_keys: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreviewDto {
    pub detected_format: ConfigFormat,
    pub detected_legacy_ini: bool,
    pub profile: FrpcProfile,
    pub server_candidate: Option<ServerProfile>,
    pub extracted_secret_fields: Vec<String>,
    pub migrated_notes: Vec<String>,
    pub unmigrated_ini_keys: Vec<String>,
    pub warnings: Vec<String>,
    pub normalized_toml_preview: String,
    pub name_conflict: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResultDto {
    pub file_path: String,
    pub mode: String,
    pub included_secrets: bool,
    pub bytes_written: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpLogEntryDto {
    pub seq: u64,
    pub profile_id: String,
    pub ts_ms: i64,
    pub level: String,  // "trace" | "debug" | "info" | "warn" | "error"
    pub source: String, // "frpc_stdout" | "frpc_stderr" | "frpc_file" | "supervisor" | "service" | "diagnostic"
    pub proxy_name: Option<String>,
    pub message: String,
    pub diagnostic_hint_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticRuleMatchDto {
    pub rule_id: String,
    pub title_key: String,
    pub signature: String,
    pub causes_keys: Vec<String>,
    pub config_pointers: Vec<String>,
    pub actions_keys: Vec<String>,
    pub doc_url: String,
    pub requires_user_action: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticCheckItemDto {
    pub stage: String, // "local" | "server" | "proxy"
    pub id: String,
    pub title_key: String,
    pub status: String, // "pass" | "warn" | "fail" | "info" | "unavailable"
    pub observed_fact: String,
    pub possible_cause: Option<String>,
    pub recommended_action: Option<String>,
    pub duration_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticReportDto {
    pub profile_id: String,
    pub ran_at_ms: i64,
    pub overall_status: String, // "healthy" | "degraded" | "failed"
    pub checks: Vec<DiagnosticCheckItemDto>,
    pub matched_rules: Vec<DiagnosticRuleMatchDto>,
    pub rtt_ms: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpsProxyDto {
    pub name: String,
    pub proxy_type: String,
    pub status: String,
    pub remote_port: Option<u16>,
    pub today_traffic_in: Option<u64>,
    pub today_traffic_out: Option<u64>,
    pub cur_conns: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpsDashboardSnapshotDto {
    pub server_id: String,
    pub version: Option<String>,
    pub client_counts: Option<u64>,
    pub total_traffic_in: Option<u64>,
    pub total_traffic_out: Option<u64>,
    pub cur_conns: Option<u64>,
    pub missing_types: Vec<String>,
    pub proxies: Vec<FrpsProxyDto>,
    pub fetched_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpTemplateDto {
    pub id: String,
    pub category: String, // "developer" | "remote" | "homelab" | "database"
    pub title_key: String,
    pub desc_key: String,
    pub security_warning_key: Option<String>,
    pub recommends_private_mode: bool,
    pub proxy_type: String,
    pub default_local_ip: String,
    pub default_local_port: u16,
    pub default_remote_port: Option<u16>,
    pub suggested_domains: Vec<String>,
    pub suggested_notes_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchActionItemResultDto {
    pub profile_id: String,
    pub profile_name: String,
    pub ok: bool,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpWorkspaceSnapshotDto {
    pub servers: Vec<ServerProfile>,
    pub profiles: Vec<FrpcProfile>,
    pub versions: Vec<InstalledVersionRecord>,
    pub credentials: Vec<CredentialMetadataDto>,
    pub runtimes: Vec<ProfileRuntimeStateDto>,
    pub external_processes: Vec<ExternalFrpcProcessDto>,
    pub service_statuses: Vec<FrpServiceStatusDto>,
    pub operations: Vec<OperationHistoryRow>,
    pub host_arch: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileHistoryBundleDto {
    pub history: Vec<ConfigHistoryRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrateBinariesResultDto {
    pub target_dir: String,
    pub migrated_count: usize,
    pub skipped_count: usize,
    pub failed_items: Vec<String>,
}
