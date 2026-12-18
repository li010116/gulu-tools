use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::platform::windows::frp_credentials::CredentialStorageBackend;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ConfigFormat {
    Toml,
    Yaml,
    Json,
    Ini,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AuthMethod {
    Token,
    Oidc,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TransportProtocol {
    Tcp,
    Kcp,
    Quic,
    Websocket,
    Wss,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProxyType {
    Tcp,
    Udp,
    Http,
    Https,
    Tcpmux,
    Stcp,
    Sudp,
    Xtcp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VisitorType {
    Stcp,
    Sudp,
    Xtcp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProfileRunMode {
    ManagedProcess,
    Background,
    WindowsService,
    External,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProfileStartupPolicy {
    Manual,
    OnAppStart,
    OnWindowsLogin,
    WindowsServiceAuto,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProxyPluginType {
    #[default]
    None,
    HttpProxy,
    Socks5,
    StaticFile,
    Https2http,
    Https2https,
    Http2https,
    Http2http,
    Tls2raw,
    UnixDomainSocket,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TlsConfig {
    pub enable: bool,
    pub disable_custom_tls_first_byte: Option<bool>,
    pub trusted_ca_file: Option<String>,
    pub cert_file: Option<String>,
    pub key_file: Option<String>,
    pub server_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportConfig {
    pub protocol: TransportProtocol,
    pub tcp_mux: bool,
    pub tcp_mux_keepalive_interval: Option<u32>,
    pub heartbeat_interval: Option<u32>,
    pub heartbeat_timeout: Option<u32>,
    pub dial_server_timeout: Option<u32>,
    pub dial_server_keepalive: Option<i32>,
    pub pool_count: Option<u32>,
    pub proxy_url: Option<String>,
    pub tls: TlsConfig,
}

impl Default for TransportConfig {
    fn default() -> Self {
        Self {
            protocol: TransportProtocol::Tcp,
            tcp_mux: true,
            tcp_mux_keepalive_interval: None,
            heartbeat_interval: Some(30),
            heartbeat_timeout: Some(90),
            dial_server_timeout: Some(10),
            dial_server_keepalive: None,
            pool_count: None,
            proxy_url: None,
            tls: TlsConfig {
                enable: true,
                disable_custom_tls_first_byte: None,
                trusted_ca_file: None,
                cert_file: None,
                key_file: None,
                server_name: None,
            },
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OidcConfig {
    pub client_id: String,
    pub client_secret_cred_id: Option<String>,
    pub audience: Option<String>,
    pub scope: Option<String>,
    pub token_endpoint_url: String,
    pub additional_endpoint_params: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DashboardConnectionConfig {
    pub enabled: bool,
    pub addr: String,
    pub port: u16,
    pub username: String,
    pub password_cred_id: Option<String>,
    pub use_tls: bool,
    pub ca_cert_file: Option<String>,
    pub timeout_ms: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerProfile {
    pub id: String,
    pub name: String,
    pub description: String,
    pub server_addr: String,
    pub server_port: u16,
    pub user: Option<String>,
    pub tags: Vec<String>,
    pub auth_method: AuthMethod,
    pub token_cred_id: Option<String>,
    pub oidc: Option<OidcConfig>,
    pub dns_server: Option<String>,
    pub nat_hole_stun_server: Option<String>,
    pub transport: TransportConfig,
    pub dashboard: Option<DashboardConnectionConfig>,
    pub known_server_version: Option<String>,
    pub last_connected_at_ms: Option<i64>,
    pub last_diagnostic_status: Option<String>,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HealthCheckConfig {
    pub check_type: Option<String>, // "tcp" | "http"
    pub timeout_seconds: Option<u32>,
    pub max_failed: Option<u32>,
    pub interval_seconds: Option<u32>,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProxyPluginConfig {
    pub plugin_type: ProxyPluginType,
    pub http_user: Option<String>,
    pub http_password_cred_id: Option<String>,
    pub socks_user: Option<String>,
    pub socks_password_cred_id: Option<String>,
    pub local_path: Option<String>,
    pub strip_prefix: Option<String>,
    pub local_addr: Option<String>,
    pub crt_path: Option<String>,
    pub key_path: Option<String>,
    pub host_header_rewrite: Option<String>,
    pub unix_path: Option<String>,
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyConfig {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub proxy_type: ProxyType,
    pub local_ip: String,
    pub local_port: Option<u16>,
    pub remote_port: Option<u16>,
    pub custom_domains: Vec<String>,
    pub subdomain: Option<String>,
    pub locations: Vec<String>,
    pub http_user: Option<String>,
    pub http_password_cred_id: Option<String>,
    pub host_header_rewrite: Option<String>,
    pub request_headers: BTreeMap<String, String>,
    pub response_headers: BTreeMap<String, String>,
    pub route_by_http_user: Option<String>,
    pub multiplexer: Option<String>,
    pub secret_key_cred_id: Option<String>,
    pub allow_users: Vec<String>,
    pub use_encryption: bool,
    pub use_compression: bool,
    pub bandwidth_limit: Option<String>,
    pub bandwidth_limit_mode: Option<String>,
    pub group: Option<String>,
    pub group_key_cred_id: Option<String>,
    pub proxy_protocol_version: Option<String>,
    pub health_check: Option<HealthCheckConfig>,
    pub plugin: Option<ProxyPluginConfig>,
    pub metadatas: BTreeMap<String, String>,
    pub annotations: BTreeMap<String, String>,
    pub unknown_fields: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VisitorConfig {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub visitor_type: VisitorType,
    pub server_name: String,
    pub server_user: Option<String>,
    pub secret_key_cred_id: Option<String>,
    pub bind_addr: String,
    pub bind_port: u16,
    pub fallback_to: Option<String>,
    pub fallback_timeout_ms: Option<u32>,
    pub keep_tunnel_open: Option<bool>,
    pub max_retries_an_hour: Option<u32>,
    pub min_retry_interval: Option<u32>,
    pub use_encryption: bool,
    pub use_compression: bool,
    pub unknown_fields: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconnectPolicy {
    pub login_fail_exit: bool,
    pub auto_restart_on_crash: bool,
    pub max_retries: u32,
    pub initial_backoff_secs: u32,
    pub max_backoff_secs: u32,
    pub stability_reset_secs: u32,
}

impl Default for ReconnectPolicy {
    fn default() -> Self {
        Self {
            login_fail_exit: true,
            auto_restart_on_crash: true,
            max_retries: 5,
            initial_backoff_secs: 3,
            max_backoff_secs: 60,
            stability_reset_secs: 180,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogPolicy {
    pub level: String, // "trace" | "debug" | "info" | "warn" | "error"
    pub max_days: u32,
    pub disable_print_color: bool,
}

impl Default for LogPolicy {
    fn default() -> Self {
        Self {
            level: "info".to_string(),
            max_days: 7,
            disable_print_color: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpcProfile {
    pub id: String,
    pub name: String,
    pub description: String,
    pub enabled: bool,
    pub favorite: bool,
    pub group_name: String,
    pub environment: String, // "dev" | "test" | "prod" | "home" | "nas" | custom
    pub tags: Vec<String>,
    pub server_id: Option<String>,
    /// Inline server snapshot used if standalone / imported without server profile link
    pub standalone_server_addr: Option<String>,
    pub standalone_server_port: Option<u16>,
    pub standalone_auth_method: Option<AuthMethod>,
    pub standalone_token_cred_id: Option<String>,
    pub standalone_transport: Option<TransportConfig>,
    pub version_id: Option<String>, // None -> use global default installed version
    pub run_mode: ProfileRunMode,
    pub startup_policy: ProfileStartupPolicy,
    pub work_dir: Option<String>,
    pub config_format: ConfigFormat,
    pub enable_admin_api: bool,
    pub preferred_admin_port: Option<u16>,
    pub includes: Vec<String>,
    pub feature_gates: BTreeMap<String, bool>,
    pub metadatas: BTreeMap<String, String>,
    pub log_policy: LogPolicy,
    pub reconnect_policy: ReconnectPolicy,
    pub proxies: Vec<ProxyConfig>,
    pub visitors: Vec<VisitorConfig>,
    pub unknown_fields: BTreeMap<String, Value>,
    /// Preserved raw user source (e.g. comments/env templates) when source mode was edited directly
    pub raw_source_override: Option<String>,
    pub has_unrepresentable_source: bool,
    pub pending_restart: bool,
    pub config_revision: u64,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledVersionRecord {
    pub id: String,
    pub version: String,  // e.g. "0.61.1"
    pub tag_name: String, // e.g. "v0.61.1" or "local"
    pub arch: String,     // "windows-amd64" | "windows-arm64" | "custom"
    pub binary_path: String,
    pub source_kind: String, // "github-release" | "custom-mirror" | "local-import"
    pub source_url: Option<String>,
    pub sha256: String,
    pub official_digest: Option<String>,
    pub official_verified: bool,
    pub verification_note: String,
    pub is_prerelease: bool,
    pub is_default: bool,
    pub installed_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredCredentialMeta {
    pub id: String,
    pub label: String,
    pub kind: crate::platform::windows::frp_credentials::CredentialKind,
    pub backend: CredentialStorageBackend,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}
