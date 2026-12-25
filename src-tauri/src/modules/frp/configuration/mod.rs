use std::collections::{BTreeMap, HashSet};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rand::rngs::OsRng;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{Map as JsonMap, Value as JsonValue};
use toml_edit::{ArrayOfTables, DocumentMut, Item, Table, Value as TomlValue};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::platform::windows::frp_credentials::{CredentialKind, CredentialStoreState};

use super::compatibility::resolve_version_capabilities;
use super::dto::{ImportPreviewDto, ValidationIssueDto, ValidationReportDto};
use super::models::{
    AuthMethod, ConfigFormat, FrpcProfile, LogPolicy, OidcConfig, ProfileRunMode,
    ProfileStartupPolicy, ProxyConfig, ProxyPluginConfig, ProxyPluginType, ProxyType,
    ReconnectPolicy, ServerProfile, TransportConfig, TransportProtocol, VisitorConfig, VisitorType,
};

pub const ENCRYPTED_BUNDLE_MAGIC: &str = "DTFRP1";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RenderSecretMode {
    RedactedPreview,
    RuntimePlaintext,
    ExportSafePlaceholder,
}

#[derive(Debug, Clone)]
pub struct RuntimeAdminInjection {
    pub addr: String,
    pub port: u16,
    pub user: String,
    pub password: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncryptedFrpBundle {
    pub magic: String,
    pub format_version: u32,
    pub kdf: String,
    pub kdf_mem_kib: u32,
    pub kdf_iters: u32,
    pub kdf_parallelism: u32,
    pub cipher: String,
    pub salt_b64: String,
    pub nonce_b64: String,
    pub ciphertext_b64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortableBundlePayload {
    pub exported_at_ms: i64,
    pub servers: Vec<ServerProfile>,
    pub profiles: Vec<FrpcProfile>,
    pub secrets: BTreeMap<String, String>,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Multi-pattern secret redaction covering FRP tokens, passwords, secretKeys, HTTP Auth headers,
/// URL userinfo (`proto://user:pass@host`), OIDC client secrets, and PEM private keys.
pub fn redact_sensitive_text(raw: &str) -> String {
    if raw.is_empty() {
        return String::new();
    }
    let mut out = String::with_capacity(raw.len());
    let mut in_pem_key = false;

    for (idx, line) in raw.lines().enumerate() {
        if idx > 0 {
            out.push('\n');
        }
        let lower = line.to_ascii_lowercase();
        if lower.contains("-----begin") && lower.contains("private key") {
            in_pem_key = true;
            out.push_str("[REDACTED PEM PRIVATE KEY BLOCK]");
            continue;
        }
        if in_pem_key {
            if lower.contains("-----end") && lower.contains("private key") {
                in_pem_key = false;
            }
            continue;
        }

        let mut cleaned = redact_url_userinfo(line);
        cleaned = redact_authorization_header(&cleaned);
        cleaned = redact_kv_secrets(&cleaned);
        out.push_str(&cleaned);
    }
    out
}

fn redact_url_userinfo(line: &str) -> String {
    let mut result = line.to_string();
    for scheme in ["http://", "https://", "socks5://"] {
        if let Some(scheme_pos) = result.find(scheme) {
            let after_scheme = scheme_pos + scheme.len();
            let tail = &result[after_scheme..];
            if let Some(at_pos) = tail.find('@') {
                let auth_part = &tail[..at_pos];
                if auth_part.contains(':') && !auth_part.contains(' ') {
                    let mut next = String::with_capacity(result.len());
                    next.push_str(&result[..after_scheme]);
                    next.push_str("[REDACTED]@");
                    next.push_str(&tail[at_pos + 1..]);
                    result = next;
                }
            }
        }
    }
    result
}

fn redact_authorization_header(line: &str) -> String {
    let lower = line.to_ascii_lowercase();
    for prefix in ["authorization:", "bearer ", "basic "] {
        if let Some(pos) = lower.find(prefix) {
            let mut next = String::with_capacity(pos + prefix.len() + 12);
            next.push_str(&line[..pos + prefix.len()]);
            next.push_str(" [REDACTED]");
            return next;
        }
    }
    line.to_string()
}

fn redact_kv_secrets(line: &str) -> String {
    const SECRET_KEYS: &[&str] = &[
        "auth.token",
        "clientsecret",
        "client_secret",
        "secretkey",
        "secret_key",
        "groupkey",
        "group_key",
        "privilege_token",
        "httppassword",
        "http_pwd",
        "socks5_password",
        "password",
        "token",
    ];
    let lower = line.to_ascii_lowercase();
    for key in SECRET_KEYS {
        if let Some(pos) = lower.find(key) {
            // Confirm `=` or `:` assignment closely follows key.
            let after = &line[pos + key.len()..];
            let trimmed = after.trim_start();
            if trimmed.starts_with('=') || trimmed.starts_with(':') {
                let sep_idx = pos + key.len() + (after.len() - trimmed.len()) + 1;
                let mut next = String::with_capacity(sep_idx + 14);
                next.push_str(&line[..sep_idx]);
                next.push_str(" \"[REDACTED]\"");
                return next;
            }
        }
    }
    line.to_string()
}

fn parse_secret_ref_id(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let inner = trimmed
        .strip_prefix("<SECRET_REF:")
        .and_then(|s| s.strip_suffix('>'))?
        .trim();
    let valid = !inner.is_empty()
        && inner.len() <= 96
        && inner
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    if valid {
        Some(inner.to_string())
    } else {
        None
    }
}

fn is_non_secret_placeholder(raw: &str) -> bool {
    let t = raw.trim();
    t.is_empty()
        || t == "[REDACTED]"
        || (t.starts_with('<') && t.ends_with('>') && !t.contains(' '))
}

fn resolve_imported_secret(
    raw: &str,
    fallback_id: String,
    field_name: String,
    extracted_secrets: &mut BTreeMap<String, String>,
    extracted_secret_fields: &mut Vec<String>,
) -> Option<String> {
    if let Some(ref_id) = parse_secret_ref_id(raw) {
        return Some(ref_id);
    }
    if is_non_secret_placeholder(raw) {
        return None;
    }
    extracted_secrets.insert(fallback_id.clone(), raw.to_string());
    extracted_secret_fields.push(field_name);
    Some(fallback_id)
}

fn resolve_secret_value(
    cred_id: Option<&str>,
    creds: Option<&CredentialStoreState>,
    mode: RenderSecretMode,
    placeholder: &str,
) -> Option<String> {
    let id = cred_id.map(str::trim).filter(|s| !s.is_empty())?;
    match mode {
        RenderSecretMode::RedactedPreview => Some(format!("<SECRET_REF:{id}>")),
        RenderSecretMode::ExportSafePlaceholder => Some(placeholder.to_string()),
        RenderSecretMode::RuntimePlaintext => creds.and_then(|c| c.read_secret(id).ok().flatten()),
    }
}

struct EffectiveServerConfig {
    server_addr: String,
    server_port: u16,
    auth_method: AuthMethod,
    token_cred_id: Option<String>,
    user: Option<String>,
    transport: TransportConfig,
    oidc: Option<OidcConfig>,
    dns_server: Option<String>,
    nat_hole_stun_server: Option<String>,
}

fn resolve_effective_server(
    profile: &FrpcProfile,
    server: Option<&ServerProfile>,
) -> EffectiveServerConfig {
    if let Some(srv) = server {
        EffectiveServerConfig {
            server_addr: srv.server_addr.clone(),
            server_port: srv.server_port,
            auth_method: srv.auth_method,
            token_cred_id: srv.token_cred_id.clone(),
            user: srv.user.clone(),
            transport: srv.transport.clone(),
            oidc: srv.oidc.clone(),
            dns_server: srv.dns_server.clone(),
            nat_hole_stun_server: srv.nat_hole_stun_server.clone(),
        }
    } else {
        EffectiveServerConfig {
            server_addr: profile
                .standalone_server_addr
                .clone()
                .unwrap_or_else(|| "127.0.0.1".to_string()),
            server_port: profile.standalone_server_port.unwrap_or(7000),
            auth_method: profile.standalone_auth_method.unwrap_or(AuthMethod::Token),
            token_cred_id: profile.standalone_token_cred_id.clone(),
            user: None,
            transport: profile.standalone_transport.clone().unwrap_or_default(),
            oidc: None,
            dns_server: None,
            nat_hole_stun_server: None,
        }
    }
}

fn proxy_type_str(t: ProxyType) -> &'static str {
    match t {
        ProxyType::Tcp => "tcp",
        ProxyType::Udp => "udp",
        ProxyType::Http => "http",
        ProxyType::Https => "https",
        ProxyType::Tcpmux => "tcpmux",
        ProxyType::Stcp => "stcp",
        ProxyType::Sudp => "sudp",
        ProxyType::Xtcp => "xtcp",
    }
}

fn visitor_type_str(t: VisitorType) -> &'static str {
    match t {
        VisitorType::Stcp => "stcp",
        VisitorType::Sudp => "sudp",
        VisitorType::Xtcp => "xtcp",
    }
}

fn transport_protocol_str(p: TransportProtocol) -> &'static str {
    match p {
        TransportProtocol::Tcp => "tcp",
        TransportProtocol::Kcp => "kcp",
        TransportProtocol::Quic => "quic",
        TransportProtocol::Websocket => "websocket",
        TransportProtocol::Wss => "wss",
    }
}

fn plugin_type_str(p: ProxyPluginType) -> Option<&'static str> {
    match p {
        ProxyPluginType::None => None,
        ProxyPluginType::HttpProxy => Some("http_proxy"),
        ProxyPluginType::Socks5 => Some("socks5"),
        ProxyPluginType::StaticFile => Some("static_file"),
        ProxyPluginType::Https2http => Some("https2http"),
        ProxyPluginType::Https2https => Some("https2https"),
        ProxyPluginType::Http2https => Some("http2https"),
        ProxyPluginType::Http2http => Some("http2http"),
        ProxyPluginType::Tls2raw => Some("tls2raw"),
        ProxyPluginType::UnixDomainSocket => Some("unix_domain_socket"),
    }
}

fn json_val_to_toml_item(val: &JsonValue) -> Item {
    match val {
        JsonValue::Bool(b) => Item::Value(TomlValue::from(*b)),
        JsonValue::Number(n) => {
            if let Some(i) = n.as_i64() {
                Item::Value(TomlValue::from(i))
            } else if let Some(f) = n.as_f64() {
                Item::Value(TomlValue::from(f))
            } else {
                Item::Value(TomlValue::from(n.to_string()))
            }
        }
        JsonValue::String(s) => Item::Value(TomlValue::from(s.as_str())),
        JsonValue::Array(arr) => {
            let mut toml_arr = toml_edit::Array::new();
            for item in arr {
                if let Item::Value(v) = json_val_to_toml_item(item) {
                    toml_arr.push(v);
                }
            }
            Item::Value(TomlValue::Array(toml_arr))
        }
        JsonValue::Object(map) => {
            let mut tbl = Table::new();
            for (k, v) in map {
                tbl.insert(k, json_val_to_toml_item(v));
            }
            Item::Table(tbl)
        }
        JsonValue::Null => Item::None,
    }
}

