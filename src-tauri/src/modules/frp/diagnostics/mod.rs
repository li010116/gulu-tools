use std::net::ToSocketAddrs;
use std::path::Path;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tokio::net::TcpStream;

use crate::platform::windows::frp_service::query_frp_service_status;

use super::compatibility::resolve_version_capabilities;
use super::configuration::validate_profile_static;
use super::dto::{DiagnosticCheckItemDto, DiagnosticReportDto, DiagnosticRuleMatchDto};
use super::models::{
    FrpcProfile, InstalledVersionRecord, ProfileRunMode, ProxyType, ServerProfile,
};

struct DiagnosticRuleSpec {
    id: &'static str,
    patterns: &'static [&'static str],
    title_key: &'static str,
    causes_keys: &'static [&'static str],
    config_pointers: &'static [&'static str],
    actions_keys: &'static [&'static str],
    doc_url: &'static str,
    requires_user_action: bool,
}

const KNOWN_ERROR_RULES: &[DiagnosticRuleSpec] = &[
    DiagnosticRuleSpec {
        id: "auth_token_mismatch",
        patterns: &[
            "authorization failed",
            "token in login doesn't match",
            "invalid token",
            "token mismatch",
        ],
        title_key: "frp:rules.authTokenMismatch.title",
        causes_keys: &[
            "frp:rules.authTokenMismatch.cause1",
            "frp:rules.authTokenMismatch.cause2",
        ],
        config_pointers: &["auth.method", "auth.token"],
        actions_keys: &[
            "frp:rules.authTokenMismatch.action1",
            "frp:rules.authTokenMismatch.action2",
        ],
        doc_url: "https://gofrp.org/zh-cn/docs/features/common/authentication/",
        requires_user_action: true,
    },
    DiagnosticRuleSpec {
        id: "connection_refused",
        patterns: &[
            "connectex: no connection could be made",
            "connection refused",
            "actively refused it",
        ],
        title_key: "frp:rules.connectionRefused.title",
        causes_keys: &[
            "frp:rules.connectionRefused.cause1",
            "frp:rules.connectionRefused.cause2",
        ],
        config_pointers: &["serverAddr", "serverPort"],
        actions_keys: &[
            "frp:rules.connectionRefused.action1",
            "frp:rules.connectionRefused.action2",
        ],
        doc_url: "https://gofrp.org/zh-cn/docs/reference/client-configures/",
        requires_user_action: true,
    },
    DiagnosticRuleSpec {
        id: "connection_timeout",
        patterns: &["i/o timeout", "dial tcp", "timed out"],
        title_key: "frp:rules.connectionTimeout.title",
        causes_keys: &[
            "frp:rules.connectionTimeout.cause1",
            "frp:rules.connectionTimeout.cause2",
        ],
        config_pointers: &["serverAddr", "serverPort", "transport.dialServerTimeout"],
        actions_keys: &[
            "frp:rules.connectionTimeout.action1",
            "frp:rules.connectionTimeout.action2",
        ],
        doc_url: "https://gofrp.org/zh-cn/docs/reference/client-configures/",
        requires_user_action: true,
    },
    DiagnosticRuleSpec {
        id: "dns_resolve_failed",
        patterns: &["no such host", "lookup ", "name resolution"],
        title_key: "frp:rules.dnsFailed.title",
        causes_keys: &["frp:rules.dnsFailed.cause1"],
        config_pointers: &["serverAddr", "dnsServer"],
        actions_keys: &["frp:rules.dnsFailed.action1"],
        doc_url: "https://gofrp.org/zh-cn/docs/reference/client-configures/",
        requires_user_action: true,
    },
    DiagnosticRuleSpec {
        id: "tls_cert_failed",
        patterns: &[
            "x509:",
            "tls:",
            "certificate signed by unknown authority",
            "first record does not look like a tls handshake",
        ],
        title_key: "frp:rules.tlsFailed.title",
        causes_keys: &["frp:rules.tlsFailed.cause1", "frp:rules.tlsFailed.cause2"],
        config_pointers: &[
            "transport.tls.enable",
            "transport.tls.trustedCaFile",
            "transport.tls.serverName",
        ],
        actions_keys: &["frp:rules.tlsFailed.action1", "frp:rules.tlsFailed.action2"],
        doc_url: "https://gofrp.org/zh-cn/docs/features/common/network/network-tls/",
        requires_user_action: true,
    },
    DiagnosticRuleSpec {
        id: "proxy_already_exists",
        patterns: &["proxy [", "already exists"],
        title_key: "frp:rules.proxyExists.title",
        causes_keys: &["frp:rules.proxyExists.cause1"],
        config_pointers: &["proxies[].name", "user"],
        actions_keys: &["frp:rules.proxyExists.action1"],
        doc_url: "https://gofrp.org/zh-cn/docs/reference/proxy/",
        requires_user_action: true,
    },
    DiagnosticRuleSpec {
        id: "remote_port_used_or_denied",
        patterns: &["port already used", "port unavailable", "port not allowed"],
        title_key: "frp:rules.remotePortConflict.title",
        causes_keys: &[
            "frp:rules.remotePortConflict.cause1",
            "frp:rules.remotePortConflict.cause2",
        ],
        config_pointers: &["proxies[].remotePort"],
        actions_keys: &["frp:rules.remotePortConflict.action1"],
        doc_url: "https://gofrp.org/zh-cn/docs/reference/proxy/",
        requires_user_action: true,
    },
    DiagnosticRuleSpec {
        id: "local_addr_in_use",
        patterns: &[
            "bind: address already in use",
            "only one usage of each socket address",
        ],
        title_key: "frp:rules.localBindConflict.title",
        causes_keys: &["frp:rules.localBindConflict.cause1"],
        config_pointers: &["visitors[].bindPort", "webServer.port"],
        actions_keys: &["frp:rules.localBindConflict.action1"],
        doc_url: "https://gofrp.org/zh-cn/docs/reference/visitor/",
        requires_user_action: true,
    },
    DiagnosticRuleSpec {
        id: "nat_traversal_failed",
        patterns: &["nat hole", "make hole error", "stun"],
        title_key: "frp:rules.natTraversalFailed.title",
        causes_keys: &[
            "frp:rules.natTraversalFailed.cause1",
            "frp:rules.natTraversalFailed.cause2",
        ],
        config_pointers: &["visitors[].fallbackTo", "natHoleStunServer"],
        actions_keys: &[
            "frp:rules.natTraversalFailed.action1",
            "frp:rules.natTraversalFailed.action2",
        ],
        doc_url: "https://gofrp.org/zh-cn/docs/features/xtcp/",
        requires_user_action: false,
    },
];

