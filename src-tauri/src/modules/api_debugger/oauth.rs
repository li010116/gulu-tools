use std::{net::IpAddr, time::Duration};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::{rngs::OsRng, RngCore};
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
};

use super::{
    http,
    storage::now_ms,
    variables::{read_secret, update_secret, valid_id},
};
use crate::{
    core::error::{AppError, AppResult, ErrorCode},
    platform::windows::dialog::open_browser,
};

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct OAuthConfig {
    pub authorization_url: String,
    pub token_url: String,
    pub client_id: String,
    pub scope: String,
    pub expires_at: Option<i64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OAuthResult {
    expires_at: Option<i64>,
    refreshable: bool,
}

#[derive(Deserialize)]
struct Token {
    access_token: String,
    token_type: String,
    refresh_token: Option<String>,
    expires_in: Option<u32>,
}

#[derive(Deserialize, Serialize)]
struct Refresh {
    endpoint: String,
    client: String,
    token: String,
}

fn invalid() -> AppError {
    AppError::invalid_argument("api:errors.oauth")
}

fn endpoint(input: &str) -> AppResult<Url> {
    let url = http::parse_url(input)?;
    let loopback = url.host_str().is_some_and(|host| {
        host.trim_matches(['[', ']'])
            .parse::<IpAddr>()
            .is_ok_and(|ip| ip.is_loopback())
    });
    if (url.scheme() != "https" && !loopback)
        || url.fragment().is_some()
        || url.as_str().len() > 4096
    {
        return Err(invalid());
    }
    Ok(url)
}

pub fn public_endpoint(value: &str) -> String {
    endpoint(value)
        .ok()
        .filter(|url| url.query().is_none())
        .map_or_else(String::new, |url| url.to_string())
}

fn nonce() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

async fn request_target(socket: &mut TcpStream) -> Option<String> {
    let mut buffer = Vec::new();
    let mut chunk = [0u8; 1024];
    while buffer.len() <= 8192 && !buffer.windows(4).any(|part| part == b"\r\n\r\n") {
        let read = socket.read(&mut chunk).await.ok()?;
        if read == 0 {
            return None;
        }
        buffer.extend_from_slice(&chunk[..read]);
    }
    if buffer.len() > 8192 {
        return None;
    }
    let request = std::str::from_utf8(buffer.split(|b| *b == b'\r').next()?).ok()?;
    let mut parts = request.split_ascii_whitespace();
    if parts.next()? != "GET" {
        return None;
    }
    let target = parts.next()?;
    target.starts_with('/').then(|| target.to_owned())
}

async fn callback(listener: TcpListener, state: &str, message: &str) -> AppResult<String> {
    loop {
        let (mut socket, source) = listener.accept().await.map_err(http::file_error)?;
        if !source.ip().is_loopback() {
            continue;
        }
        let Ok(Some(target)) =
            tokio::time::timeout(Duration::from_secs(2), request_target(&mut socket)).await
        else {
            continue;
        };
        let url = Url::parse(&format!("http://127.0.0.1{target}")).map_err(|_| invalid())?;
        if url.path() != "/oauth/callback" {
            continue;
        }
        let mut values = url.query_pairs();
        if !values.any(|(key, value)| key == "state" && value == state) {
            continue;
        }
        let code = url
            .query_pairs()
            .find(|(key, _)| key == "code")
            .map(|(_, value)| value.into_owned());
        let response = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{message}", message.len()
        );
        let _ = tokio::time::timeout(
            Duration::from_secs(2),
            socket.write_all(response.as_bytes()),
        )
        .await;
        return code.filter(|code| !code.is_empty()).ok_or_else(invalid);
    }
}

async fn exchange(client: &Client, endpoint: Url, form: &[(&str, &str)]) -> AppResult<Token> {
    let mut response =
        client.post(endpoint).form(form).send().await.map_err(|_| {
            AppError::new(ErrorCode::NetworkError).with_message_key("api:errors.oauth")
        })?;
    if !response.status().is_success() {
        return Err(invalid());
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| invalid())? {
        if body.len() + chunk.len() > 64 * 1024 {
            return Err(invalid());
        }
        body.extend_from_slice(&chunk);
    }
    let token: Token = serde_json::from_slice(&body).map_err(|_| invalid())?;
    if !token.token_type.eq_ignore_ascii_case("bearer") || token.access_token.is_empty() {
        return Err(invalid());
    }
    Ok(token)
}

pub async fn execute(
    config: OAuthConfig,
    id: String,
    refresh: bool,
    completion_message: String,
) -> AppResult<OAuthResult> {
    if !valid_id(&id)
        || id.len() > 80
        || config.client_id.is_empty()
        || config.client_id.len() > 512
        || config.scope.len() > 1024
        || completion_message.len() > 1000
    {
        return Err(invalid());
    }
    let token_url = endpoint(&config.token_url)?;
    if token_url.query().is_some() {
        return Err(invalid());
    }
    let refresh_id = format!("{id}-refresh");
    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| invalid())?;
    let token = if refresh {
        let previous: Refresh =
            serde_json::from_str(&read_secret(&refresh_id)?).map_err(|_| invalid())?;
        if previous.endpoint != token_url.as_str() || previous.client != config.client_id {
            return Err(invalid());
        }
        exchange(
            &client,
            token_url.clone(),
            &[
                ("grant_type", "refresh_token"),
                ("refresh_token", &previous.token),
                ("client_id", &config.client_id),
            ],
        )
        .await?
    } else {
        let mut authorize = endpoint(&config.authorization_url)?;
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .await
            .map_err(http::file_error)?;
        let port = listener.local_addr().map_err(http::file_error)?.port();
        let redirect = format!("http://127.0.0.1:{port}/oauth/callback");
        let state = nonce();
        let verifier = nonce();
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        let extras: Vec<_> = authorize
            .query_pairs()
            .into_owned()
            .filter(|(key, _)| {
                !matches!(
                    key.as_str(),
                    "redirect_uri"
                        | "state"
                        | "response_type"
                        | "client_id"
                        | "code_challenge"
                        | "code_challenge_method"
                        | "scope"
                )
            })
            .collect();
        authorize
            .query_pairs_mut()
            .clear()
            .extend_pairs(extras)
            .extend_pairs([
                ("response_type", "code"),
                ("client_id", &config.client_id),
                ("redirect_uri", &redirect),
                ("state", &state),
                ("code_challenge", &challenge),
                ("code_challenge_method", "S256"),
                ("scope", &config.scope),
            ]);
        open_browser(&authorize)?;
        let code = callback(listener, &state, &completion_message).await?;
        exchange(
            &client,
            token_url.clone(),
            &[
                ("grant_type", "authorization_code"),
                ("code", &code),
                ("client_id", &config.client_id),
                ("redirect_uri", &redirect),
                ("code_verifier", &verifier),
            ],
        )
        .await?
    };
    let refreshable = token.refresh_token.is_some() || refresh;
    if let Some(value) = token.refresh_token {
        let value = serde_json::to_string(&Refresh {
            token: value,
            endpoint: token_url.to_string(),
            client: config.client_id,
        })
        .map_err(|_| invalid())?;
        update_secret(&refresh_id, Some(&value))?;
    } else if !refresh {
        update_secret(&refresh_id, None)?;
    }
    update_secret(&id, Some(&token.access_token))?;
    Ok(OAuthResult {
        expires_at: token
            .expires_in
            .map(|seconds| now_ms() + i64::from(seconds) * 1000),
        refreshable,
    })
}
