use std::collections::HashMap;
use std::time::Duration;

use serde::Deserialize;

use crate::core::error::{AppError, AppResult, ErrorCode};

use super::dto::{ProxyHealthBreakdownDto, ProxyHealthGrade, ProxyRunState, ProxyRuntimeStatusDto};
use super::models::ProxyConfig;

#[derive(Debug, Deserialize)]
struct FrpcApiProxyItem {
    name: String,
    #[serde(rename = "type")]
    proxy_type: String,
    #[serde(default)]
    status: String,
    #[serde(default)]
    err: String,
    #[serde(default)]
    local_addr: String,
    #[serde(default)]
    remote_addr: String,
    #[serde(default)]
    plugin: String,
}

fn build_loopback_url(port: u16, path: &str) -> AppResult<reqwest::Url> {
    if port == 0 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let clean = path.trim_start_matches('/');
    reqwest::Url::parse(&format!("http://127.0.0.1:{port}/{clean}"))
        .map_err(|_| AppError::new(ErrorCode::InvalidArgument))
}

pub async fn fetch_frpc_admin_status(
    port: u16,
    user: &str,
    password: &str,
    configured_proxies: &[ProxyConfig],
) -> AppResult<Vec<ProxyRuntimeStatusDto>> {
    let url = build_loopback_url(port, "api/status")?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .no_proxy()
        .build()
        .map_err(|e| AppError::internal().with_source(e))?;

    let resp = client
        .get(url)
        .basic_auth(user, Some(password))
        .send()
        .await
        .map_err(|e| AppError::new(ErrorCode::NetworkError).with_source(e))?;

    if !resp.status().is_success() {
        return Err(AppError::new(ErrorCode::NetworkError));
    }

    let raw_map: HashMap<String, Vec<FrpcApiProxyItem>> = resp
        .json()
        .await
        .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))?;

    let mut by_name: HashMap<String, FrpcApiProxyItem> = HashMap::new();
    for (_ptype, list) in raw_map {
        for item in list {
            by_name.insert(item.name.clone(), item);
        }
    }

    let mut out = Vec::new();
    for cfg in configured_proxies {
        if !cfg.enabled {
            out.push(ProxyRuntimeStatusDto {
                name: cfg.name.clone(),
                proxy_type: format!("{:?}", cfg.proxy_type).to_ascii_lowercase(),
                state: ProxyRunState::Disabled,
                err: None,
                local_addr: cfg.local_port.map(|p| format!("{}:{p}", cfg.local_ip)),
                remote_addr: cfg.remote_port.map(|p| format!(":{p}")),
                plugin: cfg
                    .plugin
                    .as_ref()
                    .map(|p| format!("{:?}", p.plugin_type).to_ascii_lowercase()),
                health: ProxyHealthBreakdownDto {
                    registration: "disabled".to_string(),
                    local_service: "not_applicable".to_string(),
                    tunnel: "disconnected".to_string(),
                    external_reachability: "not_tested".to_string(),
                    health_check: if cfg.health_check.is_some() {
                        "configured".to_string()
                    } else {
                        "not_configured".to_string()
                    },
                    grade: ProxyHealthGrade::Disabled,
                    detail: None,
                },
                today_traffic_in_bytes: None,
                today_traffic_out_bytes: None,
                cur_conns: None,
                data_source: "frpc_admin_api".to_string(),
            });
            continue;
        }

        if let Some(live) = by_name.remove(&cfg.name) {
            let lower_status = live.status.to_ascii_lowercase();
            let has_err = !live.err.trim().is_empty();
            let mapped_state = if has_err || lower_status.contains("err") {
                ProxyRunState::Error
            } else if lower_status == "running" {
                ProxyRunState::Running
            } else if lower_status.contains("start") || lower_status.contains("wait") {
                ProxyRunState::Pending
            } else if lower_status == "closed" || lower_status == "stopped" {
                ProxyRunState::Stopped
            } else {
                ProxyRunState::Unknown
            };

            let grade = match mapped_state {
                ProxyRunState::Running => ProxyHealthGrade::Healthy,
                ProxyRunState::Pending => ProxyHealthGrade::Degraded,
                ProxyRunState::Error => ProxyHealthGrade::Unhealthy,
                ProxyRunState::Disabled => ProxyHealthGrade::Disabled,
                _ => ProxyHealthGrade::Unknown,
            };

            out.push(ProxyRuntimeStatusDto {
                name: live.name,
                proxy_type: live.proxy_type,
                state: mapped_state,
                err: if has_err {
                    Some(live.err.clone())
                } else {
                    None
                },
                local_addr: if live.local_addr.is_empty() {
                    None
                } else {
                    Some(live.local_addr)
                },
                remote_addr: if live.remote_addr.is_empty() {
                    None
                } else {
                    Some(live.remote_addr)
                },
                plugin: if live.plugin.is_empty() {
                    None
                } else {
                    Some(live.plugin)
                },
                health: ProxyHealthBreakdownDto {
                    registration: if mapped_state == ProxyRunState::Running {
                        "registered".to_string()
                    } else if has_err {
                        "error".to_string()
                    } else {
                        "pending".to_string()
                    },
                    local_service: "unknown".to_string(),
                    tunnel: if mapped_state == ProxyRunState::Running {
                        "active".to_string()
                    } else {
                        "disconnected".to_string()
                    },
                    external_reachability: "not_tested".to_string(),
                    health_check: if cfg.health_check.is_some() {
                        "configured".to_string()
                    } else {
                        "not_configured".to_string()
                    },
                    grade,
                    detail: if has_err { Some(live.err) } else { None },
                },
                today_traffic_in_bytes: None,
                today_traffic_out_bytes: None,
                cur_conns: None,
                data_source: "frpc_admin_api".to_string(),
            });
        } else {
            out.push(ProxyRuntimeStatusDto {
                name: cfg.name.clone(),
                proxy_type: format!("{:?}", cfg.proxy_type).to_ascii_lowercase(),
                state: ProxyRunState::Unknown,
                err: None,
                local_addr: cfg.local_port.map(|p| format!("{}:{p}", cfg.local_ip)),
                remote_addr: cfg.remote_port.map(|p| format!(":{p}")),
                plugin: None,
                health: ProxyHealthBreakdownDto {
                    registration: "unknown".to_string(),
                    local_service: "unknown".to_string(),
                    tunnel: "unknown".to_string(),
                    external_reachability: "not_tested".to_string(),
                    health_check: if cfg.health_check.is_some() {
                        "configured".to_string()
                    } else {
                        "not_configured".to_string()
                    },
                    grade: ProxyHealthGrade::Unknown,
                    detail: None,
                },
                today_traffic_in_bytes: None,
                today_traffic_out_bytes: None,
                cur_conns: None,
                data_source: "none".to_string(),
            });
        }
    }

    Ok(out)
}

pub async fn trigger_frpc_admin_reload(port: u16, user: &str, password: &str) -> AppResult<()> {
    let url = build_loopback_url(port, "api/reload")?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .no_proxy()
        .build()
        .map_err(|e| AppError::internal().with_source(e))?;

    let resp = client
        .get(url)
        .basic_auth(user, Some(password))
        .send()
        .await
        .map_err(|e| AppError::new(ErrorCode::NetworkError).with_source(e))?;

    if !resp.status().is_success() {
        return Err(
            AppError::new(ErrorCode::InternalError).with_message_key("frp:errors.reloadFailed")
        );
    }
    Ok(())
}