fn json_value_from_toml_item(item: &Item) -> JsonValue {
    match item {
        Item::Value(v) => match v {
            TomlValue::String(s) => JsonValue::String(s.value().clone()),
            TomlValue::Integer(i) => JsonValue::Number((*i.value()).into()),
            TomlValue::Float(f) => serde_json::Number::from_f64(*f.value())
                .map(JsonValue::Number)
                .unwrap_or(JsonValue::Null),
            TomlValue::Boolean(b) => JsonValue::Bool(*b.value()),
            TomlValue::Datetime(dt) => JsonValue::String(dt.value().to_string()),
            TomlValue::Array(arr) => JsonValue::Array(
                arr.iter()
                    .map(|el| json_value_from_toml_item(&Item::Value(el.clone())))
                    .collect(),
            ),
            TomlValue::InlineTable(it) => {
                let mut map = JsonMap::new();
                for (k, val) in it.iter() {
                    map.insert(
                        k.to_string(),
                        json_value_from_toml_item(&Item::Value(val.clone())),
                    );
                }
                JsonValue::Object(map)
            }
        },
        Item::Table(tbl) => {
            let mut map = JsonMap::new();
            for (k, val) in tbl.iter() {
                map.insert(k.to_string(), json_value_from_toml_item(val));
            }
            JsonValue::Object(map)
        }
        Item::ArrayOfTables(aot) => JsonValue::Array(
            aot.iter()
                .map(|tbl| json_value_from_toml_item(&Item::Table(tbl.clone())))
                .collect(),
        ),
        Item::None => JsonValue::Null,
    }
}

fn set_toml_value(root: &mut Table, key: &str, new_val: TomlValue) {
    if let Some(Item::Value(existing)) = root.get_mut(key) {
        let decor = existing.decor().clone();
        *existing = new_val;
        *existing.decor_mut() = decor;
    } else {
        root.insert(key, Item::Value(new_val));
    }
}

fn set_nested_table_kv(root: &mut Table, sub_key: &str, key: &str, item: Item) {
    if !root.contains_key(sub_key) || !root[sub_key].is_table() {
        root.insert(sub_key, Item::Table(Table::new()));
    }
    if let Some(tbl) = root.get_mut(sub_key).and_then(Item::as_table_mut) {
        match item {
            Item::Value(v) => set_toml_value(tbl, key, v),
            other => {
                tbl.insert(key, other);
            }
        }
    }
}

