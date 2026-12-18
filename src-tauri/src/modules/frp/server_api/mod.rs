use std::net::Ipv6Addr;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::{Client, Url};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use tokio::task::JoinSet;

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::platform::windows::frp_credentials::CredentialKind;

use super::dto::{FrpsDashboardSnapshotDto, FrpsProxyDto};
use super::models::{DashboardConnectionConfig, StoredCredentialMeta};
use super::supervisor::FrpSupervisor;

const PROXY_TYPES: [&str; 8] = [
    "tcp", "udp", "http", "https", "tcpmux", "stcp", "sudp", "xtcp",
];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServerInfo {
    version: String,
    #[serde(alias = "total_traffic_in")]
    total_traffic_in: Option<u64>,
    #[serde(alias = "total_traffic_out")]
    total_traffic_out: Option<u64>,
    #[serde(alias = "cur_conns")]
    cur_conns: Option<u64>,
    #[serde(alias = "client_counts")]
    client_counts: Option<u64>,
}

#[derive(Deserialize)]
struct ProxyList {
    proxies: Vec<ProxyItem>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProxyItem {
    name: String,
    #[serde(default)]
    status: String,
    conf: Option<ProxyConfig>,
    #[serde(alias = "today_traffic_in")]
    today_traffic_in: Option<u64>,
    #[serde(alias = "today_traffic_out")]
    today_traffic_out: Option<u64>,
    #[serde(alias = "cur_conns")]
    cur_conns: Option<u64>,
}

#[derive(Deserialize)]
struct ProxyConfig {
    #[serde(rename = "remotePort", alias = "remote_port")]
    remote_port: Option<u16>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyTraffic {
    name: String,
    #[serde(alias = "traffic_in")]
    traffic_in: Vec<u64>,
    #[serde(alias = "traffic_out")]
    traffic_out: Vec<u64>,
}

fn invalid_response() -> AppError {
    AppError::new(ErrorCode::NetworkError).with_message_key("frp:dashboard.invalidResponse")
}

fn invalid_address() -> AppError {
    AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:dashboard.invalidAddress")
}

fn endpoint(dash: &DashboardConnectionConfig) -> AppResult<Url> {
    let addr = dash.addr.trim();
    if !dash.enabled
        || dash.port == 0
        || addr.is_empty()
        || addr.len() > 253
        || addr.contains(['/', '\\', '@', '?', '#', '%'])
        || addr.chars().any(|c| c.is_whitespace() || c.is_control())
        || dash.username.contains(':')
        || dash.username.chars().any(char::is_control)
    {
        return Err(invalid_address());
    }
    let host = if addr.contains(':') {
        let raw = addr
            .strip_prefix('[')
            .and_then(|s| s.strip_suffix(']'))
            .unwrap_or(addr);
        format!(
            "[{}]",
            raw.parse::<Ipv6Addr>().map_err(|_| invalid_address())?
        )
    } else {
        addr.to_owned()
    };
    let scheme = if dash.use_tls { "https" } else { "http" };
    Url::parse(&format!("{scheme}://{host}:{}/api/", dash.port)).map_err(|_| invalid_address())
}

fn credential_error() -> AppError {
    AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:dashboard.credentialError")
}

pub struct DashboardClient {
    http: Client,
    base: Url,
    username: String,
    password: Option<String>,
}

impl DashboardClient {
    pub fn new(dash: &DashboardConnectionConfig, sup: &FrpSupervisor) -> AppResult<Self> {
        let base = endpoint(dash)?;
        let username = dash.username.trim().to_owned();
        let password = if let Some(id) = &dash.password_cred_id {
            let meta = sup
                .db()
                .list_credentials()?
                .into_iter()
                .find(|row| row.id == *id)
                .and_then(|row| {
                    serde_json::from_str::<StoredCredentialMeta>(&row.payload_json).ok()
                });
            if username.is_empty()
                || !meta.is_some_and(|m| m.id == *id && m.kind == CredentialKind::DashboardPassword)
            {
                return Err(credential_error());
            }
            Some(sup.creds().read_secret(id)?.ok_or_else(credential_error)?)
        } else {
            None
        };

        let mut builder = Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_millis(u64::from(
                dash.timeout_ms.clamp(1000, 15000),
            )));
        if dash.use_tls {
            if let Some(file) = dash
                .ca_cert_file
                .as_deref()
                .filter(|s| !s.trim().is_empty())
            {
                let path = Path::new(file);
                let bad_cert = || {
                    AppError::new(ErrorCode::InvalidArgument)
                        .with_message_key("frp:dashboard.certificate")
                };
                if !path.is_absolute()
                    || file.starts_with("\\\\")
                    || file.starts_with("//")
                    || !path.extension().and_then(|e| e.to_str()).is_some_and(|e| {
                        matches!(e.to_ascii_lowercase().as_str(), "pem" | "crt" | "cer")
                    })
                    || !path
                        .metadata()
                        .is_ok_and(|m| m.is_file() && m.len() <= 1024 * 1024)
                {
                    return Err(bad_cert());
                }
                let pem = std::fs::read(path).map_err(|_| bad_cert())?;
                builder = builder.add_root_certificate(
                    reqwest::Certificate::from_pem(&pem).map_err(|_| bad_cert())?,
                );
            }
        }
        let http = builder.build().map_err(|_| AppError::internal())?;
        Ok(Self {
            http,
            base,
            username,
            password,
        })
    }

