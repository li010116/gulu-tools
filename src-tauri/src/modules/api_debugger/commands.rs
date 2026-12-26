use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::sync::{Arc, Mutex};

use base64::{engine::general_purpose::STANDARD, Engine};
use tauri::{Manager, State, WebviewWindow};
use tempfile::NamedTempFile;
use tokio::sync::oneshot;

use super::cookies::{CookieInfo, CookieKey};
use super::http;
use super::models::{
    Attachment, Execution, HistoryItem, HistoryQuery, Preferences, Response, Workspace,
};
use super::oauth::{self, OAuthConfig, OAuthResult};
use super::runner::{self, RunOptions, RunSnapshot, Runner};
use super::storage;
use super::variables::{update_secret, valid_id};
use super::websocket;
use super::{ApiDebuggerState, CachedResponse};
use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::platform::windows::{clipboard, dialog};

fn main_only(window: &WebviewWindow) -> AppResult<()> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err(AppError::new(ErrorCode::PermissionDenied))
    }
}

fn lock<T>(mutex: &Mutex<T>) -> AppResult<std::sync::MutexGuard<'_, T>> {
    mutex.lock().map_err(|_| AppError::internal())
}

#[tauri::command]
pub async fn api_oauth_exchange(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    config: OAuthConfig,
    id: String,
    refresh: bool,
    completion_message: String,
) -> AppResult<OAuthResult> {
    main_only(&window)?;
    let (send, mut cancel) = oneshot::channel();
    {
        let mut active = lock(&state.oauth)?;
        if active.is_some() {
            return Err(AppError::new(ErrorCode::ResourceBusy));
        }
        *active = Some(send);
    }
    let result = tokio::select! {
        biased;
        _ = &mut cancel => Err(AppError::new(ErrorCode::Cancelled)),
        result = tokio::time::timeout(std::time::Duration::from_secs(180), oauth::execute(config, id, refresh, completion_message)) => {
            result.unwrap_or_else(|_| Err(AppError::new(ErrorCode::Timeout).with_message_key("api:errors.oauth")))
        }
    };
    *lock(&state.oauth)? = None;
    result
}

#[tauri::command]
pub async fn api_oauth_cancel(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
) -> AppResult<()> {
    main_only(&window)?;
    if let Some(cancel) = lock(&state.oauth)?.take() {
        let _ = cancel.send(());
    }
    Ok(())
}

#[tauri::command]
pub async fn api_runner_start(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    options: RunOptions,
) -> AppResult<()> {
    main_only(&window)?;
    let mut run = lock(&state.runner)?;
    if run.as_ref().is_some_and(Runner::active) {
        return Err(AppError::new(ErrorCode::ResourceBusy));
    }
    *run = Some(runner::spawn(window, options)?);
    Ok(())
}

#[tauri::command]
pub async fn api_runner_status(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
) -> AppResult<Option<RunSnapshot>> {
    main_only(&window)?;
    lock(&state.runner)?
        .as_ref()
        .map(Runner::snapshot)
        .transpose()
}

#[tauri::command]
pub async fn api_runner_control(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    action: String,
) -> AppResult<()> {
    main_only(&window)?;
    lock(&state.runner)?
        .as_ref()
        .filter(|run| run.active())
        .ok_or_else(|| AppError::new(ErrorCode::NotFound))?
        .control(&action)
}

pub(crate) fn search_names(window: &WebviewWindow) -> AppResult<Vec<(String, String, String)>> {
    let data = storage::get_workspace(&database(window)?)?;
    let mut names = Vec::new();
    for c in data.collections {
        names.push((c.name, "".into(), format!("/api?collection={}", c.id)))
    }
    for s in data.saved {
        let r = s.request;
        let origin = reqwest::Url::parse(&r.url)
            .ok()
            .filter(|u| matches!(u.scheme(), "http" | "https"))
            .map(|u| u.origin().ascii_serialization())
            .unwrap_or_default();
        names.push((
            r.name,
            format!("{} {}", r.method, origin),
            format!("/api?request={}", s.id),
        ));
    }
    Ok(names)
}
fn database(window: &WebviewWindow) -> AppResult<rusqlite::Connection> {
    let path = window
        .path()
        .app_data_dir()
        .map_err(|_| AppError::new(ErrorCode::StorageError))?
        .join("api-debugger");
    std::fs::create_dir_all(&path).map_err(http::file_error)?;
    storage::open(&path.join("workspace.sqlite3"))
}