/// Renders an FRPC profile to TOML, YAML, JSON, or Legacy INI.
/// When format is `ConfigFormat::Toml` and `profile.raw_source_override` parses cleanly as TOML,
/// `toml_edit::DocumentMut` is used so existing user comments, ordering, and unknown fields survive!
pub fn render_profile_to_source(
    profile: &FrpcProfile,
    server: Option<&ServerProfile>,
    creds: Option<&CredentialStoreState>,
    format: ConfigFormat,
    mode: RenderSecretMode,
    runtime_admin: Option<&RuntimeAdminInjection>,
    runtime_log_file: Option<&Path>,
) -> AppResult<String> {
    if mode == RenderSecretMode::RuntimePlaintext
        && profile.has_unrepresentable_source
        && profile.raw_source_override.is_some()
        && format == ConfigFormat::Toml
    {
        // Still allow raw override if user edited expressions directly, optionally appending managed webServer if absent.
        if let Some(raw) = profile.raw_source_override.as_ref() {
            return Ok(raw.clone());
        }
    }

    if format == ConfigFormat::Ini {
        return Ok(render_legacy_ini(profile, server, creds, mode));
    }

    let EffectiveServerConfig {
        server_addr,
        server_port,
        auth_method,
        token_cred_id,
        user,
        transport,
        oidc,
        dns_server,
        nat_hole_stun_server: stun_server,
    } = resolve_effective_server(profile, server);

    let mut doc = if format == ConfigFormat::Toml {
        if let Some(ref base) = profile.raw_source_override {
            base.parse::<DocumentMut>()
                .unwrap_or_else(|_| DocumentMut::new())
        } else {
            DocumentMut::new()
        }
    } else {
        DocumentMut::new()
    };

    let root = doc.as_table_mut();
    set_toml_value(root, "serverAddr", TomlValue::from(server_addr.as_str()));
    set_toml_value(root, "serverPort", TomlValue::from(i64::from(server_port)));
    if let Some(ref u) = user {
        if !u.trim().is_empty() {
            set_toml_value(root, "user", TomlValue::from(u.as_str()));
        }
    } else {
        root.remove("user");
    }

    set_toml_value(
        root,
        "loginFailExit",
        TomlValue::from(profile.reconnect_policy.login_fail_exit),
    );

    if let Some(ref dns) = dns_server {
        if !dns.trim().is_empty() {
            root.insert("dnsServer", Item::Value(TomlValue::from(dns.as_str())));
        }
    }
    if let Some(ref stun) = stun_server {
        if !stun.trim().is_empty() {
            root.insert(
                "natHoleStunServer",
                Item::Value(TomlValue::from(stun.as_str())),
            );
        }
    }

    // Auth
    match auth_method {
        AuthMethod::Token => {
            set_nested_table_kv(
                root,
                "auth",
                "method",
                Item::Value(TomlValue::from("token")),
            );
            if let Some(tok) =
                resolve_secret_value(token_cred_id.as_deref(), creds, mode, "<AUTH_TOKEN>")
            {
                set_nested_table_kv(root, "auth", "token", Item::Value(TomlValue::from(tok)));
            }
        }
        AuthMethod::Oidc => {
            set_nested_table_kv(root, "auth", "method", Item::Value(TomlValue::from("oidc")));
            if let Some(ref o) = oidc {
                set_nested_table_kv(
                    root,
                    "auth",
                    "oidc",
                    Item::Table({
                        let mut ot = Table::new();
                        ot.insert(
                            "clientID",
                            Item::Value(TomlValue::from(o.client_id.as_str())),
                        );
                        if let Some(sec) = resolve_secret_value(
                            o.client_secret_cred_id.as_deref(),
                            creds,
                            mode,
                            "<OIDC_CLIENT_SECRET>",
                        ) {
                            ot.insert("clientSecret", Item::Value(TomlValue::from(sec)));
                        }
                        if let Some(ref aud) = o.audience {
                            if !aud.is_empty() {
                                ot.insert("audience", Item::Value(TomlValue::from(aud.as_str())));
                            }
                        }
                        if let Some(ref sc) = o.scope {
                            if !sc.is_empty() {
                                ot.insert("scope", Item::Value(TomlValue::from(sc.as_str())));
                            }
                        }
                        ot.insert(
                            "tokenEndpointURL",
                            Item::Value(TomlValue::from(o.token_endpoint_url.as_str())),
                        );
                        ot
                    }),
                );
            }
        }
        AuthMethod::None => {
            root.remove("auth");
        }
    }

    // Transport & TLS
    set_nested_table_kv(
        root,
        "transport",
        "protocol",
        Item::Value(TomlValue::from(transport_protocol_str(transport.protocol))),
    );
    set_nested_table_kv(
        root,
        "transport",
        "tcpMux",
        Item::Value(TomlValue::from(transport.tcp_mux)),
    );
    if let Some(hb) = transport.heartbeat_interval {
        set_nested_table_kv(
            root,
            "transport",
            "heartbeatInterval",
            Item::Value(TomlValue::from(i64::from(hb))),
        );
    }
    if let Some(ht) = transport.heartbeat_timeout {
        set_nested_table_kv(
            root,
            "transport",
            "heartbeatTimeout",
            Item::Value(TomlValue::from(i64::from(ht))),
        );
    }
    if let Some(dt) = transport.dial_server_timeout {
        set_nested_table_kv(
            root,
            "transport",
            "dialServerTimeout",
            Item::Value(TomlValue::from(i64::from(dt))),
        );
    }
    if let Some(pool) = transport.pool_count {
        set_nested_table_kv(
            root,
            "transport",
            "poolCount",
            Item::Value(TomlValue::from(i64::from(pool))),
        );
    }
    if let Some(ref px) = transport.proxy_url {
        if !px.trim().is_empty() {
            set_nested_table_kv(
                root,
                "transport",
                "proxyURL",
                Item::Value(TomlValue::from(px.as_str())),
            );
        }
    }

    let mut tls_tbl = Table::new();
    tls_tbl.insert("enable", Item::Value(TomlValue::from(transport.tls.enable)));
    if let Some(ref ca) = transport.tls.trusted_ca_file {
        if !ca.trim().is_empty() {
            tls_tbl.insert("trustedCaFile", Item::Value(TomlValue::from(ca.as_str())));
        }
    }
    if let Some(ref crt) = transport.tls.cert_file {
        if !crt.trim().is_empty() {
            tls_tbl.insert("certFile", Item::Value(TomlValue::from(crt.as_str())));
        }
    }
    if let Some(ref key) = transport.tls.key_file {
        if !key.trim().is_empty() {
            tls_tbl.insert("keyFile", Item::Value(TomlValue::from(key.as_str())));
        }
    }
    if let Some(ref sni) = transport.tls.server_name {
        if !sni.trim().is_empty() {
            tls_tbl.insert("serverName", Item::Value(TomlValue::from(sni.as_str())));
        }
    }
    set_nested_table_kv(root, "transport", "tls", Item::Table(tls_tbl));

    // Log policy
    set_nested_table_kv(
        root,
        "log",
        "level",
        Item::Value(TomlValue::from(profile.log_policy.level.as_str())),
    );
    set_nested_table_kv(
        root,
        "log",
        "maxDays",
        Item::Value(TomlValue::from(i64::from(profile.log_policy.max_days))),
    );
    set_nested_table_kv(
        root,
        "log",
        "disablePrintColor",
        Item::Value(TomlValue::from(profile.log_policy.disable_print_color)),
    );
    if let Some(log_path) = runtime_log_file {
        set_nested_table_kv(
            root,
            "log",
            "to",
            Item::Value(TomlValue::from(log_path.to_string_lossy().as_ref())),
        );
    }

    // Isolated loopback Admin webServer injection (for managed runtime / reload / status API)
    if let Some(admin) = runtime_admin {
        let mut ws = Table::new();
        ws.insert("addr", Item::Value(TomlValue::from(admin.addr.as_str())));
        ws.insert("port", Item::Value(TomlValue::from(i64::from(admin.port))));
        ws.insert("user", Item::Value(TomlValue::from(admin.user.as_str())));
        ws.insert(
            "password",
            Item::Value(TomlValue::from(admin.password.as_str())),
        );
        root.insert("webServer", Item::Table(ws));
    }

    if !profile.includes.is_empty() {
        let mut arr = toml_edit::Array::new();
        for inc in &profile.includes {
            arr.push(inc.as_str());
        }
        root.insert("includes", Item::Value(TomlValue::Array(arr)));
    } else {
        root.remove("includes");
    }

    if !profile.feature_gates.is_empty() {
        let mut fg = Table::new();
        for (k, v) in &profile.feature_gates {
            fg.insert(k, Item::Value(TomlValue::from(*v)));
        }
        root.insert("featureGates", Item::Table(fg));
    } else {
        root.remove("featureGates");
    }

    for (k, v) in &profile.unknown_fields {
        root.insert(k, json_val_to_toml_item(v));
    }

    // Proxies (only enabled proxies are rendered for RuntimePlaintext; preview renders enabled too
    // or all if previewing? Actually, disabled proxies in FRP are omitted on run so disabling truly stops them!)
    let mut proxy_tables = ArrayOfTables::new();
    for proxy in &profile.proxies {
        if mode == RenderSecretMode::RuntimePlaintext && !proxy.enabled {
            continue;
        }
        let mut pt = Table::new();
        pt.insert("name", Item::Value(TomlValue::from(proxy.name.as_str())));
        pt.insert(
            "type",
            Item::Value(TomlValue::from(proxy_type_str(proxy.proxy_type))),
        );
        let has_plugin = proxy
            .plugin
            .as_ref()
            .and_then(|p| plugin_type_str(p.plugin_type))
            .is_some();

        if !has_plugin {
            pt.insert(
                "localIP",
                Item::Value(TomlValue::from(proxy.local_ip.as_str())),
            );
            if let Some(lp) = proxy.local_port {
                pt.insert("localPort", Item::Value(TomlValue::from(i64::from(lp))));
            }
        }

        if matches!(proxy.proxy_type, ProxyType::Tcp | ProxyType::Udp) {
            if let Some(rp) = proxy.remote_port {
                pt.insert("remotePort", Item::Value(TomlValue::from(i64::from(rp))));
            }
        }

        if matches!(
            proxy.proxy_type,
            ProxyType::Http | ProxyType::Https | ProxyType::Tcpmux
        ) {
            if !proxy.custom_domains.is_empty() {
                let mut arr = toml_edit::Array::new();
                for d in &proxy.custom_domains {
                    arr.push(d.as_str());
                }
                pt.insert("customDomains", Item::Value(TomlValue::Array(arr)));
            }
            if let Some(ref sd) = proxy.subdomain {
                if !sd.trim().is_empty() {
                    pt.insert("subdomain", Item::Value(TomlValue::from(sd.as_str())));
                }
            }
        }

        if proxy.proxy_type == ProxyType::Http {
            if !proxy.locations.is_empty() {
                let mut arr = toml_edit::Array::new();
                for loc in &proxy.locations {
                    arr.push(loc.as_str());
                }
                pt.insert("locations", Item::Value(TomlValue::Array(arr)));
            }
            if let Some(ref hu) = proxy.http_user {
                if !hu.trim().is_empty() {
                    pt.insert("httpUser", Item::Value(TomlValue::from(hu.as_str())));
                }
            }
            if let Some(hp) = resolve_secret_value(
                proxy.http_password_cred_id.as_deref(),
                creds,
                mode,
                "<HTTP_PASSWORD>",
            ) {
                pt.insert("httpPassword", Item::Value(TomlValue::from(hp)));
            }
            if let Some(ref hdr) = proxy.host_header_rewrite {
                if !hdr.trim().is_empty() {
                    pt.insert(
                        "hostHeaderRewrite",
                        Item::Value(TomlValue::from(hdr.as_str())),
                    );
                }
            }
            if let Some(ref ruser) = proxy.route_by_http_user {
                if !ruser.trim().is_empty() {
                    pt.insert(
                        "routeByHTTPUser",
                        Item::Value(TomlValue::from(ruser.as_str())),
                    );
                }
            }
        }

        if proxy.proxy_type == ProxyType::Tcpmux {
            let mux = proxy
                .multiplexer
                .as_deref()
                .filter(|s| !s.is_empty())
                .unwrap_or("httpconnect");
            pt.insert("multiplexer", Item::Value(TomlValue::from(mux)));
        }

        if matches!(
            proxy.proxy_type,
            ProxyType::Stcp | ProxyType::Sudp | ProxyType::Xtcp
        ) {
            if let Some(sk) = resolve_secret_value(
                proxy.secret_key_cred_id.as_deref(),
                creds,
                mode,
                "<SECRET_KEY>",
            ) {
                pt.insert("secretKey", Item::Value(TomlValue::from(sk)));
            }
            if !proxy.allow_users.is_empty() {
                let mut arr = toml_edit::Array::new();
                for au in &proxy.allow_users {
                    arr.push(au.as_str());
                }
                pt.insert("allowUsers", Item::Value(TomlValue::Array(arr)));
            }
        }

        if proxy.use_encryption {
            set_nested_table_kv(
                &mut pt,
                "transport",
                "useEncryption",
                Item::Value(TomlValue::from(true)),
            );
        }
        if proxy.use_compression {
            set_nested_table_kv(
                &mut pt,
                "transport",
                "useCompression",
                Item::Value(TomlValue::from(true)),
            );
        }
        if let Some(ref bw) = proxy.bandwidth_limit {
            if !bw.trim().is_empty() {
                set_nested_table_kv(
                    &mut pt,
                    "transport",
                    "bandwidthLimit",
                    Item::Value(TomlValue::from(bw.as_str())),
                );
            }
        }
        if let Some(ref bwm) = proxy.bandwidth_limit_mode {
            if !bwm.trim().is_empty() {
                set_nested_table_kv(
                    &mut pt,
                    "transport",
                    "bandwidthLimitMode",
                    Item::Value(TomlValue::from(bwm.as_str())),
                );
            }
        }
        if let Some(ref pp) = proxy.proxy_protocol_version {
            if !pp.trim().is_empty() {
                set_nested_table_kv(
                    &mut pt,
                    "transport",
                    "proxyProtocolVersion",
                    Item::Value(TomlValue::from(pp.as_str())),
                );
            }
        }
        if let Some(ref grp) = proxy.group {
            if !grp.trim().is_empty() {
                let mut lb = Table::new();
                lb.insert("group", Item::Value(TomlValue::from(grp.as_str())));
                if let Some(gk) = resolve_secret_value(
                    proxy.group_key_cred_id.as_deref(),
                    creds,
                    mode,
                    "<GROUP_KEY>",
                ) {
                    lb.insert("groupKey", Item::Value(TomlValue::from(gk)));
                }
                pt.insert("loadBalancer", Item::Table(lb));
            }
        }
        if let Some(ref hc) = proxy.health_check {
            if let Some(ref check_type) = hc.check_type {
                if !check_type.is_empty() {
                    let mut hct = Table::new();
                    hct.insert("type", Item::Value(TomlValue::from(check_type.as_str())));
                    if let Some(t) = hc.timeout_seconds {
                        hct.insert("timeoutSeconds", Item::Value(TomlValue::from(i64::from(t))));
                    }
                    if let Some(mf) = hc.max_failed {
                        hct.insert("maxFailed", Item::Value(TomlValue::from(i64::from(mf))));
                    }
                    if let Some(iv) = hc.interval_seconds {
                        hct.insert(
                            "intervalSeconds",
                            Item::Value(TomlValue::from(i64::from(iv))),
                        );
                    }
                    if let Some(ref path) = hc.path {
                        if !path.is_empty() {
                            hct.insert("path", Item::Value(TomlValue::from(path.as_str())));
                        }
                    }
                    pt.insert("healthCheck", Item::Table(hct));
                }
            }
        }

        if let Some(ref plg) = proxy.plugin {
            if let Some(ptype) = plugin_type_str(plg.plugin_type) {
                let mut plt = Table::new();
                plt.insert("type", Item::Value(TomlValue::from(ptype)));
                if let Some(ref u) = plg.http_user {
                    if !u.is_empty() {
                        plt.insert("httpUser", Item::Value(TomlValue::from(u.as_str())));
                    }
                }
                if let Some(pw) = resolve_secret_value(
                    plg.http_password_cred_id.as_deref(),
                    creds,
                    mode,
                    "<PLUGIN_HTTP_PASSWORD>",
                ) {
                    plt.insert("httpPassword", Item::Value(TomlValue::from(pw)));
                }
                if let Some(ref u) = plg.socks_user {
                    if !u.is_empty() {
                        plt.insert("username", Item::Value(TomlValue::from(u.as_str())));
                    }
                }
                if let Some(pw) = resolve_secret_value(
                    plg.socks_password_cred_id.as_deref(),
                    creds,
                    mode,
                    "<SOCKS5_PASSWORD>",
                ) {
                    plt.insert("password", Item::Value(TomlValue::from(pw)));
                }
                if let Some(ref lp) = plg.local_path {
                    if !lp.is_empty() {
                        plt.insert("localPath", Item::Value(TomlValue::from(lp.as_str())));
                    }
                }
                if let Some(ref sp) = plg.strip_prefix {
                    if !sp.is_empty() {
                        plt.insert("stripPrefix", Item::Value(TomlValue::from(sp.as_str())));
                    }
                }
                if let Some(ref la) = plg.local_addr {
                    if !la.is_empty() {
                        plt.insert("localAddr", Item::Value(TomlValue::from(la.as_str())));
                    }
                }
                if let Some(ref cp) = plg.crt_path {
                    if !cp.is_empty() {
                        plt.insert("crtPath", Item::Value(TomlValue::from(cp.as_str())));
                    }
                }
                if let Some(ref kp) = plg.key_path {
                    if !kp.is_empty() {
                        plt.insert("keyPath", Item::Value(TomlValue::from(kp.as_str())));
                    }
                }
                if let Some(ref hhr) = plg.host_header_rewrite {
                    if !hhr.is_empty() {
                        plt.insert(
                            "hostHeaderRewrite",
                            Item::Value(TomlValue::from(hhr.as_str())),
                        );
                    }
                }
                if let Some(ref up) = plg.unix_path {
                    if !up.is_empty() {
                        plt.insert("unixPath", Item::Value(TomlValue::from(up.as_str())));
                    }
                }
                for (ek, ev) in &plg.extra {
                    plt.insert(ek, json_val_to_toml_item(ev));
                }
                pt.insert("plugin", Item::Table(plt));
            }
        }

        if !proxy.metadatas.is_empty() {
            let mut mt = Table::new();
            for (k, v) in &proxy.metadatas {
                mt.insert(k, Item::Value(TomlValue::from(v.as_str())));
            }
            pt.insert("metadatas", Item::Table(mt));
        }

        if !proxy.annotations.is_empty() {
            let mut at = Table::new();
            for (k, v) in &proxy.annotations {
                at.insert(k, Item::Value(TomlValue::from(v.as_str())));
            }
            pt.insert("annotations", Item::Table(at));
        }

        for (uk, uv) in &proxy.unknown_fields {
            pt.insert(uk, json_val_to_toml_item(uv));
        }

        proxy_tables.push(pt);
    }
    if proxy_tables.is_empty() {
        root.remove("proxies");
    } else {
        root.insert("proxies", Item::ArrayOfTables(proxy_tables));
    }

    // Visitors
    let mut visitor_tables = ArrayOfTables::new();
    for visitor in &profile.visitors {
        if mode == RenderSecretMode::RuntimePlaintext && !visitor.enabled {
            continue;
        }
        let mut vt = Table::new();
        vt.insert("name", Item::Value(TomlValue::from(visitor.name.as_str())));
        vt.insert(
            "type",
            Item::Value(TomlValue::from(visitor_type_str(visitor.visitor_type))),
        );
        vt.insert(
            "serverName",
            Item::Value(TomlValue::from(visitor.server_name.as_str())),
        );
        if let Some(ref su) = visitor.server_user {
            if !su.trim().is_empty() {
                vt.insert("serverUser", Item::Value(TomlValue::from(su.as_str())));
            }
        }
        if let Some(sk) = resolve_secret_value(
            visitor.secret_key_cred_id.as_deref(),
            creds,
            mode,
            "<VISITOR_SECRET_KEY>",
        ) {
            vt.insert("secretKey", Item::Value(TomlValue::from(sk)));
        }
        vt.insert(
            "bindAddr",
            Item::Value(TomlValue::from(visitor.bind_addr.as_str())),
        );
        vt.insert(
            "bindPort",
            Item::Value(TomlValue::from(i64::from(visitor.bind_port))),
        );
        if visitor.visitor_type == VisitorType::Xtcp {
            if let Some(ref fb) = visitor.fallback_to {
                if !fb.trim().is_empty() {
                    vt.insert("fallbackTo", Item::Value(TomlValue::from(fb.as_str())));
                }
            }
            if let Some(ft) = visitor.fallback_timeout_ms {
                vt.insert(
                    "fallbackTimeoutMs",
                    Item::Value(TomlValue::from(i64::from(ft))),
                );
            }
            if let Some(kto) = visitor.keep_tunnel_open {
                vt.insert("keepTunnelOpen", Item::Value(TomlValue::from(kto)));
            }
        }
        if visitor.use_encryption {
            set_nested_table_kv(
                &mut vt,
                "transport",
                "useEncryption",
                Item::Value(TomlValue::from(true)),
            );
        }
        if visitor.use_compression {
            set_nested_table_kv(
                &mut vt,
                "transport",
                "useCompression",
                Item::Value(TomlValue::from(true)),
            );
        }
        for (uk, uv) in &visitor.unknown_fields {
            vt.insert(uk, json_val_to_toml_item(uv));
        }
        visitor_tables.push(vt);
    }
    if visitor_tables.is_empty() {
        root.remove("visitors");
    } else {
        root.insert("visitors", Item::ArrayOfTables(visitor_tables));
    }

    match format {
        ConfigFormat::Toml => Ok(doc.to_string()),
        ConfigFormat::Json => {
            let jv = json_value_from_toml_item(&Item::Table(doc.as_table().clone()));
            serde_json::to_string_pretty(&jv).map_err(|e| AppError::internal().with_source(e))
        }
        ConfigFormat::Yaml => {
            let jv = json_value_from_toml_item(&Item::Table(doc.as_table().clone()));
            serde_yaml_ng::to_string(&jv).map_err(|e| AppError::internal().with_source(e))
        }
        ConfigFormat::Ini => Ok(render_legacy_ini(profile, server, creds, mode)),
    }
}