    fn request(&self, segments: &[&str]) -> AppResult<reqwest::RequestBuilder> {
        let mut url = self.base.clone();
        url.path_segments_mut()
            .map_err(|_| invalid_address())?
            .pop_if_empty()
            .extend(segments);
        let mut req = self.http.get(url);
        if !self.username.is_empty() {
            req = req.basic_auth(&self.username, self.password.as_deref());
        }
        Ok(req)
    }

    async fn info(&self) -> AppResult<ServerInfo> {
        let info: ServerInfo = read_json(self.request(&["serverinfo"])?).await?;
        if info.version.trim().is_empty()
            || info.version.len() > 128
            || [
                info.client_counts,
                info.cur_conns,
                info.total_traffic_in,
                info.total_traffic_out,
            ]
            .iter()
            .all(Option::is_none)
        {
            return Err(invalid_response());
        }
        Ok(info)
    }

    pub async fn test(&self) -> AppResult<String> {
        Ok(self.info().await?.version)
    }

    pub async fn traffic(&self, name: &str) -> AppResult<ProxyTraffic> {
        if name.is_empty()
            || name.len() > 512
            || matches!(name, "." | "..")
            || name.contains(['/', '\\'])
            || name.chars().any(char::is_control)
        {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }
        let data: ProxyTraffic = read_json(self.request(&["traffic", name])?).await?;
        if data.name != name
            || data.traffic_in.is_empty()
            || data.traffic_in.len() != data.traffic_out.len()
            || data.traffic_in.len() > 366
        {
            return Err(invalid_response());
        }
        Ok(data)
    }