fn preferences(window: &WebviewWindow) -> Preferences {
    let config = window
        .try_state::<crate::core::settings::SettingsManagerState>()
        .and_then(|state| state.snapshot(None).ok())
        .and_then(|mut snapshot| snapshot.module_settings.remove("api"))
        .unwrap_or_default();
    let defaults = Preferences::default();
    let number = |key: &str, default: u32| {
        config
            .get(key)
            .and_then(serde_json::Value::as_u64)
            .and_then(|value| u32::try_from(value).ok())
            .unwrap_or(default)
    };
    let flag = |key: &str| {
        config
            .get(key)
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(false)
    };
    Preferences {
        private_history: flag("privateHistory"),
        history_days: number("historyDays", defaults.history_days),
        history_limit: number("historyLimit", defaults.history_limit),
        history_megabytes: number("historyMegabytes", defaults.history_megabytes),
        history_body: flag("historyBody"),
        history_body_kib: number("historyBodyKib", defaults.history_body_kib),
    }
}

#[tauri::command]
pub async fn api_workspace(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
) -> AppResult<Workspace> {
    main_only(&window)?;
    let _guard = lock(&state.workspace_io)?;
    storage::get_workspace(&database(&window)?)
}

#[tauri::command]
pub async fn api_save_workspace(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    workspace: Workspace,
) -> AppResult<()> {
    main_only(&window)?;
    let _guard = lock(&state.workspace_io)?;
    storage::put_workspace(&database(&window)?, workspace)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPage {
    items: Vec<HistoryItem>,
    has_more: bool,
}

#[tauri::command]
pub async fn api_history(window: WebviewWindow, query: HistoryQuery) -> AppResult<HistoryPage> {
    main_only(&window)?;
    let conn = database(&window)?;
    storage::prune(&conn, &preferences(&window))?;
    let mut items = storage::history(&conn, query)?;
    let has_more = items.len() > storage::PAGE_SIZE as usize;
    items.truncate(storage::PAGE_SIZE as usize);
    Ok(HistoryPage { items, has_more })
}

#[tauri::command]
pub async fn api_change_history(
    window: WebviewWindow,
    ids: Vec<String>,
    favorite: Option<bool>,
    clear: bool,
) -> AppResult<()> {
    main_only(&window)?;
    storage::change_history(&mut database(&window)?, &ids, favorite, clear)
}

#[tauri::command]
pub async fn api_update_secret(
    window: WebviewWindow,
    id: String,
    value: Option<String>,
) -> AppResult<()> {
    main_only(&window)?;
    update_secret(&id, value.as_deref())
}

#[tauri::command]
pub async fn api_clipboard(
    window: WebviewWindow,
    value: Option<String>,
) -> AppResult<Option<String>> {
    main_only(&window)?;
    if let Some(value) = value {
        if value.len() > 8 * 1024 * 1024 || value.contains('\0') {
            return Err(AppError::invalid_argument("api:errors.limit"));
        }
        window
            .state::<crate::modules::clipboard::ClipboardModuleState>()
            .copy_private_text(value)?;
        Ok(None)
    } else {
        Ok(clipboard::win32_io::read_clipboard_snapshot()?.plain_text)
    }
}

#[tauri::command]
pub async fn api_pick_upload(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    title: String,
) -> AppResult<Option<Attachment>> {
    main_only(&window)?;
    if !valid_id(&id) || title.len() > 200 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let Some(path) = dialog::pick_open_file_multi_dialog(&title, &[("*.*", "*.*")], "") else {
        return Ok(None);
    };
    let (attachment, file) = open_attachment(&path, id)?;
    let mut runtime = lock(&state.runtime)?;
    if runtime.uploads.len() >= 128 {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    runtime.uploads.insert(attachment.id.clone(), file);
    Ok(Some(attachment))
}

fn open_attachment(path: &std::path::Path, id: String) -> AppResult<(Attachment, Arc<File>)> {
    let file = File::open(path).map_err(http::file_error)?;
    if !file.metadata().map_err(http::file_error)?.is_file() {
        return Err(AppError::invalid_argument("api:errors.attachment"));
    }
    let name = path
        .file_name()
        .and_then(|part| part.to_str())
        .ok_or_else(|| AppError::invalid_argument("api:errors.attachment"))?;
    Ok((
        Attachment {
            id,
            name: name.to_string(),
            field: "file".to_string(),
        },
        Arc::new(file),
    ))
}

fn dropped(state: &ApiDebuggerState) -> AppResult<Vec<std::path::PathBuf>> {
    Ok(lock(&state.drops)?
        .take()
        .filter(|(time, _)| time.elapsed().as_secs() < 8)
        .map_or_else(Vec::new, |(_, paths)| paths))
}

#[tauri::command]
pub async fn api_dropped_uploads(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    limit: u32,
) -> AppResult<Vec<Attachment>> {
    main_only(&window)?;
    let additions = dropped(&state)?
        .into_iter()
        .take(limit.min(16) as usize)
        .map(|path| open_attachment(&path, format!("{:032x}", rand::random::<u128>())))
        .collect::<AppResult<Vec<_>>>()?;
    let mut runtime = lock(&state.runtime)?;
    if runtime.uploads.len() + additions.len() > 128 {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    Ok(additions
        .into_iter()
        .map(|(attachment, file)| {
            runtime.uploads.insert(attachment.id.clone(), file);
            attachment
        })
        .collect())
}

#[tauri::command]
pub async fn api_dropped_import(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
) -> AppResult<Option<String>> {
    main_only(&window)?;
    let Some(path) = dropped(&state)?.into_iter().next() else {
        return Ok(None);
    };
    read_import_file(&path).map(Some)
}

#[tauri::command]
pub async fn api_yaml_to_json(window: WebviewWindow, source: String) -> AppResult<String> {
    main_only(&window)?;
    if source.len() > 2 * 1024 * 1024 {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    let document: serde_json::Value = serde_yaml_ng::from_str(&source)
        .map_err(|_| AppError::invalid_argument("api:errors.import"))?;
    if !document
        .get("openapi")
        .and_then(serde_json::Value::as_str)
        .is_some_and(|version| version.starts_with("3."))
    {
        return Err(AppError::invalid_argument("api:errors.import"));
    }
    let output = serde_json::to_string(&document)
        .map_err(|_| AppError::invalid_argument("api:errors.import"))?;
    if output.len() > 8 * 1024 * 1024 {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    Ok(output)
}

#[tauri::command]
pub async fn api_file_text(
    window: WebviewWindow,
    contents: Option<String>,
    title: String,
) -> AppResult<Option<String>> {
    main_only(&window)?;
    if title.len() > 200 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    if let Some(contents) = contents {
        if contents.len() > 8 * 1024 * 1024 {
            return Err(AppError::invalid_argument("api:errors.limit"));
        }
        if let Some(path) = dialog::pick_save_json_dialog(&title, "api-workspace.json") {
            std::fs::write(path, contents).map_err(http::file_error)?;
        }
        Ok(None)
    } else {
        let filters = [
            ("JSON", "*.json"),
            ("OpenAPI YAML", "*.yaml;*.yml"),
            ("All Files", "*.*"),
        ];
        let Some(path) = dialog::pick_open_file_multi_dialog(&title, &filters, "json") else {
            return Ok(None);
        };
        read_import_file(&path).map(Some)
    }
}

fn read_import_file(path: &std::path::Path) -> AppResult<String> {
    let mut output = String::new();
    let file = File::open(path).map_err(http::file_error)?;
    if !file.metadata().map_err(http::file_error)?.is_file() {
        return Err(AppError::invalid_argument("api:errors.attachment"));
    }
    file.take(8 * 1024 * 1024 + 1)
        .read_to_string(&mut output)
        .map_err(http::file_error)?;
    if output.len() > 8 * 1024 * 1024 {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    Ok(output)
}

#[tauri::command]
pub async fn api_preview_request(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    execution: Execution,
) -> AppResult<http::RequestPreview> {
    main_only(&window)?;
    let files = lock(&state.runtime)?.uploads.clone();
    let client = http::make_client(0, None, None)?;
    http::preview(&client, &execution, &files, &state.cookies).await
}

#[tauri::command]
pub async fn api_send(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    execution: Execution,
    record_history: Option<bool>,
) -> AppResult<Response> {
    main_only(&window)?;
    if !valid_id(&id) {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let temp = Arc::new(NamedTempFile::new().map_err(http::file_error)?);
    let write_handle = temp.reopen().map_err(http::file_error)?;
    let progress = Arc::new(Mutex::new(None));
    let (client, files, mut cancel) = {
        let mut runtime = lock(&state.runtime)?;
        if runtime.active.len() >= 8 || runtime.responses.contains_key(&id) {
            return Err(AppError::new(ErrorCode::ResourceBusy));
        }
        let redirects = execution.request.redirects.min(10);
        let files = runtime.uploads.clone();
        let client = if execution.request.network == super::models::NetworkOptions::default() {
            if let Some(client) = runtime.clients.get(&redirects) {
                client.clone()
            } else {
                let client = http::make_client(redirects, Some(state.cookies.clone()), None)?;
                runtime.clients.insert(redirects, client.clone());
                client
            }
        } else {
            http::make_client(
                redirects,
                Some(state.cookies.clone()),
                Some((&execution, &files)),
            )?
        };
        let (send, cancel) = oneshot::channel();
        runtime.active.insert(id.clone(), Some(send));
        runtime.responses.insert(
            id.clone(),
            CachedResponse {
                file: temp.clone(),
                progress: progress.clone(),
            },
        );
        (client, files, cancel)
    };
    let started = std::time::Instant::now();
    let mut result = tokio::select! {
        biased;
        _ = &mut cancel => Err(AppError::new(ErrorCode::Cancelled)),
        result = async {
            let (request, headers) = http::prepare(&client, &execution, &files).await?;
            http::send(client, request, headers, id.clone(), write_handle, progress.clone()).await
        } => result,
    };
    if let (Ok(info), Ok(body)) = (&mut result, temp.reopen()) {
        let (checks, extracted) = super::assertions::evaluate(
            info,
            body,
            &execution.request.assertions,
            &execution.request.extractions,
        );
        info.checks = checks;
        info.extracted = extracted;
        *lock(&progress)? = Some(info.clone());
    }
    {
        let mut runtime = lock(&state.runtime)?;
        runtime.active.remove(&id);
        if lock(&progress)?.is_some() {
            runtime.completed.push_back(id.clone());
            if runtime.completed.len() > 8 {
                if let Some(old) = runtime.completed.pop_front() {
                    runtime.responses.remove(&old);
                }
            }
        } else {
            runtime.responses.remove(&id);
        }
    }
    let outcome = match &result {
        Ok(info) => Some((Some(info.status), info.total_ms, info.received_at)),
        Err(err) if matches!(err.code, ErrorCode::NetworkError | ErrorCode::Timeout) => Some((
            None,
            started.elapsed().as_secs_f64() * 1000.0,
            storage::now_ms(),
        )),
        _ => None,
    };
    if let Some((status, total_ms, received_at)) = outcome {
        let url = execution
            .request
            .url
            .split(['?', '#'])
            .next()
            .unwrap_or_default();
        let item = HistoryItem {
            id: id.clone(),
            method: execution.request.method.chars().take(32).collect(),
            url: storage::scrub_url(url).chars().take(2048).collect(),
            environment: execution.environment_name.chars().take(128).collect(),
            status,
            total_ms,
            received_at,
            favorite: false,
            has_body: false,
        };
        let preferences = preferences(&window);
        if record_history.unwrap_or(true) && !preferences.private_history {
            let mut bytes = Vec::new();
            let limit = u64::from(preferences.history_body_kib.clamp(1, 1024)) * 1024;
            let capture = preferences.history_body
                && result
                    .as_ref()
                    .is_ok_and(|info| info.bytes > 0 && info.bytes <= limit)
                && temp
                    .reopen()
                    .is_ok_and(|file| file.take(limit).read_to_end(&mut bytes).is_ok())
                && storage::allowed_recorded_response(&bytes);
            let payload = storage::HistoryPayload {
                request: &execution.request,
                response: capture.then_some(bytes.as_slice()),
                content_type: result
                    .as_ref()
                    .map_or("", |info| info.content_type.as_str()),
            };
            if let Err(err) = database(&window)
                .and_then(|mut conn| storage::record(&mut conn, &item, &preferences, payload))
            {
                crate::core::logging::log_event(
                    crate::core::logging::LogLevel::Warn,
                    "api_debugger",
                    &format!("History write failed ({:?})", err.code),
                );
            }
        }
    }
    result.map_err(|err| err.with_request_id(id))
}

#[tauri::command]
pub async fn api_history_restore(
    window: WebviewWindow,
    id: String,
) -> AppResult<Option<super::models::Request>> {
    main_only(&window)?;
    if !valid_id(&id) {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    storage::restore(&database(&window)?, &id)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastBody {
    content_type: String,
    base64: String,
    total: u32,
}

#[tauri::command]
pub async fn api_history_body(
    window: WebviewWindow,
    id: String,
    offset: u32,
) -> AppResult<Option<PastBody>> {
    main_only(&window)?;
    if !valid_id(&id) || offset > 1024 * 1024 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    Ok(
        storage::recorded_body(&database(&window)?, &id, offset)?.map(
            |(content_type, bytes, total)| PastBody {
                content_type,
                base64: STANDARD.encode(bytes),
                total,
            },
        ),
    )
}

#[tauri::command]
pub async fn api_cookies(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
) -> AppResult<Vec<CookieInfo>> {
    main_only(&window)?;
    state.cookies.list()
}

#[tauri::command]
pub async fn api_cookie_edit(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    url: String,
    raw: String,
) -> AppResult<()> {
    main_only(&window)?;
    state.cookies.edit(&url, &raw)
}

#[tauri::command]
pub async fn api_cookie_remove(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    key: Option<CookieKey>,
) -> AppResult<()> {
    main_only(&window)?;
    state.cookies.remove(key)
}

#[tauri::command]
pub async fn api_ws_connect(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    execution: Execution,
    reconnects: u32,
) -> AppResult<()> {
    main_only(&window)?;
    if !valid_id(&id) {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let (request, origin) = websocket::prepare(execution, &state.cookies).await?;
    let mut runtime = lock(&state.runtime)?;
    if runtime
        .sockets
        .get(&id)
        .is_some_and(websocket::Session::active)
        || runtime
            .sockets
            .values()
            .filter(|socket| socket.active())
            .count()
            >= 8
    {
        return Err(AppError::new(ErrorCode::ResourceBusy));
    }
    if runtime.sockets.len() >= 32 {
        if let Some(old) = runtime
            .sockets
            .iter()
            .find(|(_, socket)| !socket.active())
            .map(|(id, _)| id.clone())
        {
            runtime.sockets.remove(&old);
        }
    }
    runtime.sockets.insert(
        id,
        websocket::spawn(request, origin, state.cookies.clone(), reconnects),
    );
    Ok(())
}

fn socket(state: &ApiDebuggerState, id: &str) -> AppResult<websocket::Session> {
    lock(&state.runtime)?
        .sockets
        .get(id)
        .cloned()
        .ok_or_else(|| AppError::new(ErrorCode::NotFound))
}

#[tauri::command]
pub async fn api_ws_snapshot(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    after: u32,
) -> AppResult<websocket::WsSnapshot> {
    main_only(&window)?;
    socket(&state, &id)?.snapshot(after)
}

#[tauri::command]
pub async fn api_ws_action(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    kind: String,
    text: String,
) -> AppResult<()> {
    main_only(&window)?;
    let socket = socket(&state, &id)?;
    match kind.as_str() {
        "disconnect" => {
            socket.stop();
            Ok(())
        }
        "clear" => socket.clear(),
        _ => socket.send(&kind, text),
    }
}

#[tauri::command]
pub async fn api_cancel(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
) -> AppResult<()> {
    main_only(&window)?;
    if let Some(cancel) = lock(&state.runtime)?
        .active
        .get_mut(&id)
        .and_then(Option::take)
    {
        let _ = cancel.send(());
    }
    Ok(())
}

#[tauri::command]
pub async fn api_grpc_methods(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
) -> AppResult<Vec<String>> {
    main_only(&window)?;
    let uploads = lock(&state.runtime)?.uploads.clone();
    super::grpc::methods(&uploads, &id)
}

#[tauri::command]
pub async fn api_grpc_send(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    execution: Execution,
) -> AppResult<super::grpc::GrpcResult> {
    main_only(&window)?;
    if !valid_id(&id) {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let (files, mut cancel) = {
        let mut runtime = lock(&state.runtime)?;
        if runtime.active.len() >= 8 || runtime.active.contains_key(&id) {
            return Err(AppError::new(ErrorCode::ResourceBusy));
        }
        let (tx, rx) = oneshot::channel();
        runtime.active.insert(id.clone(), Some(tx));
        (runtime.uploads.clone(), rx)
    };
    let timeout =
        std::time::Duration::from_millis(execution.request.timeout_ms.clamp(100, 600_000));
    let result = tokio::select! {
        biased;
        _ = &mut cancel => Err(AppError::new(ErrorCode::Cancelled)),
        result = tokio::time::timeout(timeout, super::grpc::execute(execution, files)) => {
            result.unwrap_or_else(|_| Err(AppError::new(ErrorCode::Timeout).with_message_key("api:errors.requestTimeout")))
        }
    };
    lock(&state.runtime)?.active.remove(&id);
    result
}

fn response(state: &ApiDebuggerState, id: &str) -> AppResult<CachedResponse> {
    let runtime = lock(&state.runtime)?;
    let entry = runtime
        .responses
        .get(id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound).with_message_key("api:errors.expired"))?;
    Ok(entry.clone())
}

#[tauri::command]
pub async fn api_progress(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
) -> AppResult<Option<Response>> {
    main_only(&window)?;
    let CachedResponse { progress, .. } = response(&state, &id)?;
    let result = lock(&progress)?.clone();
    Ok(result)
}

#[tauri::command]
pub async fn api_read_response(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    offset: u64,
    count: u64,
) -> AppResult<String> {
    main_only(&window)?;
    let CachedResponse {
        file: temp,
        progress,
    } = response(&state, &id)?;
    let size = lock(&progress)?.as_ref().map_or(0, |info| info.bytes);
    if offset > size || count > 512 * 1024 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let mut file = temp.reopen().map_err(http::file_error)?;
    file.seek(SeekFrom::Start(offset))
        .map_err(http::file_error)?;
    let mut bytes = Vec::with_capacity(count as usize);
    file.take(count.min(size - offset))
        .read_to_end(&mut bytes)
        .map_err(http::file_error)?;
    Ok(STANDARD.encode(bytes))
}

// Limit each scan so dropping a search never leaves a full-file task running.
const SEARCH_BLOCK: u64 = 4 * 1024 * 1024;

pub(super) fn search_block(
    mut file: impl Read + Seek,
    size: u64,
    offset: u64,
    query: &str,
) -> AppResult<(Vec<u64>, Option<u64>)> {
    if query.is_empty() || query.len() > 1024 || offset > size {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let needle = regex::bytes::Regex::new(&regex::escape(query))
        .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
    let block = SEARCH_BLOCK.min(size - offset);
    // Include enough of the following block to complete a match starting here.
    let length = (block + query.len() as u64 - 1).min(size - offset);
    file.seek(SeekFrom::Start(offset))
        .map_err(http::file_error)?;
    let mut bytes = vec![0; length as usize];
    file.read_exact(&mut bytes).map_err(http::file_error)?;
    let mut next = offset + block;
    let hits = needle
        .find_iter(&bytes)
        .take(1001)
        .map(|hit| {
            next = next.max(offset + hit.end() as u64);
            offset + hit.start() as u64
        })
        .collect();
    Ok((hits, (next < size).then_some(next)))
}

#[tauri::command]
pub async fn api_search_response(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    offset: u64,
    query: String,
) -> AppResult<(Vec<u64>, Option<u64>)> {
    main_only(&window)?;
    let entry = response(&state, &id)?;
    let size = lock(&entry.progress)?.as_ref().map_or(0, |info| info.bytes);
    tokio::task::spawn_blocking(move || {
        search_block(
            entry.file.reopen().map_err(http::file_error)?,
            size,
            offset,
            &query,
        )
    })
    .await
    .map_err(|_| AppError::internal())?
}

#[tauri::command]
pub async fn api_save_response(
    window: WebviewWindow,
    state: State<'_, ApiDebuggerState>,
    id: String,
    title: String,
) -> AppResult<bool> {
    main_only(&window)?;
    if title.len() > 200 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let CachedResponse { file: temp, .. } = response(&state, &id)?;
    if lock(&state.runtime)?.active.contains_key(&id) {
        return Err(AppError::new(ErrorCode::ResourceBusy));
    }
    let Some(path) =
        dialog::pick_save_file_multi_dialog(&title, "response.bin", &[("*.*", "*.*")], "bin")
    else {
        return Ok(false);
    };
    let parent = path
        .parent()
        .ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
    let mut output = NamedTempFile::new_in(parent).map_err(http::file_error)?;
    std::io::copy(
        &mut temp.reopen().map_err(http::file_error)?,
        output.as_file_mut(),
    )
    .map_err(http::file_error)?;
    output
        .persist(path)
        .map_err(|err| http::file_error(err.error))?;
    Ok(true)
}