fn render_legacy_ini(
    profile: &FrpcProfile,
    server: Option<&ServerProfile>,
    creds: Option<&CredentialStoreState>,
    mode: RenderSecretMode,
) -> String {
    let EffectiveServerConfig {
        server_addr,
        server_port,
        auth_method,
        token_cred_id,
        user,
        transport,
        ..
    } = resolve_effective_server(profile, server);
    let mut out = String::new();
    out.push_str("[common]\n");
    out.push_str(&format!("server_addr = {server_addr}\n"));
    out.push_str(&format!("server_port = {server_port}\n"));
    if let Some(u) = user {
        if !u.is_empty() {
            out.push_str(&format!("user = {u}\n"));
        }
    }
    if auth_method == AuthMethod::Token {
        if let Some(tok) =
            resolve_secret_value(token_cred_id.as_deref(), creds, mode, "<AUTH_TOKEN>")
        {
            out.push_str(&format!("token = {tok}\n"));
        }
    }
    out.push_str(&format!(
        "protocol = {}\n",
        transport_protocol_str(transport.protocol)
    ));
    out.push_str(&format!("tls_enable = {}\n", transport.tls.enable));
    out.push_str(&format!(
        "login_fail_exit = {}\n\n",
        profile.reconnect_policy.login_fail_exit
    ));

    for proxy in &profile.proxies {
        if mode == RenderSecretMode::RuntimePlaintext && !proxy.enabled {
            continue;
        }
        out.push_str(&format!("[{}]\n", proxy.name));
        out.push_str(&format!("type = {}\n", proxy_type_str(proxy.proxy_type)));
        out.push_str(&format!("local_ip = {}\n", proxy.local_ip));
        if let Some(lp) = proxy.local_port {
            out.push_str(&format!("local_port = {lp}\n"));
        }
        if let Some(rp) = proxy.remote_port {
            out.push_str(&format!("remote_port = {rp}\n"));
        }
        if !proxy.custom_domains.is_empty() {
            out.push_str(&format!(
                "custom_domains = {}\n",
                proxy.custom_domains.join(",")
            ));
        }
        if let Some(ref sd) = proxy.subdomain {
            if !sd.is_empty() {
                out.push_str(&format!("subdomain = {sd}\n"));
            }
        }
        if let Some(sk) = resolve_secret_value(
            proxy.secret_key_cred_id.as_deref(),
            creds,
            mode,
            "<SECRET_KEY>",
        ) {
            out.push_str(&format!("sk = {sk}\n"));
        }
        out.push('\n');
    }

    out
}

pub fn detect_config_format(filename_or_hint: Option<&str>, content: &str) -> ConfigFormat {
    if let Some(name) = filename_or_hint {
        let lower = name.to_ascii_lowercase();
        if lower.ends_with(".yaml") || lower.ends_with(".yml") {
            return ConfigFormat::Yaml;
        }
        if lower.ends_with(".json") {
            return ConfigFormat::Json;
        }
        if lower.ends_with(".ini") {
            return ConfigFormat::Ini;
        }
        if lower.ends_with(".toml") {
            return ConfigFormat::Toml;
        }
    }
    let trimmed = content.trim_start();
    if trimmed.starts_with('{') {
        ConfigFormat::Json
    } else if trimmed.lines().any(|l| l.trim() == "[common]") {
        ConfigFormat::Ini
    } else if trimmed.contains("[[proxies]]")
        || trimmed.contains("serverAddr")
        || trimmed.contains("server_addr")
    {
        if trimmed.contains("serverAddr:") && !trimmed.contains("serverAddr =") {
            ConfigFormat::Yaml
        } else {
            ConfigFormat::Toml
        }
    } else if trimmed.contains(": ") && !trimmed.contains(" = ") {
        ConfigFormat::Yaml
    } else {
        ConfigFormat::Toml
    }
}

