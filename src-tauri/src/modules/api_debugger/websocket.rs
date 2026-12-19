use std::{
    collections::VecDeque,
    sync::{Arc, Mutex},
    time::Duration,
};

use base64::{engine::general_purpose::STANDARD, Engine};
use futures_util::{SinkExt, StreamExt};
use reqwest::{cookie::CookieStore, header::COOKIE, Url};
use serde::Serialize;
use tokio::sync::{mpsc, watch};
use tokio_tungstenite::{
    connect_async_with_config,
    tungstenite::{
        client::IntoClientRequest, handshake::client::Request as Handshake,
        protocol::WebSocketConfig, Message,
    },
};

use super::{
    cookies::CookieJar,
    http,
    models::{Body, Execution},
    storage::now_ms,
};
use crate::core::error::{AppError, AppResult, ErrorCode};

const MESSAGES: usize = 250;
const MESSAGE_BYTES: usize = 64 * 1024;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WsMessage {
    sequence: u32,
    received_at: i64,
    outgoing: bool,
    kind: &'static str,
    data: String,
}

struct Progress {
    status: &'static str,
    next: u32,
    messages: VecDeque<WsMessage>,
}

#[derive(Serialize)]
pub struct WsSnapshot {
    status: &'static str,
    messages: Vec<WsMessage>,
}

#[derive(Clone)]
pub struct Session {
    progress: Arc<Mutex<Progress>>,
    stop: watch::Sender<bool>,
    messages: mpsc::Sender<Message>,
}

impl Session {
    pub fn active(&self) -> bool {
        !self.stop.is_closed()
    }

    pub fn stop(&self) {
        self.stop.send_replace(true);
    }

    pub fn snapshot(&self, after: u32) -> AppResult<WsSnapshot> {
        let progress = self.progress.lock().map_err(|_| AppError::internal())?;
        Ok(WsSnapshot {
            status: progress.status,
            messages: progress
                .messages
                .iter()
                .filter(|message| message.sequence > after)
                .take(40)
                .cloned()
                .collect(),
        })
    }

    pub fn clear(&self) -> AppResult<()> {
        self.progress
            .lock()
            .map_err(|_| AppError::internal())?
            .messages
            .clear();
        Ok(())
    }

    pub fn send(&self, kind: &str, text: String) -> AppResult<()> {
        if text.len() > MESSAGE_BYTES
            || self
                .progress
                .lock()
                .map_err(|_| AppError::internal())?
                .status
                != "connected"
        {
            return Err(AppError::invalid_argument("api:errors.websocketMessage"));
        }
        let message = match kind {
            "text" => Message::Text(text.into()),
            "json" => {
                serde_json::from_str::<serde_json::Value>(&text)
                    .map_err(|_| AppError::invalid_argument("api:errors.json"))?;
                Message::Text(text.into())
            }
            "binary" => Message::Binary(
                STANDARD
                    .decode(text)
                    .map_err(|_| AppError::invalid_argument("api:errors.websocketMessage"))?
                    .into(),
            ),
            "ping" if text.len() <= 125 => Message::Ping(text.into_bytes().into()),
            "pong" if text.len() <= 125 => Message::Pong(text.into_bytes().into()),
            _ => return Err(AppError::invalid_argument("api:errors.websocketMessage")),
        };
        self.messages
            .try_send(message)
            .map_err(|_| AppError::new(ErrorCode::ResourceBusy))
    }
}

fn status(progress: &Mutex<Progress>, value: &'static str) {
    if let Ok(mut progress) = progress.lock() {
        progress.status = value;
    }
}

fn log(progress: &Mutex<Progress>, message: &Message, outgoing: bool) {
    let (kind, data) = match message {
        Message::Text(text) => ("text", text.to_string()),
        Message::Binary(bytes) => ("binary", STANDARD.encode(bytes)),
        Message::Ping(bytes) => ("ping", STANDARD.encode(bytes)),
        Message::Pong(bytes) => ("pong", STANDARD.encode(bytes)),
        Message::Close(frame) => (
            "close",
            frame
                .as_ref()
                .map(|frame| format!("{} {}", frame.code, frame.reason))
                .unwrap_or_default(),
        ),
        Message::Frame(_) => return,
    };
    if let Ok(mut progress) = progress.lock() {
        progress.next += 1;
        let sequence = progress.next;
        progress.messages.push_back(WsMessage {
            sequence,
            received_at: now_ms(),
            outgoing,
            kind,
            data,
        });
        if progress.messages.len() > MESSAGES {
            progress.messages.pop_front();
        }
    }
}

