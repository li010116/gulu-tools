use super::dto::VersionCapabilitiesDto;

/// Parses a semantic FRP version string like `"v0.61.1"` or `"0.51.3"` into `(major, minor, patch)`.
pub fn parse_frp_semver(raw: &str) -> Option<(u32, u32, u32)> {
    let trimmed = raw.trim().trim_start_matches('v').trim_start_matches('V');
    let core = trimmed.split(['-', '+', ' ']).next()?.trim();
    let mut parts = core.split('.');
    let major: u32 = parts.next()?.parse().ok()?;
    let minor: u32 = parts.next()?.parse().ok()?;
    let patch: u32 = parts.next().and_then(|p| p.parse().ok()).unwrap_or(0);
    Some((major, minor, patch))
}

/// Resolves exact capabilities for an FRPC binary version according to official `fatedier/frp` releases:
/// - `< 0.52.0`: legacy INI primary format (`frpc -c frpc.ini`), no `verify`/`reload` subcommands in early versions,
///   no TOML/YAML/JSON structured `v1` schema (`>= 0.52.0` introduced TOML/YAML/JSON + `frpc verify`).
/// - `>= 0.52.0`: TOML/YAML/JSON `v1` config, `frpc verify`, `frpc reload`, `webServer`, `tcpmux`, `stcp`, `sudp`, `xtcp`.
/// - `>= 0.60.0`: `featureGates`, enhanced QUIC/transport options.
/// - `>= 0.72.0`: dynamic `[store]` CRUD API (`/api/store/proxies`, `/api/store/visitors`) & hot cert reload for `https2http`/`https2https`.
pub fn resolve_version_capabilities(version_label: Option<&str>) -> VersionCapabilitiesDto {
    let label = version_label.unwrap_or("0.61.0").trim();
    let parsed = parse_frp_semver(label);
    let (major, minor, patch, is_custom_unknown) = match parsed {
        Some((ma, mi, pa)) => (ma, mi, pa, false),
        None => (0, 61, 0, true),
    };

    let supports_v1 = (major > 0) || (major == 0 && minor >= 52);
    let supports_feature_gates = (major > 0) || (major == 0 && minor >= 60);
    let supports_store_api = (major > 0) || (major == 0 && minor >= 72);
    let supports_tcpmux = (major > 0) || (major == 0 && minor >= 35);
    let supports_reload = (major > 0) || (major == 0 && minor >= 34);
    let supports_verify = (major > 0) || (major == 0 && minor >= 44);

    let mut proxy_types = vec![
        "tcp".to_string(),
        "udp".to_string(),
        "http".to_string(),
        "https".to_string(),
        "stcp".to_string(),
        "sudp".to_string(),
        "xtcp".to_string(),
    ];
    if supports_tcpmux {
        proxy_types.push("tcpmux".to_string());
    }

    let visitor_types = vec!["stcp".to_string(), "sudp".to_string(), "xtcp".to_string()];

    let mut transports = vec![
        "tcp".to_string(),
        "kcp".to_string(),
        "websocket".to_string(),
    ];
    if supports_v1 {
        transports.push("quic".to_string());
        transports.push("wss".to_string());
    }

    let plugins = vec![
        "http_proxy".to_string(),
        "socks5".to_string(),
        "static_file".to_string(),
        "https2http".to_string(),
        "https2https".to_string(),
        "http2https".to_string(),
        "http2http".to_string(),
        "tls2raw".to_string(),
        "unix_domain_socket".to_string(),
    ];

    VersionCapabilitiesDto {
        version_label: if label.is_empty() {
            "unknown".to_string()
        } else {
            label.to_string()
        },
        major,
        minor,
        patch,
        is_custom_unknown,
        supports_toml: supports_v1,
        supports_yaml: supports_v1,
        supports_json: supports_v1,
        supports_ini_only: !supports_v1,
        supports_verify_cmd: supports_verify,
        supports_reload_cmd: supports_reload,
        supports_web_server: supports_v1,
        supports_feature_gates,
        supports_store_api,
        supports_hot_cert_reload: supports_store_api,
        supported_proxy_types: proxy_types,
        supported_visitor_types: visitor_types,
        supported_transports: transports,
        supported_plugins: plugins,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn differentiates_legacy_and_modern_frp_capabilities() {
        let old = resolve_version_capabilities(Some("0.51.3"));
        assert!(old.supports_ini_only);
        assert!(!old.supports_toml);
        assert!(!old.supports_store_api);

        let modern = resolve_version_capabilities(Some("v0.61.1"));
        assert!(modern.supports_toml);
        assert!(modern.supports_feature_gates);
        assert!(modern.supports_verify_cmd);
        assert!(!modern.supports_store_api);

        let v72 = resolve_version_capabilities(Some("v0.72.1"));
        assert!(v72.supports_store_api);
        assert!(v72.supports_hot_cert_reload);

        let custom = resolve_version_capabilities(Some("custom-build"));
        assert!(custom.is_custom_unknown);
    }
}