/// Parses TOML/YAML/JSON/INI configuration source into a structured `FrpcProfile` + optional
/// `ServerProfile` candidate without silently discarding unknown fields.
pub fn parse_import_preview(
    source: &str,
    format_hint: Option<ConfigFormat>,
    filename: Option<&str>,
    existing_profile_names: &HashSet<String>,
) -> AppResult<(ImportPreviewDto, BTreeMap<String, String>)> {
    let format = format_hint.unwrap_or_else(|| detect_config_format(filename, source));
    let mut extracted_secrets = BTreeMap::new();
    let mut warnings = Vec::new();
    let mut migrated_notes = Vec::new();
    let mut unmigrated_ini_keys = Vec::new();

    let (json_root, detected_legacy_ini) = match format {
        ConfigFormat::Toml => {
            let doc: DocumentMut = source.parse().map_err(|e: toml_edit::TomlError| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("frp:errors.syntaxInvalid")
                    .with_params(serde_json::json!({ "detail": e.to_string() }))
            })?;
            (
                json_value_from_toml_item(&Item::Table(doc.as_table().clone())),
                false,
            )
        }
        ConfigFormat::Json => {
            let val: JsonValue = serde_json::from_str(source).map_err(|e| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("frp:errors.syntaxInvalid")
                    .with_params(serde_json::json!({ "detail": e.to_string() }))
            })?;
            (val, false)
        }
        ConfigFormat::Yaml => {
            let val: JsonValue = serde_yaml_ng::from_str(source).map_err(|e| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("frp:errors.syntaxInvalid")
                    .with_params(serde_json::json!({ "detail": e.to_string() }))
            })?;
            (val, false)
        }
        ConfigFormat::Ini => {
            let (val, notes, unmigrated) = parse_legacy_ini_to_v1_json(source);
            migrated_notes = notes;
            unmigrated_ini_keys = unmigrated;
            (val, true)
        }
    };

    let obj = json_root.as_object().ok_or_else(|| {
        AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.syntaxInvalid")
    })?;

    let has_go_template = source.contains("{{") && source.contains("}}");
    if has_go_template {
        warnings.push("frp:import.warnings.envTemplateExpression".to_string());
    }

    let now = now_ms();
    let base_name = filename
        .and_then(|f| Path::new(f).file_stem())
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("Imported Profile")
        .to_string();
    let name_conflict = existing_profile_names.contains(&base_name);

    let server_addr = obj
        .get("serverAddr")
        .and_then(JsonValue::as_str)
        .unwrap_or("127.0.0.1")
        .to_string();
    let server_port = obj
        .get("serverPort")
        .and_then(JsonValue::as_u64)
        .and_then(|p| u16::try_from(p).ok())
        .unwrap_or(7000);
    let user = obj
        .get("user")
        .and_then(JsonValue::as_str)
        .map(String::from);

    let mut auth_method = AuthMethod::None;
    let mut token_cred_id = None;
    let mut oidc_cfg = None;
    let mut extracted_secret_fields = Vec::new();

    if let Some(auth_obj) = obj.get("auth").and_then(JsonValue::as_object) {
        let method_str = auth_obj
            .get("method")
            .and_then(JsonValue::as_str)
            .unwrap_or("token");
        if method_str == "oidc" {
            auth_method = AuthMethod::Oidc;
            if let Some(o) = auth_obj.get("oidc").and_then(JsonValue::as_object) {
                let mut secret_ref = None;
                if let Some(sec) = o.get("clientSecret").and_then(JsonValue::as_str) {
                    secret_ref = resolve_imported_secret(
                        sec,
                        format!("imp_oidc_{now}"),
                        "auth.oidc.clientSecret".to_string(),
                        &mut extracted_secrets,
                        &mut extracted_secret_fields,
                    );
                }
                oidc_cfg = Some(OidcConfig {
                    client_id: o
                        .get("clientID")
                        .and_then(JsonValue::as_str)
                        .unwrap_or_default()
                        .to_string(),
                    client_secret_cred_id: secret_ref,
                    audience: o
                        .get("audience")
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    scope: o.get("scope").and_then(JsonValue::as_str).map(String::from),
                    token_endpoint_url: o
                        .get("tokenEndpointURL")
                        .and_then(JsonValue::as_str)
                        .unwrap_or_default()
                        .to_string(),
                    additional_endpoint_params: BTreeMap::new(),
                });
            }
        } else {
            auth_method = AuthMethod::Token;
            if let Some(tok) = auth_obj.get("token").and_then(JsonValue::as_str) {
                token_cred_id = resolve_imported_secret(
                    tok,
                    format!("imp_tok_{now}"),
                    "auth.token".to_string(),
                    &mut extracted_secrets,
                    &mut extracted_secret_fields,
                );
            }
        }
    }

    let mut transport = TransportConfig::default();
    if let Some(tr) = obj.get("transport").and_then(JsonValue::as_object) {
        if let Some(proto) = tr.get("protocol").and_then(JsonValue::as_str) {
            transport.protocol = match proto {
                "kcp" => TransportProtocol::Kcp,
                "quic" => TransportProtocol::Quic,
                "websocket" => TransportProtocol::Websocket,
                "wss" => TransportProtocol::Wss,
                _ => TransportProtocol::Tcp,
            };
        }
        if let Some(mux) = tr.get("tcpMux").and_then(JsonValue::as_bool) {
            transport.tcp_mux = mux;
        }
        if let Some(hb) = tr.get("heartbeatInterval").and_then(JsonValue::as_u64) {
            transport.heartbeat_interval = u32::try_from(hb).ok();
        }
        if let Some(ht) = tr.get("heartbeatTimeout").and_then(JsonValue::as_u64) {
            transport.heartbeat_timeout = u32::try_from(ht).ok();
        }
        if let Some(dt) = tr.get("dialServerTimeout").and_then(JsonValue::as_u64) {
            transport.dial_server_timeout = u32::try_from(dt).ok();
        }
        if let Some(pool) = tr.get("poolCount").and_then(JsonValue::as_u64) {
            transport.pool_count = u32::try_from(pool).ok();
        }
        if let Some(px) = tr.get("proxyURL").and_then(JsonValue::as_str) {
            transport.proxy_url = Some(px.to_string());
        }
        if let Some(tls) = tr.get("tls").and_then(JsonValue::as_object) {
            transport.tls.enable = tls
                .get("enable")
                .and_then(JsonValue::as_bool)
                .unwrap_or(true);
            transport.tls.trusted_ca_file = tls
                .get("trustedCaFile")
                .and_then(JsonValue::as_str)
                .map(String::from);
            transport.tls.cert_file = tls
                .get("certFile")
                .and_then(JsonValue::as_str)
                .map(String::from);
            transport.tls.key_file = tls
                .get("keyFile")
                .and_then(JsonValue::as_str)
                .map(String::from);
            transport.tls.server_name = tls
                .get("serverName")
                .and_then(JsonValue::as_str)
                .map(String::from);
        }
    }

    if transport.tls.enable
        && transport
            .tls
            .trusted_ca_file
            .as_deref()
            .unwrap_or("")
            .is_empty()
    {
        warnings.push("frp:import.warnings.tlsWithoutCaVerification".to_string());
    }

    let includes: Vec<String> = obj
        .get("includes")
        .and_then(JsonValue::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(JsonValue::as_str)
                .map(String::from)
                .collect()
        })
        .unwrap_or_default();
    if !includes.is_empty() {
        warnings.push("frp:import.warnings.includesFound".to_string());
    }

    // Parse proxies
    let mut proxies = Vec::new();
    if let Some(parr) = obj.get("proxies").and_then(JsonValue::as_array) {
        for (i, item) in parr.iter().enumerate() {
            if let Some(pm) = item.as_object() {
                let pname = pm
                    .get("name")
                    .and_then(JsonValue::as_str)
                    .unwrap_or("proxy")
                    .to_string();
                let ptype = match pm.get("type").and_then(JsonValue::as_str).unwrap_or("tcp") {
                    "udp" => ProxyType::Udp,
                    "http" => ProxyType::Http,
                    "https" => ProxyType::Https,
                    "tcpmux" => ProxyType::Tcpmux,
                    "stcp" => ProxyType::Stcp,
                    "sudp" => ProxyType::Sudp,
                    "xtcp" => ProxyType::Xtcp,
                    _ => ProxyType::Tcp,
                };
                let mut secret_key_cred_id = None;
                if let Some(sk) = pm.get("secretKey").and_then(JsonValue::as_str) {
                    secret_key_cred_id = resolve_imported_secret(
                        sk,
                        format!("imp_px_sk_{now}_{i}"),
                        format!("proxies[{pname}].secretKey"),
                        &mut extracted_secrets,
                        &mut extracted_secret_fields,
                    );
                }
                let mut http_password_cred_id = None;
                if let Some(hp) = pm.get("httpPassword").and_then(JsonValue::as_str) {
                    http_password_cred_id = resolve_imported_secret(
                        hp,
                        format!("imp_px_hp_{now}_{i}"),
                        format!("proxies[{pname}].httpPassword"),
                        &mut extracted_secrets,
                        &mut extracted_secret_fields,
                    );
                }

                let mut plugin = None;
                if let Some(plm) = pm.get("plugin").and_then(JsonValue::as_object) {
                    let pl_type = match plm.get("type").and_then(JsonValue::as_str).unwrap_or("") {
                        "http_proxy" => ProxyPluginType::HttpProxy,
                        "socks5" => ProxyPluginType::Socks5,
                        "static_file" => ProxyPluginType::StaticFile,
                        "https2http" => ProxyPluginType::Https2http,
                        "https2https" => ProxyPluginType::Https2https,
                        "http2https" => ProxyPluginType::Http2https,
                        "http2http" => ProxyPluginType::Http2http,
                        "tls2raw" => ProxyPluginType::Tls2raw,
                        "unix_domain_socket" => ProxyPluginType::UnixDomainSocket,
                        _ => ProxyPluginType::None,
                    };
                    if pl_type == ProxyPluginType::StaticFile {
                        warnings.push("frp:import.warnings.staticFilePluginFound".to_string());
                    }
                    let mut p_http_pw = None;
                    if let Some(pw) = plm.get("httpPassword").and_then(JsonValue::as_str) {
                        p_http_pw = resolve_imported_secret(
                            pw,
                            format!("imp_plg_hp_{now}_{i}"),
                            format!("proxies[{pname}].plugin.httpPassword"),
                            &mut extracted_secrets,
                            &mut extracted_secret_fields,
                        );
                    }
                    let mut p_socks_pw = None;
                    if let Some(pw) = plm.get("password").and_then(JsonValue::as_str) {
                        p_socks_pw = resolve_imported_secret(
                            pw,
                            format!("imp_plg_sp_{now}_{i}"),
                            format!("proxies[{pname}].plugin.password"),
                            &mut extracted_secrets,
                            &mut extracted_secret_fields,
                        );
                    }
                    plugin = Some(ProxyPluginConfig {
                        plugin_type: pl_type,
                        http_user: plm
                            .get("httpUser")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        http_password_cred_id: p_http_pw,
                        socks_user: plm
                            .get("username")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        socks_password_cred_id: p_socks_pw,
                        local_path: plm
                            .get("localPath")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        strip_prefix: plm
                            .get("stripPrefix")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        local_addr: plm
                            .get("localAddr")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        crt_path: plm
                            .get("crtPath")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        key_path: plm
                            .get("keyPath")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        host_header_rewrite: plm
                            .get("hostHeaderRewrite")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        unix_path: plm
                            .get("unixPath")
                            .and_then(JsonValue::as_str)
                            .map(String::from),
                        extra: BTreeMap::new(),
                    });
                }

                let known_proxy_keys: HashSet<&str> = [
                    "name",
                    "type",
                    "localIP",
                    "localPort",
                    "remotePort",
                    "customDomains",
                    "subdomain",
                    "locations",
                    "httpUser",
                    "httpPassword",
                    "hostHeaderRewrite",
                    "routeByHTTPUser",
                    "multiplexer",
                    "secretKey",
                    "allowUsers",
                    "transport",
                    "loadBalancer",
                    "healthCheck",
                    "plugin",
                    "metadatas",
                    "annotations",
                ]
                .into_iter()
                .collect();
                let mut unknown_fields = BTreeMap::new();
                for (k, v) in pm {
                    if !known_proxy_keys.contains(k.as_str()) {
                        unknown_fields.insert(k.clone(), v.clone());
                    }
                }

                let p_tr = pm.get("transport").and_then(JsonValue::as_object);
                proxies.push(ProxyConfig {
                    id: format!("px_{now}_{i}"),
                    name: pname,
                    enabled: true,
                    proxy_type: ptype,
                    local_ip: pm
                        .get("localIP")
                        .and_then(JsonValue::as_str)
                        .unwrap_or("127.0.0.1")
                        .to_string(),
                    local_port: pm
                        .get("localPort")
                        .and_then(JsonValue::as_u64)
                        .and_then(|p| u16::try_from(p).ok()),
                    remote_port: pm
                        .get("remotePort")
                        .and_then(JsonValue::as_u64)
                        .and_then(|p| u16::try_from(p).ok()),
                    custom_domains: pm
                        .get("customDomains")
                        .and_then(JsonValue::as_array)
                        .map(|a| {
                            a.iter()
                                .filter_map(JsonValue::as_str)
                                .map(String::from)
                                .collect()
                        })
                        .unwrap_or_default(),
                    subdomain: pm
                        .get("subdomain")
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    locations: pm
                        .get("locations")
                        .and_then(JsonValue::as_array)
                        .map(|a| {
                            a.iter()
                                .filter_map(JsonValue::as_str)
                                .map(String::from)
                                .collect()
                        })
                        .unwrap_or_default(),
                    http_user: pm
                        .get("httpUser")
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    http_password_cred_id,
                    host_header_rewrite: pm
                        .get("hostHeaderRewrite")
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    request_headers: BTreeMap::new(),
                    response_headers: BTreeMap::new(),
                    route_by_http_user: pm
                        .get("routeByHTTPUser")
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    multiplexer: pm
                        .get("multiplexer")
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    secret_key_cred_id,
                    allow_users: pm
                        .get("allowUsers")
                        .and_then(JsonValue::as_array)
                        .map(|a| {
                            a.iter()
                                .filter_map(JsonValue::as_str)
                                .map(String::from)
                                .collect()
                        })
                        .unwrap_or_default(),
                    use_encryption: p_tr
                        .and_then(|t| t.get("useEncryption"))
                        .and_then(JsonValue::as_bool)
                        .unwrap_or(false),
                    use_compression: p_tr
                        .and_then(|t| t.get("useCompression"))
                        .and_then(JsonValue::as_bool)
                        .unwrap_or(false),
                    bandwidth_limit: p_tr
                        .and_then(|t| t.get("bandwidthLimit"))
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    bandwidth_limit_mode: p_tr
                        .and_then(|t| t.get("bandwidthLimitMode"))
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    group: pm
                        .get("loadBalancer")
                        .and_then(|lb| lb.get("group"))
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    group_key_cred_id: None,
                    proxy_protocol_version: p_tr
                        .and_then(|t| t.get("proxyProtocolVersion"))
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    health_check: None,
                    plugin,
                    metadatas: BTreeMap::new(),
                    annotations: BTreeMap::new(),
                    unknown_fields,
                });
            }
        }
    }

    // Parse visitors
    let mut visitors = Vec::new();
    if let Some(varr) = obj.get("visitors").and_then(JsonValue::as_array) {
        for (i, item) in varr.iter().enumerate() {
            if let Some(vm) = item.as_object() {
                let vname = vm
                    .get("name")
                    .and_then(JsonValue::as_str)
                    .unwrap_or("visitor")
                    .to_string();
                let vtype = match vm.get("type").and_then(JsonValue::as_str).unwrap_or("stcp") {
                    "sudp" => VisitorType::Sudp,
                    "xtcp" => VisitorType::Xtcp,
                    _ => VisitorType::Stcp,
                };
                let mut secret_key_cred_id = None;
                if let Some(sk) = vm.get("secretKey").and_then(JsonValue::as_str) {
                    secret_key_cred_id = resolve_imported_secret(
                        sk,
                        format!("imp_vis_sk_{now}_{i}"),
                        format!("visitors[{vname}].secretKey"),
                        &mut extracted_secrets,
                        &mut extracted_secret_fields,
                    );
                }
                let v_tr = vm.get("transport").and_then(JsonValue::as_object);
                visitors.push(VisitorConfig {
                    id: format!("vis_{now}_{i}"),
                    name: vname,
                    enabled: true,
                    visitor_type: vtype,
                    server_name: vm
                        .get("serverName")
                        .and_then(JsonValue::as_str)
                        .unwrap_or_default()
                        .to_string(),
                    server_user: vm
                        .get("serverUser")
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    secret_key_cred_id,
                    bind_addr: vm
                        .get("bindAddr")
                        .and_then(JsonValue::as_str)
                        .unwrap_or("127.0.0.1")
                        .to_string(),
                    bind_port: vm
                        .get("bindPort")
                        .and_then(JsonValue::as_u64)
                        .and_then(|p| u16::try_from(p).ok())
                        .unwrap_or(6000),
                    fallback_to: vm
                        .get("fallbackTo")
                        .and_then(JsonValue::as_str)
                        .map(String::from),
                    fallback_timeout_ms: vm
                        .get("fallbackTimeoutMs")
                        .and_then(JsonValue::as_u64)
                        .and_then(|v| u32::try_from(v).ok()),
                    keep_tunnel_open: vm.get("keepTunnelOpen").and_then(JsonValue::as_bool),
                    max_retries_an_hour: None,
                    min_retry_interval: None,
                    use_encryption: v_tr
                        .and_then(|t| t.get("useEncryption"))
                        .and_then(JsonValue::as_bool)
                        .unwrap_or(false),
                    use_compression: v_tr
                        .and_then(|t| t.get("useCompression"))
                        .and_then(JsonValue::as_bool)
                        .unwrap_or(false),
                    unknown_fields: BTreeMap::new(),
                });
            }
        }
    }

    let known_root_keys: HashSet<&str> = [
        "serverAddr",
        "serverPort",
        "user",
        "loginFailExit",
        "dnsServer",
        "natHoleStunServer",
        "auth",
        "transport",
        "log",
        "webServer",
        "includes",
        "featureGates",
        "proxies",
        "visitors",
    ]
    .into_iter()
    .collect();
    let mut unknown_root = BTreeMap::new();
    for (k, v) in obj {
        if !known_root_keys.contains(k.as_str()) {
            unknown_root.insert(k.clone(), v.clone());
        }
    }

    let server_id = format!("srv_imp_{now}");
    let server_candidate = ServerProfile {
        id: server_id.clone(),
        name: format!("{base_name} Server"),
        description: "Imported server configuration".to_string(),
        server_addr: server_addr.clone(),
        server_port,
        user,
        tags: vec!["imported".to_string()],
        auth_method,
        token_cred_id: token_cred_id.clone(),
        oidc: oidc_cfg,
        dns_server: obj
            .get("dnsServer")
            .and_then(JsonValue::as_str)
            .map(String::from),
        nat_hole_stun_server: obj
            .get("natHoleStunServer")
            .and_then(JsonValue::as_str)
            .map(String::from),
        transport: transport.clone(),
        dashboard: None,
        known_server_version: None,
        last_connected_at_ms: None,
        last_diagnostic_status: None,
        created_at_ms: now,
        updated_at_ms: now,
    };

    let mut feature_gates = BTreeMap::new();
    if let Some(fg) = obj.get("featureGates").and_then(JsonValue::as_object) {
        for (k, v) in fg {
            if let Some(b) = v.as_bool() {
                feature_gates.insert(k.clone(), b);
            }
        }
    }

    let mut log_policy = LogPolicy::default();
    if let Some(lg) = obj.get("log").and_then(JsonValue::as_object) {
        if let Some(lvl) = lg.get("level").and_then(JsonValue::as_str) {
            if !lvl.trim().is_empty() {
                log_policy.level = lvl.trim().to_string();
            }
        }
        if let Some(md) = lg.get("maxDays").and_then(JsonValue::as_u64) {
            if let Ok(days) = u32::try_from(md) {
                log_policy.max_days = days;
            }
        }
        if let Some(dpc) = lg.get("disablePrintColor").and_then(JsonValue::as_bool) {
            log_policy.disable_print_color = dpc;
        }
    }

    let mut reconnect_policy = ReconnectPolicy::default();
    if let Some(lfe) = obj.get("loginFailExit").and_then(JsonValue::as_bool) {
        reconnect_policy.login_fail_exit = lfe;
    }

    let profile = FrpcProfile {
        id: format!("prof_imp_{now}"),
        name: base_name,
        description: if detected_legacy_ini {
            "Migrated from legacy INI configuration".to_string()
        } else {
            "Imported configuration".to_string()
        },
        enabled: true,
        favorite: false,
        group_name: "default".to_string(),
        environment: "dev".to_string(),
        tags: vec!["imported".to_string()],
        server_id: Some(server_id),
        standalone_server_addr: Some(server_addr),
        standalone_server_port: Some(server_port),
        standalone_auth_method: Some(auth_method),
        standalone_token_cred_id: token_cred_id,
        standalone_transport: Some(transport),
        version_id: None,
        run_mode: ProfileRunMode::ManagedProcess,
        startup_policy: ProfileStartupPolicy::Manual,
        work_dir: None,
        config_format: if format == ConfigFormat::Ini {
            ConfigFormat::Toml
        } else {
            format
        },
        enable_admin_api: true,
        preferred_admin_port: None,
        includes,
        feature_gates,
        metadatas: BTreeMap::new(),
        log_policy,
        reconnect_policy,
        proxies,
        visitors,
        unknown_fields: unknown_root,
        raw_source_override: if format == ConfigFormat::Toml {
            Some(source.to_string())
        } else {
            None
        },
        has_unrepresentable_source: has_go_template,
        pending_restart: false,
        config_revision: 1,
        created_at_ms: now,
        updated_at_ms: now,
    };

    let normalized_toml_preview = render_profile_to_source(
        &profile,
        Some(&server_candidate),
        None,
        ConfigFormat::Toml,
        RenderSecretMode::RedactedPreview,
        None,
        None,
    )?;

    Ok((
        ImportPreviewDto {
            detected_format: format,
            detected_legacy_ini,
            profile,
            server_candidate: Some(server_candidate),
            extracted_secret_fields,
            migrated_notes,
            unmigrated_ini_keys,
            warnings,
            normalized_toml_preview,
            name_conflict,
        },
        extracted_secrets,
    ))
}