    pub async fn snapshot(&self, server_id: String) -> AppResult<FrpsDashboardSnapshotDto> {
        let info = self.info().await?;
        // Timestamp the counters before fetching the slower per-type proxy lists.
        let fetched_at_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64;
        let mut pending = JoinSet::new();
        for kind in PROXY_TYPES {
            let req = self.request(&["proxy", kind])?;
            pending.spawn(async move { (kind, read_json::<ProxyList>(req).await) });
        }
        let mut proxies = Vec::new();
        let mut missing_types = Vec::new();
        while let Some(result) = pending.join_next().await {
            let (kind, response) = result.map_err(|_| AppError::internal())?;
            let Ok(list) = response else {
                missing_types.push(kind.to_owned());
                continue;
            };
            proxies.extend(list.proxies.into_iter().map(|item| FrpsProxyDto {
                name: item.name,
                proxy_type: kind.to_owned(),
                status: item.status.to_ascii_lowercase(),
                remote_port: item.conf.and_then(|c| c.remote_port).filter(|p| *p > 0),
                today_traffic_in: item.today_traffic_in,
                today_traffic_out: item.today_traffic_out,
                cur_conns: item.cur_conns,
            }));
        }
        proxies.sort_by(|a, b| a.name.cmp(&b.name).then(a.proxy_type.cmp(&b.proxy_type)));
        missing_types.sort();
        Ok(FrpsDashboardSnapshotDto {
            server_id,
            version: Some(info.version),
            client_counts: info.client_counts,
            total_traffic_in: info.total_traffic_in,
            total_traffic_out: info.total_traffic_out,
            cur_conns: info.cur_conns,
            missing_types,
            proxies,
            fetched_at_ms,
        })
    }
}

fn request_error(err: reqwest::Error) -> AppError {
    if err.is_timeout() {
        AppError::new(ErrorCode::Timeout).with_message_key("frp:dashboard.timeout")
    } else {
        AppError::new(ErrorCode::NetworkError).with_message_key("frp:dashboard.unreachable")
    }
}

async fn read_json<T: DeserializeOwned>(req: reqwest::RequestBuilder) -> AppResult<T> {
    let mut resp = req.send().await.map_err(request_error)?;
    let status = resp.status();
    if matches!(status.as_u16(), 401 | 403) {
        return Err(
            AppError::new(ErrorCode::NetworkError).with_message_key("frp:dashboard.authFailed")
        );
    }
    if !status.is_success() {
        return Err(AppError::new(ErrorCode::NetworkError)
            .with_message_key("frp:dashboard.httpError")
            .with_params(serde_json::json!({"status":status.as_u16()})));
    }
    let mut body = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(request_error)? {
        if body.len() + chunk.len() > 4 * 1024 * 1024 {
            return Err(invalid_response());
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| invalid_response())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    #[test]
    fn dashboard_hosts_are_not_urls() -> AppResult<()> {
        let mut dash = DashboardConnectionConfig {
            enabled: true,
            addr: "::1".to_string(),
            port: 7500,
            use_tls: true,
            ..Default::default()
        };
        assert_eq!(endpoint(&dash)?.as_str(), "https://[::1]:7500/api/");
        for bad in [
            "",
            "https://example.org",
            "user@host",
            "example.org:8080",
            "a/b",
            "host#part",
            "host?query",
        ] {
            dash.addr = bad.to_string();
            assert!(endpoint(&dash).is_err());
        }
        Ok(())
    }

    #[test]
    fn supported_response_shapes_preserve_zero_and_missing_fields() -> Result<(), serde_json::Error>
    {
        let legacy: ServerInfo =
            serde_json::from_str(r#"{"version":"old","cur_conns":3,"total_traffic_in":0}"#)?;
        assert_eq!(legacy.cur_conns, Some(3));
        assert_eq!(legacy.total_traffic_in, Some(0));
        assert_eq!(legacy.total_traffic_out, None);
        let list: ProxyList = serde_json::from_str(
            r#"{"proxies":[{"name":"offline","conf":null,"status":"offline","today_traffic_out":12}]}"#,
        )?;
        assert_eq!(list.proxies[0].today_traffic_out, Some(12));
        assert_eq!(list.proxies[0].cur_conns, None);
        assert!(serde_json::from_str::<ProxyList>("{}").is_err());
        Ok(())
    }

    #[tokio::test]
    async fn dashboard_requests_handle_auth_partial_lists_and_daily_traffic(
    ) -> Result<(), Box<dyn std::error::Error>> {
        let listener = TcpListener::bind("127.0.0.1:0")?;
        let base = Url::parse(&format!("http://{}/api/", listener.local_addr()?))?;
        let client = DashboardClient {
            http: Client::builder()
                .no_proxy()
                .timeout(Duration::from_secs(4))
                .build()?,
            base,
            username: String::new(),
            password: None,
        };
        let server = std::thread::spawn(move || -> std::io::Result<()> {
            for index in 0..12 {
                let (mut socket, _) = listener.accept()?;
                let mut reader = BufReader::new(&socket);
                let mut first = String::new();
                reader.read_line(&mut first)?;
                for line in reader.lines() {
                    if line?.is_empty() {
                        break;
                    }
                }
                let path = first.split_whitespace().nth(1).unwrap_or_default();
                let (status, body) = match path {
                    "/api/serverinfo" if index == 0 => ("401 Unauthorized", "private response"),
                    "/api/serverinfo" if index == 1 => ("200 OK", r#"{"version":"wrong-service"}"#),
                    "/api/serverinfo" => (
                        "200 OK",
                        r#"{"version":"test","clientCounts":2,"curConns":3,"totalTrafficIn":12345,"totalTrafficOut":0}"#,
                    ),
                    "/api/proxy/tcp" => (
                        "200 OK",
                        r#"{"proxies":[{"name":"web","conf":{"remotePort":8080},"todayTrafficIn":44,"todayTrafficOut":19,"curConns":1,"status":"online"}]}"#,
                    ),
                    "/api/proxy/udp" => ("503 Unavailable", ""),
                    "/api/traffic/web" => (
                        "200 OK",
                        r#"{"name":"web","trafficIn":[44,90],"trafficOut":[19,50]}"#,
                    ),
                    _ => ("200 OK", r#"{"proxies":[]}"#),
                };
                write!(
                    socket,
                    "HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
                    body.len()
                )?;
            }
            Ok(())
        });
        assert!(
            matches!(client.test().await,Err(err) if err.message_key=="frp:dashboard.authFailed")
        );
        assert!(
            matches!(client.test().await,Err(err) if err.message_key=="frp:dashboard.invalidResponse")
        );
        let snap = client.snapshot("local".into()).await?;
        assert_eq!(snap.client_counts, Some(2));
        assert_eq!(snap.cur_conns, Some(3));
        assert_eq!(snap.total_traffic_in, Some(12345));
        assert_eq!(snap.total_traffic_out, Some(0));
        assert_eq!(snap.missing_types, ["udp"]);
        assert_eq!(snap.proxies.len(), 1);
        assert_eq!(snap.proxies[0].remote_port, Some(8080));
        assert_eq!(snap.proxies[0].today_traffic_in, Some(44));
        assert_eq!(snap.proxies[0].today_traffic_out, Some(19));
        assert!(client.traffic("../serverinfo").await.is_err());
        let days = client.traffic("web").await?;
        assert_eq!(days.traffic_in, [44, 90]);
        assert_eq!(days.traffic_out, [19, 50]);
        server.join().map_err(|_| "test server thread failed")??;
        Ok(())
    }
}