pub fn match_diagnostic_rule_from_log(line: &str) -> Option<DiagnosticRuleMatchDto> {
    let lower = line.to_ascii_lowercase();
    for rule in KNOWN_ERROR_RULES {
        if rule.patterns.iter().any(|pat| lower.contains(pat)) {
            return Some(DiagnosticRuleMatchDto {
                rule_id: rule.id.to_string(),
                title_key: rule.title_key.to_string(),
                signature: rule.patterns[0].to_string(),
                causes_keys: rule.causes_keys.iter().map(|s| (*s).to_string()).collect(),
                config_pointers: rule
                    .config_pointers
                    .iter()
                    .map(|s| (*s).to_string())
                    .collect(),
                actions_keys: rule.actions_keys.iter().map(|s| (*s).to_string()).collect(),
                doc_url: rule.doc_url.to_string(),
                requires_user_action: rule.requires_user_action,
            });
        }
    }
    None
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub async fn run_profile_diagnostics(
    profile: &FrpcProfile,
    server: Option<&ServerProfile>,
    version: Option<&InstalledVersionRecord>,
    recent_logs: &[String],
) -> DiagnosticReportDto {
    let mut checks = Vec::new();
    let mut rtt_ms: Option<f64> = None;

    // Stage 1: Local environment & config checks
    if let Some(ver) = version {
        let exists = Path::new(&ver.binary_path).is_file();
        checks.push(DiagnosticCheckItemDto {
            stage: "local".into(),
            id: "binary_exists".into(),
            title_key: "frp:diagnostics.checks.binaryExists".into(),
            status: if exists { "pass".into() } else { "fail".into() },
            observed_fact: if exists {
                format!("{} ({})", ver.version, ver.binary_path)
            } else {
                format!("Missing: {}", ver.binary_path)
            },
            possible_cause: if exists {
                None
            } else {
                Some("frp:versions.binaryMissingQuarantineHint".into())
            },
            recommended_action: if exists {
                None
            } else {
                Some("frp:diagnostics.actions.reinstallBinary".into())
            },
            duration_ms: None,
        });
    } else {
        checks.push(DiagnosticCheckItemDto {
            stage: "local".into(),
            id: "binary_exists".into(),
            title_key: "frp:diagnostics.checks.binaryExists".into(),
            status: "fail".into(),
            observed_fact: "No installed FRPC version selected or default configured".into(),
            possible_cause: None,
            recommended_action: Some("frp:diagnostics.actions.installVersion".into()),
            duration_ms: None,
        });
    }

    let static_val = validate_profile_static(
        profile,
        server,
        version.map(|v| v.version.as_str()),
        profile.raw_source_override.as_deref(),
    );
    checks.push(DiagnosticCheckItemDto {
        stage: "local".into(),
        id: "config_validation".into(),
        title_key: "frp:diagnostics.checks.configValidation".into(),
        status: if static_val.valid {
            if static_val.issues.is_empty() {
                "pass".into()
            } else {
                "warn".into()
            }
        } else {
            "fail".into()
        },
        observed_fact: format!("{} validation findings", static_val.issues.len()),
        possible_cause: static_val.issues.first().map(|i| i.message_key.clone()),
        recommended_action: None,
        duration_ms: None,
    });

    let caps = resolve_version_capabilities(version.map(|v| v.version.as_str()));
    checks.push(DiagnosticCheckItemDto {
        stage: "local".into(),
        id: "version_compat".into(),
        title_key: "frp:diagnostics.checks.versionCompat".into(),
        status: "info".into(),
        observed_fact: format!(
            "FRPC {} (TOML={}, Verify={}, Reload={})",
            caps.version_label,
            caps.supports_toml,
            caps.supports_verify_cmd,
            caps.supports_reload_cmd
        ),
        possible_cause: None,
        recommended_action: None,
        duration_ms: None,
    });

    if profile.run_mode == ProfileRunMode::WindowsService {
        if let Ok(svc) = query_frp_service_status(&profile.id) {
            checks.push(DiagnosticCheckItemDto {
                stage: "local".into(),
                id: "service_mode".into(),
                title_key: "frp:diagnostics.checks.serviceStatus".into(),
                status: if svc.installed {
                    "pass".into()
                } else {
                    "warn".into()
                },
                observed_fact: format!(
                    "Service {} installed={}, state={:?}",
                    svc.service_name, svc.installed, svc.state
                ),
                possible_cause: svc.last_error,
                recommended_action: None,
                duration_ms: None,
            });
        }
    }

    // Stage 2: Server DNS & TCP connectivity
    let srv_addr = server
        .map(|s| s.server_addr.clone())
        .or_else(|| profile.standalone_server_addr.clone())
        .unwrap_or_default();
    let srv_port = server
        .map(|s| s.server_port)
        .or(profile.standalone_server_port)
        .unwrap_or(7000);

    if !srv_addr.trim().is_empty() && srv_port > 0 {
        let dns_start = Instant::now();
        let addr_target = format!("{}:{}", srv_addr.trim(), srv_port);
        let resolved: Result<Vec<_>, _> = tokio::task::spawn_blocking(move || {
            addr_target
                .to_socket_addrs()
                .map(|iter| iter.collect::<Vec<_>>())
        })
        .await
        .map_err(std::io::Error::other)
        .and_then(|r| r);

        match resolved {
            Ok(addrs) if !addrs.is_empty() => {
                let first = addrs[0];
                let summary: Vec<String> =
                    addrs.iter().take(4).map(|a| a.ip().to_string()).collect();
                checks.push(DiagnosticCheckItemDto {
                    stage: "server".into(),
                    id: "dns_resolution".into(),
                    title_key: "frp:diagnostics.checks.dnsResolution".into(),
                    status: "pass".into(),
                    observed_fact: summary.join(", "),
                    possible_cause: None,
                    recommended_action: None,
                    duration_ms: Some(dns_start.elapsed().as_millis() as u64),
                });

                let tcp_start = Instant::now();
                match tokio::time::timeout(Duration::from_secs(4), TcpStream::connect(first)).await
                {
                    Ok(Ok(_stream)) => {
                        let elapsed = tcp_start.elapsed().as_secs_f64() * 1000.0;
                        rtt_ms = Some(elapsed);
                        checks.push(DiagnosticCheckItemDto {
                            stage: "server".into(),
                            id: "server_tcp".into(),
                            title_key: "frp:diagnostics.checks.serverTcp".into(),
                            status: "pass".into(),
                            observed_fact: format!(
                                "TCP connected to {} in {:.1} ms",
                                first, elapsed
                            ),
                            possible_cause: None,
                            recommended_action: None,
                            duration_ms: Some(elapsed.round() as u64),
                        });
                    }
                    Ok(Err(e)) => {
                        checks.push(DiagnosticCheckItemDto {
                            stage: "server".into(),
                            id: "server_tcp".into(),
                            title_key: "frp:diagnostics.checks.serverTcp".into(),
                            status: "fail".into(),
                            observed_fact: format!("TCP connect to {} failed: {}", first, e),
                            possible_cause: Some("frp:rules.connectionRefused.cause1".into()),
                            recommended_action: Some("frp:rules.connectionRefused.action1".into()),
                            duration_ms: Some(tcp_start.elapsed().as_millis() as u64),
                        });
                    }
                    Err(_) => {
                        checks.push(DiagnosticCheckItemDto {
                            stage: "server".into(),
                            id: "server_tcp".into(),
                            title_key: "frp:diagnostics.checks.serverTcp".into(),
                            status: "fail".into(),
                            observed_fact: format!("TCP connect to {} timed out (4000ms)", first),
                            possible_cause: Some("frp:rules.connectionTimeout.cause1".into()),
                            recommended_action: Some("frp:rules.connectionTimeout.action1".into()),
                            duration_ms: Some(4000),
                        });
                    }
                }
            }
            _ => {
                checks.push(DiagnosticCheckItemDto {
                    stage: "server".into(),
                    id: "dns_resolution".into(),
                    title_key: "frp:diagnostics.checks.dnsResolution".into(),
                    status: "fail".into(),
                    observed_fact: format!("Failed to resolve {}:{}", srv_addr, srv_port),
                    possible_cause: Some("frp:rules.dnsFailed.cause1".into()),
                    recommended_action: Some("frp:rules.dnsFailed.action1".into()),
                    duration_ms: Some(dns_start.elapsed().as_millis() as u64),
                });
            }
        }
    }

    // Stage 3: Local target service probe per enabled proxy
    for proxy in &profile.proxies {
        if !proxy.enabled {
            continue;
        }
        if proxy.proxy_type == ProxyType::Udp || proxy.proxy_type == ProxyType::Sudp {
            checks.push(DiagnosticCheckItemDto {
                stage: "proxy".into(),
                id: format!("local_{}", proxy.name),
                title_key: "frp:diagnostics.checks.localServiceUdp".into(),
                status: "info".into(),
                observed_fact: format!(
                    "{} ({}:{}): UDP reachability cannot be verified by TCP handshake",
                    proxy.name,
                    proxy.local_ip,
                    proxy.local_port.unwrap_or(0)
                ),
                possible_cause: None,
                recommended_action: None,
                duration_ms: None,
            });
            continue;
        }
        if let Some(lp) = proxy.local_port {
            let target = format!("{}:{lp}", proxy.local_ip);
            let start = Instant::now();
            match tokio::time::timeout(Duration::from_millis(800), TcpStream::connect(&target))
                .await
            {
                Ok(Ok(_)) => {
                    checks.push(DiagnosticCheckItemDto {
                        stage: "proxy".into(),
                        id: format!("local_{}", proxy.name),
                        title_key: "frp:diagnostics.checks.localServiceTcp".into(),
                        status: "pass".into(),
                        observed_fact: format!("{} -> {} reachable", proxy.name, target),
                        possible_cause: None,
                        recommended_action: None,
                        duration_ms: Some(start.elapsed().as_millis() as u64),
                    });
                }
                _ => {
                    checks.push(DiagnosticCheckItemDto {
                        stage: "proxy".into(),
                        id: format!("local_{}", proxy.name),
                        title_key: "frp:diagnostics.checks.localServiceTcp".into(),
                        status: "warn".into(),
                        observed_fact: format!(
                            "{} -> {} refused or not listening locally",
                            proxy.name, target
                        ),
                        possible_cause: Some("frp:diagnostics.causes.localServiceDown".into()),
                        recommended_action: Some("frp:diagnostics.actions.checkLocalPort".into()),
                        duration_ms: Some(start.elapsed().as_millis() as u64),
                    });
                }
            }
        }
    }

    // Match deterministic error rules from recent real FRPC logs
    let mut matched_rules = Vec::new();
    let mut seen_rule_ids = std::collections::HashSet::new();
    for line in recent_logs.iter().rev() {
        if let Some(m) = match_diagnostic_rule_from_log(line) {
            if seen_rule_ids.insert(m.rule_id.clone()) {
                matched_rules.push(m);
            }
        }
    }

    let has_fail = checks.iter().any(|c| c.status == "fail");
    let has_warn = checks.iter().any(|c| c.status == "warn") || !matched_rules.is_empty();

    DiagnosticReportDto {
        profile_id: profile.id.clone(),
        ran_at_ms: now_ms(),
        overall_status: if has_fail {
            "failed".into()
        } else if has_warn {
            "degraded".into()
        } else {
            "healthy".into()
        },
        checks,
        matched_rules,
        rtt_ms,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_known_frpc_error_signatures() {
        let r1 = match_diagnostic_rule_from_log(
            "login to server failed: token in login doesn't match token from configuration",
        );
        assert_eq!(
            r1.as_ref().map(|r| r.rule_id.as_str()),
            Some("auth_token_mismatch")
        );

        let r2 = match_diagnostic_rule_from_log("start error: proxy [ssh] already exists");
        assert_eq!(
            r2.as_ref().map(|r| r.rule_id.as_str()),
            Some("proxy_already_exists")
        );
    }
}