fn parse_legacy_ini_to_v1_json(source: &str) -> (JsonValue, Vec<String>, Vec<String>) {
    let mut root = JsonMap::new();
    let mut auth = JsonMap::new();
    let mut transport = JsonMap::new();
    let mut tls = JsonMap::new();
    let mut proxies: Vec<JsonValue> = Vec::new();
    let mut visitors: Vec<JsonValue> = Vec::new();
    let mut notes = Vec::new();
    let mut unmigrated = Vec::new();

    let mut current_section = String::new();
    let mut current_map = JsonMap::new();

    let flush_section = |sec: &str,
                         map: &mut JsonMap<String, JsonValue>,
                         root: &mut JsonMap<String, JsonValue>,
                         auth: &mut JsonMap<String, JsonValue>,
                         transport: &mut JsonMap<String, JsonValue>,
                         tls: &mut JsonMap<String, JsonValue>,
                         proxies: &mut Vec<JsonValue>,
                         visitors: &mut Vec<JsonValue>,
                         notes: &mut Vec<String>,
                         unmigrated: &mut Vec<String>| {
        if sec.is_empty() {
            return;
        }
        if sec == "common" {
            for (k, v) in map.iter() {
                let s = v.as_str().unwrap_or("");
                match k.as_str() {
                    "server_addr" => {
                        root.insert("serverAddr".into(), JsonValue::String(s.into()));
                    }
                    "server_port" => {
                        if let Ok(p) = s.parse::<u64>() {
                            root.insert("serverPort".into(), JsonValue::Number(p.into()));
                        }
                    }
                    "token" | "privilege_token" => {
                        auth.insert("method".into(), JsonValue::String("token".into()));
                        auth.insert("token".into(), JsonValue::String(s.into()));
                        if k == "privilege_token" {
                            notes.push("privilege_token -> auth.token".into());
                        }
                    }
                    "user" => {
                        root.insert("user".into(), JsonValue::String(s.into()));
                    }
                    "protocol" => {
                        transport.insert("protocol".into(), JsonValue::String(s.into()));
                    }
                    "tls_enable" => {
                        tls.insert("enable".into(), JsonValue::Bool(s == "true"));
                        notes.push("tls_enable -> transport.tls.enable".into());
                    }
                    "tls_trusted_ca_file" => {
                        tls.insert("trustedCaFile".into(), JsonValue::String(s.into()));
                    }
                    "login_fail_exit" => {
                        root.insert("loginFailExit".into(), JsonValue::Bool(s != "false"));
                    }
                    other => {
                        unmigrated.push(format!("[common].{other}"));
                    }
                }
            }
        } else {
            let role = map.get("role").and_then(JsonValue::as_str).unwrap_or("");
            let is_visitor = role == "visitor";
            let mut item = JsonMap::new();
            item.insert("name".into(), JsonValue::String(sec.to_string()));
            for (k, v) in map.iter() {
                let s = v.as_str().unwrap_or("");
                match k.as_str() {
                    "role" => {}
                    "type" => {
                        item.insert("type".into(), JsonValue::String(s.into()));
                    }
                    "local_ip" => {
                        item.insert("localIP".into(), JsonValue::String(s.into()));
                    }
                    "local_port" => {
                        if let Ok(p) = s.parse::<u64>() {
                            item.insert("localPort".into(), JsonValue::Number(p.into()));
                        }
                    }
                    "remote_port" => {
                        if let Ok(p) = s.parse::<u64>() {
                            item.insert("remotePort".into(), JsonValue::Number(p.into()));
                        }
                    }
                    "custom_domains" => {
                        let arr = s
                            .split(',')
                            .map(|d| JsonValue::String(d.trim().to_string()))
                            .collect();
                        item.insert("customDomains".into(), JsonValue::Array(arr));
                    }
                    "subdomain" => {
                        item.insert("subdomain".into(), JsonValue::String(s.into()));
                    }
                    "sk" => {
                        item.insert("secretKey".into(), JsonValue::String(s.into()));
                    }
                    "server_name" => {
                        item.insert("serverName".into(), JsonValue::String(s.into()));
                    }
                    "bind_addr" => {
                        item.insert("bindAddr".into(), JsonValue::String(s.into()));
                    }
                    "bind_port" => {
                        if let Ok(p) = s.parse::<u64>() {
                            item.insert("bindPort".into(), JsonValue::Number(p.into()));
                        }
                    }
                    "use_encryption" => {
                        let mut ptr = item
                            .remove("transport")
                            .and_then(|v| v.as_object().cloned())
                            .unwrap_or_default();
                        ptr.insert("useEncryption".into(), JsonValue::Bool(s == "true"));
                        item.insert("transport".into(), JsonValue::Object(ptr));
                    }
                    "use_compression" => {
                        let mut ptr = item
                            .remove("transport")
                            .and_then(|v| v.as_object().cloned())
                            .unwrap_or_default();
                        ptr.insert("useCompression".into(), JsonValue::Bool(s == "true"));
                        item.insert("transport".into(), JsonValue::Object(ptr));
                    }
                    other => {
                        unmigrated.push(format!("[{sec}].{other}"));
                    }
                }
            }
            if is_visitor {
                visitors.push(JsonValue::Object(item));
            } else {
                proxies.push(JsonValue::Object(item));
            }
        }
        map.clear();
    };

    for raw_line in source.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with(';') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            flush_section(
                &current_section,
                &mut current_map,
                &mut root,
                &mut auth,
                &mut transport,
                &mut tls,
                &mut proxies,
                &mut visitors,
                &mut notes,
                &mut unmigrated,
            );
            current_section = line[1..line.len() - 1].trim().to_string();
        } else if let Some((k, v)) = line.split_once('=') {
            current_map.insert(
                k.trim().to_string(),
                JsonValue::String(v.trim().to_string()),
            );
        }
    }
    flush_section(
        &current_section,
        &mut current_map,
        &mut root,
        &mut auth,
        &mut transport,
        &mut tls,
        &mut proxies,
        &mut visitors,
        &mut notes,
        &mut unmigrated,
    );

    if !auth.is_empty() {
        root.insert("auth".into(), JsonValue::Object(auth));
    }
    if !tls.is_empty() {
        transport.insert("tls".into(), JsonValue::Object(tls));
    }
    if !transport.is_empty() {
        root.insert("transport".into(), JsonValue::Object(transport));
    }
    if !proxies.is_empty() {
        root.insert("proxies".into(), JsonValue::Array(proxies));
    }
    if !visitors.is_empty() {
        root.insert("visitors".into(), JsonValue::Array(visitors));
    }

    (JsonValue::Object(root), notes, unmigrated)
}