pub async fn prepare(mut execution: Execution, cookies: &CookieJar) -> AppResult<(Handshake, Url)> {
    let resolver = super::variables::Resolver::new(&execution);
    let resolved = resolver.expand(&execution.request.url)?.0;
    let (scheme, url) = if let Some(url) = resolved.strip_prefix("wss://") {
        ("wss", format!("https://{url}"))
    } else if let Some(url) = resolved.strip_prefix("ws://") {
        ("ws", format!("http://{url}"))
    } else {
        return Err(AppError::invalid_argument("api:errors.websocketUrl"));
    };
    execution.request.url = url;
    execution.request.method = "GET".into();
    execution.request.body = Body::default();
    execution.request.event_stream = false;
    let client = http::make_client(0, None, None)?;
    let (request, _) = http::prepare(&client, &execution, &Default::default()).await?;
    let origin = request.url().clone();
    // Changing a special URL scheme to a non-special scheme is rejected by url::Url.
    let (_, rest) = origin
        .as_str()
        .split_once("://")
        .ok_or_else(|| AppError::invalid_argument("api:errors.websocketUrl"))?;
    let mut handshake = format!("{scheme}://{rest}")
        .into_client_request()
        .map_err(|_| AppError::invalid_argument("api:errors.websocketUrl"))?;
    for (name, value) in request.headers() {
        if !matches!(
            name.as_str(),
            "connection"
                | "upgrade"
                | "sec-websocket-version"
                | "sec-websocket-key"
                | "sec-websocket-extensions"
        ) {
            handshake.headers_mut().append(name, value.clone());
        }
    }
    if !handshake.headers().contains_key(COOKIE) {
        if let Some(cookie) = cookies.cookies(&origin) {
            handshake.headers_mut().insert(COOKIE, cookie);
        }
    }
    Ok((handshake, origin))
}

fn retry_request(template: &Handshake) -> AppResult<Handshake> {
    let mut next = template
        .uri()
        .to_string()
        .into_client_request()
        .map_err(|_| AppError::invalid_argument("api:errors.websocketUrl"))?;
    let key = next.headers().get("sec-websocket-key").cloned();
    *next.headers_mut() = template.headers().clone();
    if let Some(key) = key {
        next.headers_mut().insert("sec-websocket-key", key);
    }
    Ok(next)
}

pub fn spawn(
    handshake: Handshake,
    origin: Url,
    cookies: Arc<CookieJar>,
    reconnects: u32,
) -> Session {
    let progress = Arc::new(Mutex::new(Progress {
        status: "connecting",
        next: 0,
        messages: VecDeque::new(),
    }));
    let (messages, mut outgoing) = mpsc::channel::<Message>(16);
    let (stop, mut stop_request) = watch::channel(false);
    let update = progress.clone();
    tauri::async_runtime::spawn(async move {
        let config = WebSocketConfig::default()
            .max_frame_size(Some(MESSAGE_BYTES))
            .max_message_size(Some(MESSAGE_BYTES));
        let mut failed = false;
        'attempts: for attempt in 0..=reconnects.min(5) {
            if *stop_request.borrow() {
                break;
            }
            if attempt > 0 {
                status(&update, "reconnecting");
                tokio::select! {
                    _ = stop_request.changed() => break,
                    _ = tokio::time::sleep(Duration::from_secs(u64::from(attempt))) => {}
                }
            }
            let Ok(request) = retry_request(&handshake) else {
                failed = true;
                break;
            };
            let connection = tokio::select! {
                _ = stop_request.changed() => break,
                result = tokio::time::timeout(Duration::from_secs(15), connect_async_with_config(request, Some(config), false)) => result,
            };
            let Ok(Ok((mut socket, response))) = connection else {
                failed = true;
                continue;
            };
            cookies.set_cookies(
                &mut response
                    .headers()
                    .get_all(reqwest::header::SET_COOKIE)
                    .iter(),
                &origin,
            );
            status(&update, "connected");
            failed = false;
            loop {
                tokio::select! {
                    _ = stop_request.changed() => {
                        let _ = tokio::time::timeout(Duration::from_secs(2), socket.close(None)).await;
                        break 'attempts;
                    }
                    message = outgoing.recv() => {
                        let Some(message) = message else { break 'attempts; };
                        let sent = tokio::time::timeout(Duration::from_secs(5), socket.send(message.clone())).await;
                        if !matches!(sent, Ok(Ok(()))) { failed = true; break; }
                        log(&update, &message, true);
                    }
                    message = socket.next() => {
                        match message {
                            Some(Ok(message)) => {
                                log(&update, &message, false);
                                if message.is_close() {
                                    let _ = tokio::time::timeout(Duration::from_secs(2), socket.flush()).await;
                                    break 'attempts;
                                }
                                if message.is_ping() {
                                    let flushed = tokio::time::timeout(Duration::from_secs(5), socket.flush()).await;
                                    if !matches!(flushed, Ok(Ok(()))) { failed = true; break; }
                                }
                            }
                            _ => { failed = true; break; }
                        }
                    }
                }
            }
            while outgoing.try_recv().is_ok() {}
        }
        status(
            &update,
            if failed && !*stop_request.borrow() {
                "failed"
            } else {
                "disconnected"
            },
        );
    });
    Session {
        progress,
        stop,
        messages,
    }
}