/// Validates Layers 1 (syntax) and 2 (schema / field / duplicate / compatibility / TLS & plugin safety)
/// and Layer 4 (local environment paths & conflicts). Layer 3 (`frpc verify`) runs separately via async helper.
pub fn validate_profile_static(
    profile: &FrpcProfile,
    server: Option<&ServerProfile>,
    version_label: Option<&str>,
    source_override: Option<&str>,
) -> ValidationReportDto {
    let mut issues = Vec::new();
    let caps = resolve_version_capabilities(version_label);

    // Layer 1: Syntax validation on raw source when supplied
    if let Some(src) = source_override {
        match profile.config_format {
            ConfigFormat::Toml => {
                if let Err(err) = src.parse::<DocumentMut>() {
                    issues.push(ValidationIssueDto {
                        layer: "syntax".into(),
                        severity: "error".into(),
                        field: None,
                        line: err
                            .span()
                            .map(|s| src[..s.start.min(src.len())].lines().count() as u32 + 1),
                        message_key: "frp:validation.tomlSyntaxError".into(),
                        raw_detail: Some(err.to_string()),
                        params: None,
                    });
                }
            }
            ConfigFormat::Yaml => {
                if let Err(err) = serde_yaml_ng::from_str::<JsonValue>(src) {
                    issues.push(ValidationIssueDto {
                        layer: "syntax".into(),
                        severity: "error".into(),
                        field: None,
                        line: err.location().map(|l| l.line() as u32),
                        message_key: "frp:validation.yamlSyntaxError".into(),
                        raw_detail: Some(err.to_string()),
                        params: None,
                    });
                }
            }
            ConfigFormat::Json => {
                if let Err(err) = serde_json::from_str::<JsonValue>(src) {
                    issues.push(ValidationIssueDto {
                        layer: "syntax".into(),
                        severity: "error".into(),
                        field: None,
                        line: Some(err.line() as u32),
                        message_key: "frp:validation.jsonSyntaxError".into(),
                        raw_detail: Some(err.to_string()),
                        params: None,
                    });
                }
            }
            ConfigFormat::Ini => {}
        }
    }

    // Layer 2: Format & version compatibility
    if caps.supports_ini_only && profile.config_format != ConfigFormat::Ini {
        issues.push(ValidationIssueDto {
            layer: "schema".into(),
            severity: "error".into(),
            field: Some("configFormat".into()),
            line: None,
            message_key: "frp:validation.legacyVersionRequiresIni".into(),
            raw_detail: Some(format!("FRPC {} requires INI format", caps.version_label)),
            params: Some(serde_json::json!({ "version": caps.version_label })),
        });
    }

    let EffectiveServerConfig {
        server_addr: srv_addr,
        server_port: srv_port,
        transport,
        ..
    } = resolve_effective_server(profile, server);

    if srv_addr.trim().is_empty() {
        issues.push(ValidationIssueDto {
            layer: "schema".into(),
            severity: "error".into(),
            field: Some("serverAddr".into()),
            line: None,
            message_key: "frp:validation.serverAddrRequired".into(),
            raw_detail: None,
            params: None,
        });
    }
    if srv_port == 0 {
        issues.push(ValidationIssueDto {
            layer: "schema".into(),
            severity: "error".into(),
            field: Some("serverPort".into()),
            line: None,
            message_key: "frp:validation.invalidPort".into(),
            raw_detail: None,
            params: Some(serde_json::json!({ "field": "serverPort" })),
        });
    }

    // TLS verification transparency
    if transport.tls.enable
        && transport
            .tls
            .trusted_ca_file
            .as_deref()
            .unwrap_or("")
            .trim()
            .is_empty()
    {
        issues.push(ValidationIssueDto {
            layer: "schema".into(),
            severity: "warning".into(),
            field: Some("transport.tls.trustedCaFile".into()),
            line: None,
            message_key: "frp:validation.tlsEncryptedWithoutCa".into(),
            raw_detail: None,
            params: None,
        });
    }
    if let Some(ref ca) = transport.tls.trusted_ca_file {
        if !ca.trim().is_empty() && !Path::new(ca).is_file() {
            issues.push(ValidationIssueDto {
                layer: "environment".into(),
                severity: "error".into(),
                field: Some("transport.tls.trustedCaFile".into()),
                line: None,
                message_key: "frp:validation.certFileNotFound".into(),
                raw_detail: Some(ca.clone()),
                params: None,
            });
        }
    }

    let mut proxy_names = HashSet::new();
    let mut remote_ports = HashSet::new();
    for proxy in &profile.proxies {
        if !proxy_names.insert(proxy.name.clone()) {
            issues.push(ValidationIssueDto {
                layer: "schema".into(),
                severity: "error".into(),
                field: Some(format!("proxies.{}", proxy.name)),
                line: None,
                message_key: "frp:validation.duplicateProxyName".into(),
                raw_detail: Some(proxy.name.clone()),
                params: Some(serde_json::json!({ "name": proxy.name })),
            });
        }
        if !proxy.enabled {
            continue;
        }
        if matches!(proxy.proxy_type, ProxyType::Tcp | ProxyType::Udp) {
            match proxy.remote_port {
                Some(rp) if rp > 0 => {
                    if !remote_ports.insert((proxy_type_str(proxy.proxy_type), rp)) {
                        issues.push(ValidationIssueDto {
                            layer: "schema".into(),
                            severity: "error".into(),
                            field: Some(format!("proxies.{}.remotePort", proxy.name)),
                            line: None,
                            message_key: "frp:validation.duplicateRemotePort".into(),
                            raw_detail: Some(rp.to_string()),
                            params: Some(serde_json::json!({ "port": rp })),
                        });
                    }
                }
                _ => {
                    issues.push(ValidationIssueDto {
                        layer: "schema".into(),
                        severity: "warning".into(),
                        field: Some(format!("proxies.{}.remotePort", proxy.name)),
                        line: None,
                        message_key: "frp:validation.remotePortUnspecified".into(),
                        raw_detail: None,
                        params: Some(serde_json::json!({ "name": proxy.name })),
                    });
                }
            }
        }
        if matches!(
            proxy.proxy_type,
            ProxyType::Http | ProxyType::Https | ProxyType::Tcpmux
        ) && proxy.custom_domains.is_empty()
            && proxy.subdomain.as_deref().unwrap_or("").trim().is_empty()
        {
            issues.push(ValidationIssueDto {
                layer: "schema".into(),
                severity: "error".into(),
                field: Some(format!("proxies.{}.customDomains", proxy.name)),
                line: None,
                message_key: "frp:validation.domainOrSubdomainRequired".into(),
                raw_detail: None,
                params: Some(serde_json::json!({ "name": proxy.name })),
            });
        }
        if let Some(ref plg) = proxy.plugin {
            if plg.plugin_type == ProxyPluginType::StaticFile {
                let lp = plg.local_path.as_deref().unwrap_or("").trim();
                if lp.is_empty() {
                    issues.push(ValidationIssueDto {
                        layer: "schema".into(),
                        severity: "error".into(),
                        field: Some(format!("proxies.{}.plugin.localPath", proxy.name)),
                        line: None,
                        message_key: "frp:validation.staticFilePathRequired".into(),
                        raw_detail: None,
                        params: None,
                    });
                } else if !Path::new(lp).is_dir() {
                    issues.push(ValidationIssueDto {
                        layer: "environment".into(),
                        severity: "warning".into(),
                        field: Some(format!("proxies.{}.plugin.localPath", proxy.name)),
                        line: None,
                        message_key: "frp:validation.staticFileDirMissing".into(),
                        raw_detail: Some(lp.to_string()),
                        params: None,
                    });
                }
            }
        }
    }

    let mut visitor_bind_ports = HashSet::new();
    for visitor in &profile.visitors {
        if !visitor.enabled {
            continue;
        }
        if visitor.server_name.trim().is_empty() {
            issues.push(ValidationIssueDto {
                layer: "schema".into(),
                severity: "error".into(),
                field: Some(format!("visitors.{}.serverName", visitor.name)),
                line: None,
                message_key: "frp:validation.visitorServerNameRequired".into(),
                raw_detail: None,
                params: Some(serde_json::json!({ "name": visitor.name })),
            });
        }
        if !visitor_bind_ports.insert((visitor.visitor_type, visitor.bind_port)) {
            issues.push(ValidationIssueDto {
                layer: "environment".into(),
                severity: "error".into(),
                field: Some(format!("visitors.{}.bindPort", visitor.name)),
                line: None,
                message_key: "frp:validation.visitorBindPortConflict".into(),
                raw_detail: Some(visitor.bind_port.to_string()),
                params: Some(serde_json::json!({ "port": visitor.bind_port })),
            });
        }
        if visitor.bind_addr != "127.0.0.1" && visitor.bind_addr != "::1" {
            issues.push(ValidationIssueDto {
                layer: "schema".into(),
                severity: "warning".into(),
                field: Some(format!("visitors.{}.bindAddr", visitor.name)),
                line: None,
                message_key: "frp:validation.visitorNonLoopbackWarning".into(),
                raw_detail: Some(visitor.bind_addr.clone()),
                params: Some(serde_json::json!({ "addr": visitor.bind_addr })),
            });
        }
    }

    let has_errors = issues.iter().any(|i| i.severity == "error");
    ValidationReportDto {
        valid: !has_errors,
        ran_frpc_verify: false,
        frpc_verify_output: None,
        issues,
    }
}

pub type ExtractedSecretsMap = BTreeMap<String, (CredentialKind, String)>;

/// Applies user-edited TOML/YAML/JSON/INI configuration source back into an existing
/// `FrpcProfile` so structured UI views (proxies, visitors, server linkage, log/feature gates)
/// stay bidirectionally synchronized with the raw editor while preserving comments, unknown
/// fields, and `<SECRET_REF:...>` credential references.
pub fn apply_source_to_profile(
    existing: &FrpcProfile,
    linked_server: Option<&ServerProfile>,
    source: &str,
    format: ConfigFormat,
) -> AppResult<(FrpcProfile, ExtractedSecretsMap)> {
    let (preview, raw_secrets) = parse_import_preview(source, Some(format), None, &HashSet::new())?;
    let parsed = preview.profile;

    let mut typed_secrets: BTreeMap<String, (CredentialKind, String)> = BTreeMap::new();
    for (cid, secret_val) in &raw_secrets {
        let kind = if cid.starts_with("imp_oidc_") {
            CredentialKind::OidcClientSecret
        } else if cid.starts_with("imp_px_sk_") {
            CredentialKind::ProxySecretKey
        } else if cid.starts_with("imp_vis_sk_") {
            CredentialKind::VisitorSecretKey
        } else if cid.starts_with("imp_px_hp_") {
            CredentialKind::HttpBasicPassword
        } else if cid.starts_with("imp_plg_") {
            CredentialKind::HttpProxyPassword
        } else {
            CredentialKind::AuthToken
        };
        typed_secrets.insert(cid.clone(), (kind, secret_val.clone()));
    }

    let mut updated = existing.clone();
    updated.config_format = format;
    updated.includes = parsed.includes;
    updated.feature_gates = parsed.feature_gates;
    updated.unknown_fields = parsed.unknown_fields;
    updated.has_unrepresentable_source = parsed.has_unrepresentable_source;
    updated.log_policy = parsed.log_policy;
    updated.reconnect_policy.login_fail_exit = parsed.reconnect_policy.login_fail_exit;

    // Match proxies by name to keep stable IDs and enabled state where possible.
    let mut existing_proxy_by_name: BTreeMap<&str, &ProxyConfig> = BTreeMap::new();
    for px in &existing.proxies {
        existing_proxy_by_name.entry(px.name.as_str()).or_insert(px);
    }
    updated.proxies = parsed
        .proxies
        .into_iter()
        .map(|mut px| {
            if let Some(prev) = existing_proxy_by_name.get(px.name.as_str()) {
                px.id = prev.id.clone();
                px.enabled = prev.enabled;
                if px.request_headers.is_empty() {
                    px.request_headers = prev.request_headers.clone();
                }
                if px.response_headers.is_empty() {
                    px.response_headers = prev.response_headers.clone();
                }
                if px.health_check.is_none() {
                    px.health_check = prev.health_check.clone();
                }
                if px.group_key_cred_id.is_none() && px.group == prev.group {
                    px.group_key_cred_id = prev.group_key_cred_id.clone();
                }
                if px.metadatas.is_empty() {
                    px.metadatas = prev.metadatas.clone();
                }
                if px.annotations.is_empty() {
                    px.annotations = prev.annotations.clone();
                }
            }
            px
        })
        .collect();

    // Match visitors by name to keep stable IDs and enabled state.
    let mut existing_visitor_by_name: BTreeMap<&str, &VisitorConfig> = BTreeMap::new();
    for vis in &existing.visitors {
        existing_visitor_by_name
            .entry(vis.name.as_str())
            .or_insert(vis);
    }
    updated.visitors = parsed
        .visitors
        .into_iter()
        .map(|mut vis| {
            if let Some(prev) = existing_visitor_by_name.get(vis.name.as_str()) {
                vis.id = prev.id.clone();
                vis.enabled = prev.enabled;
                if vis.max_retries_an_hour.is_none() {
                    vis.max_retries_an_hour = prev.max_retries_an_hour;
                }
                if vis.min_retry_interval.is_none() {
                    vis.min_retry_interval = prev.min_retry_interval;
                }
            }
            vis
        })
        .collect();

    // Keep linked server if connection details still match; otherwise detach to standalone so manual edits stick.
    let parsed_addr = parsed
        .standalone_server_addr
        .clone()
        .unwrap_or_else(|| "127.0.0.1".to_string());
    let parsed_port = parsed.standalone_server_port.unwrap_or(7000);
    let parsed_auth = parsed.standalone_auth_method.unwrap_or(AuthMethod::None);
    let parsed_tok = parsed.standalone_token_cred_id.clone();
    let parsed_transport = parsed.standalone_transport.clone().unwrap_or_default();

    let server_unchanged = linked_server.is_some_and(|srv| {
        srv.server_addr == parsed_addr
            && srv.server_port == parsed_port
            && srv.auth_method == parsed_auth
            && srv.token_cred_id == parsed_tok
            && srv.transport.protocol == parsed_transport.protocol
            && srv.transport.tls.enable == parsed_transport.tls.enable
    });

    if server_unchanged {
        updated.server_id = existing.server_id.clone();
    } else {
        updated.server_id = None;
        updated.standalone_server_addr = Some(parsed_addr);
        updated.standalone_server_port = Some(parsed_port);
        updated.standalone_auth_method = Some(parsed_auth);
        updated.standalone_token_cred_id = parsed_tok;
        updated.standalone_transport = Some(parsed_transport);
    }

    // Never persist newly typed plaintext secrets into SQLite `raw_source_override`.
    let sanitized_override = if format == ConfigFormat::Toml || updated.has_unrepresentable_source {
        let mut sanitized = source.to_string();
        for (cid, secret_val) in &raw_secrets {
            if !secret_val.is_empty() {
                sanitized = sanitized.replace(secret_val, &format!("<SECRET_REF:{cid}>"));
            }
        }
        Some(sanitized)
    } else {
        None
    };
    updated.raw_source_override = sanitized_override;

    Ok((updated, typed_secrets))
}

/// Encrypts a portable `.dtfrp` bundle with Argon2id (64 MiB, 3 iters) + AES-256-GCM.
/// Uses OS CSPRNG for 16-byte salt and 12-byte nonce; never invents custom crypto.
pub fn encrypt_portable_bundle(
    payload: &PortableBundlePayload,
    password: &str,
) -> AppResult<String> {
    if password.len() < 8 {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.bundlePasswordTooShort"));
    }
    let plain = serde_json::to_vec(payload).map_err(|e| AppError::internal().with_source(e))?;

    let mut salt = [0u8; 16];
    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut salt);
    OsRng.fill_bytes(&mut nonce_bytes);

    let mem_kib = 65_536u32;
    let iters = 3u32;
    let par = 1u32;
    let params = Params::new(mem_kib, iters, par, Some(32))
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = [0u8; 32];
    argon2
        .hash_password_into(password.as_bytes(), &salt, &mut key)
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;

    let cipher =
        Aes256Gcm::new_from_slice(&key).map_err(|_| AppError::new(ErrorCode::InternalError))?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, plain.as_ref())
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;

    key.fill(0);

    let envelope = EncryptedFrpBundle {
        magic: ENCRYPTED_BUNDLE_MAGIC.to_string(),
        format_version: 1,
        kdf: "argon2id".to_string(),
        kdf_mem_kib: mem_kib,
        kdf_iters: iters,
        kdf_parallelism: par,
        cipher: "aes-256-gcm".to_string(),
        salt_b64: BASE64.encode(salt),
        nonce_b64: BASE64.encode(nonce_bytes),
        ciphertext_b64: BASE64.encode(ciphertext),
    };
    serde_json::to_string_pretty(&envelope).map_err(|e| AppError::internal().with_source(e))
}

pub fn decrypt_portable_bundle(raw_json: &str, password: &str) -> AppResult<PortableBundlePayload> {
    let env: EncryptedFrpBundle = serde_json::from_str(raw_json).map_err(|_| {
        AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.invalidBundleFormat")
    })?;
    if env.magic != ENCRYPTED_BUNDLE_MAGIC || env.kdf != "argon2id" || env.cipher != "aes-256-gcm" {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.invalidBundleFormat"));
    }
    let salt = BASE64
        .decode(env.salt_b64.as_bytes())
        .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
    let nonce_bytes = BASE64
        .decode(env.nonce_b64.as_bytes())
        .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
    let ciphertext = BASE64
        .decode(env.ciphertext_b64.as_bytes())
        .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
    if nonce_bytes.len() != 12 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }

    let params = Params::new(
        env.kdf_mem_kib.clamp(8_192, 262_144),
        env.kdf_iters.clamp(1, 16),
        env.kdf_parallelism.clamp(1, 8),
        Some(32),
    )
    .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = [0u8; 32];
    argon2
        .hash_password_into(password.as_bytes(), &salt, &mut key)
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;

    let cipher =
        Aes256Gcm::new_from_slice(&key).map_err(|_| AppError::new(ErrorCode::InternalError))?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let plain = cipher.decrypt(nonce, ciphertext.as_ref()).map_err(|_| {
        AppError::new(ErrorCode::PermissionDenied)
            .with_message_key("frp:errors.bundleDecryptFailed")
    })?;

    key.fill(0);

    serde_json::from_slice(&plain).map_err(|_| {
        AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.invalidBundleFormat")
    })
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn redacts_tokens_urls_and_pem_blocks() {
        let input = "auth.token = \"super_secret_123\"\nAuthorization: Bearer abcdefg\nproxyURL = http://alice:pass99@127.0.0.1:8080\n-----BEGIN PRIVATE KEY-----\nMIIEvQIBADAN\n-----END PRIVATE KEY-----";
        let out = redact_sensitive_text(input);
        assert!(!out.contains("super_secret_123"));
        assert!(!out.contains("abcdefg"));
        assert!(!out.contains("pass99"));
        assert!(!out.contains("MIIEvQIBADAN"));
        assert!(out.contains("[REDACTED]"));
    }

    #[test]
    fn round_trips_encrypted_portable_bundle_and_rejects_wrong_password() {
        let mut secrets = BTreeMap::new();
        secrets.insert("tok1".to_string(), "my_top_secret".to_string());
        let payload = PortableBundlePayload {
            exported_at_ms: 12345,
            servers: vec![],
            profiles: vec![],
            secrets,
        };
        let cipher = encrypt_portable_bundle(&payload, "StrongPass#2026").expect("encrypt");
        assert!(!cipher.contains("my_top_secret"));
        let decoded = decrypt_portable_bundle(&cipher, "StrongPass#2026").expect("decrypt");
        assert_eq!(
            decoded.secrets.get("tok1").map(String::as_str),
            Some("my_top_secret")
        );
        assert!(decrypt_portable_bundle(&cipher, "WrongPassword").is_err());
    }

    #[test]
    fn preserves_comments_and_unknown_fields_in_toml_edit() {
        let src = r#"# User top comment
serverAddr = "old.example.com"
serverPort = 7000
customTopFlag = "keep-me"

[[proxies]]
name = "web"
type = "tcp"
localIP = "127.0.0.1"
localPort = 8080
remotePort = 9000
"#;
        let (mut preview, _) = parse_import_preview(
            src,
            Some(ConfigFormat::Toml),
            Some("demo.toml"),
            &HashSet::new(),
        )
        .expect("parse");
        preview.profile.standalone_server_addr = Some("new.example.com".to_string());
        let rendered = render_profile_to_source(
            &preview.profile,
            None,
            None,
            ConfigFormat::Toml,
            RenderSecretMode::RedactedPreview,
            None,
            None,
        )
        .expect("render");
        assert!(rendered.contains("# User top comment"));
        assert!(rendered.contains("customTopFlag = \"keep-me\""));
        assert!(rendered.contains("new.example.com"));
    }

    #[test]
    fn migrates_legacy_ini_with_notes() {
        let ini = "[common]\nserver_addr = 10.0.0.5\nserver_port = 7000\nprivilege_token = abc\ntls_enable = true\nunknown_common_key = 1\n\n[ssh]\ntype = tcp\nlocal_ip = 127.0.0.1\nlocal_port = 22\nremote_port = 6022\n";
        let (preview, secrets) = parse_import_preview(
            ini,
            Some(ConfigFormat::Ini),
            Some("frpc.ini"),
            &HashSet::new(),
        )
        .expect("ini parse");
        assert!(preview.detected_legacy_ini);
        assert_eq!(preview.profile.proxies.len(), 1);
        assert_eq!(
            preview.unmigrated_ini_keys,
            vec!["[common].unknown_common_key"]
        );
        assert_eq!(secrets.values().next().map(String::as_str), Some("abc"));
    }

    #[test]
    fn apply_source_syncs_proxies_preserves_secret_refs_and_extracts_new_secrets() {
        let initial_src = r#"# Top comment
serverAddr = "frp.example.com"
serverPort = 7000
auth.method = "token"
auth.token = "<SECRET_REF:cred_existing>"

[[proxies]]
name = "web"
type = "tcp"
localIP = "127.0.0.1"
localPort = 8080
remotePort = 18080
"#;
        let (preview, _) = parse_import_preview(
            initial_src,
            Some(ConfigFormat::Toml),
            Some("demo.toml"),
            &HashSet::new(),
        )
        .expect("initial parse");
        let mut existing = preview.profile;
        existing.server_id = None;
        existing.proxies[0].id = "px_stable_1".to_string();
        existing.proxies[0].enabled = false;

        let edited_src = r#"# Top comment
serverAddr = "frp.example.com"
serverPort = 7000
auth.method = "token"
auth.token = "<SECRET_REF:cred_existing>"

[[proxies]]
name = "web"
type = "tcp"
localIP = "127.0.0.1"
localPort = 3000
remotePort = 18081

[[proxies]]
name = "ssh-private"
type = "stcp"
localIP = "127.0.0.1"
localPort = 22
secretKey = "brand_new_secret_key"
"#;

        let (updated, extracted) =
            apply_source_to_profile(&existing, None, edited_src, ConfigFormat::Toml)
                .expect("apply source");

        assert_eq!(
            updated.standalone_token_cred_id.as_deref(),
            Some("cred_existing")
        );
        assert_eq!(updated.proxies.len(), 2);
        assert_eq!(updated.proxies[0].id, "px_stable_1");
        assert!(!updated.proxies[0].enabled);
        assert_eq!(updated.proxies[0].local_port, Some(3000));
        assert_eq!(updated.proxies[0].remote_port, Some(18081));
        assert_eq!(updated.proxies[1].name, "ssh-private");
        assert_eq!(updated.proxies[1].proxy_type, ProxyType::Stcp);
        assert_eq!(extracted.len(), 1);
        let (cid, (kind, val)) = extracted.iter().next().expect("extracted secret");
        assert_eq!(*kind, CredentialKind::ProxySecretKey);
        assert_eq!(val, "brand_new_secret_key");
        assert_eq!(
            updated.proxies[1].secret_key_cred_id.as_deref(),
            Some(cid.as_str())
        );
        // Raw override must NOT contain the plaintext secret, while keeping top comment
        let raw = updated.raw_source_override.as_deref().unwrap_or("");
        assert!(raw.contains("# Top comment"));
        assert!(!raw.contains("brand_new_secret_key"));
        assert!(raw.contains(&format!("<SECRET_REF:{cid}>")));

        // Subsequent render must keep the edited ports & new proxy!
        let rendered = render_profile_to_source(
            &updated,
            None,
            None,
            ConfigFormat::Toml,
            RenderSecretMode::RedactedPreview,
            None,
            None,
        )
        .expect("re-render");
        assert!(rendered.contains("localPort = 3000"));
        assert!(rendered.contains("remotePort = 18081"));
        assert!(rendered.contains("name = \"ssh-private\""));
        assert!(rendered.contains("<SECRET_REF:cred_existing>"));
    }
}
