mod actions;
mod area;
mod everything;
mod external;
mod index;
mod rank;
use crate::core::{
    error::{AppError, AppResult, ErrorCode},
    settings::SettingsManagerState,
};
use crate::platform::windows::{icons::ProcessIconCacheState, launcher as native};
use index::{Entry, Index, Job, Node};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        mpsc, Mutex, RwLock,
    },
};
use tauri::{AppHandle, Manager, WebviewWindow};

pub fn prefs(app: &AppHandle) -> Value {
    app.try_state::<SettingsManagerState>()
        .and_then(|s| s.snapshot(None).ok())
        .and_then(|s| s.module_settings.get("launcher").cloned())
        .unwrap_or_default()
}
fn strings<'a>(v: &'a Value, key: &str) -> impl Iterator<Item = &'a str> {
    v[key]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|s| !s.is_empty())
}
fn invalid() -> AppError {
    AppError::new(ErrorCode::InvalidArgument)
}
fn denied() -> AppError {
    AppError::new(ErrorCode::PermissionDenied)
}
fn guard(win: &WebviewWindow) -> AppResult<()> {
    if !matches!(win.label(), "main" | "launcher") {
        return Err(denied());
    }
    Ok(())
}
pub fn start(app: &AppHandle) {
    let (send, recv) = mpsc::channel();
    let state = Index::default();
    if let Ok(mut tx) = state.tx.lock() {
        *tx = Some(send.clone())
    }
    app.manage(state);
    if app.try_state::<ProcessIconCacheState>().is_none() {
        app.manage(ProcessIconCacheState::default());
    }
    if let Ok(dir) = app.path().app_local_data_dir() {
        let _ = std::fs::create_dir_all(&dir);
        let handle = app.clone();
        let _ = send.send(Job::Refresh);
        std::thread::spawn(move || index::worker(handle, recv, send, dir.join("launcher.sqlite")));
    }
}
#[tauri::command]
pub async fn control(window: WebviewWindow, action: String) -> AppResult<Value> {
    guard(&window)?;
    let idx = window.state::<Index>();
    match action.as_str() {
        "toggle" => crate::core::window::toggle_launcher(window.app_handle()),
        "hide" if window.label() == "launcher" => {
            window.hide().map_err(|_| AppError::internal())?
        }
        "main" => crate::core::shortcuts::wake_main_window(window.app_handle()),
        "resetPlacement" if window.label() == "main" => window
            .state::<crate::core::window::WindowManagerState>()
            .reset_launcher_placement()?,
        "stopArea" => idx.areas[area::slot(&window)].stop(false)?,
        "clearArea" => idx.areas[area::slot(&window)].stop(true)?,
        "status" => {
            return Ok(json!(idx
                .status
                .lock()
                .map_err(|_| AppError::internal())?
                .clone()))
        }
        "clear" | "refresh" if window.label() == "main" => {
            idx.epoch.fetch_add(1, Ordering::Relaxed);
            idx.tx
                .lock()
                .map_err(|_| AppError::internal())?
                .as_ref()
                .ok_or_else(AppError::internal)?
                .send(if action == "clear" {
                    Job::Clear
                } else {
                    Job::Refresh
                })
                .map_err(|_| AppError::internal())?;
        }
        _ => return Err(invalid()),
    }
    Ok(Value::Null)
}

fn row(kind: &str, name: String, detail: String, target: String) -> Entry {
    Entry {
        kind: kind.into(),
        name,
        target,
        detail,
        ..Default::default()
    }
}
fn records(window: &WebviewWindow, kind: &str, q: &str) -> AppResult<Vec<Entry>> {
    use crate::modules::{
        api_debugger,
        clipboard::{
            models::ClipboardListQuery, privacy::detect_sensitive_content, ClipboardModuleState,
        },
        frp::{
            models::{FrpcProfile, ServerProfile},
            FrpModuleState,
        },
        process::ProcessModuleState,
    };
    let mut out = vec![];
    match kind {
        "process" => {
            let snap = window.state::<ProcessModuleState>().get_snapshot();
            for p in snap.processes {
                out.push(row(
                    kind,
                    p.name,
                    format!("PID {}", p.pid),
                    format!("/process?pid={}", p.pid),
                ))
            }
            for p in snap.endpoints.into_iter().filter(|p| p.is_listening) {
                out.push(row(
                    "port",
                    p.local_port.to_string(),
                    format!(
                        "{:?} · {} · {}",
                        p.protocol,
                        p.process_name.unwrap_or_default(),
                        p.pid
                    ),
                    format!("/process?port={}", p.local_port),
                ))
            }
        }
        "api" => {
            for (name, detail, path) in api_debugger::commands::search_names(window)? {
                out.push(row(kind, name, detail, path))
            }
        }
        "frp" => {
            let sup = window.state::<FrpModuleState>().supervisor()?;
            let runtimes = sup.list_runtime_states();
            for r in sup.db().list_profiles()? {
                if let Ok(p) = serde_json::from_str::<FrpcProfile>(&r.payload_json) {
                    let detail = runtimes
                        .iter()
                        .find(|s| s.profile_id == p.id)
                        .map(|s| format!("{:?}", s.process_state))
                        .unwrap_or_default();
                    let path = format!("/frp?profile={}", p.id);
                    out.push(row(kind, p.name.clone(), detail, path.clone()));
                    for proxy in p.proxies {
                        out.push(row(
                            kind,
                            proxy.name,
                            format!("{} · {:?}", p.name, proxy.proxy_type),
                            format!("{path}&proxy={}", proxy.id),
                        ))
                    }
                }
            }
            for r in sup.db().list_servers()? {
                if let Ok(s) = serde_json::from_str::<ServerProfile>(&r.payload_json) {
                    out.push(row(
                        kind,
                        s.name,
                        "FRPS".into(),
                        format!("/frp?tab=servers&server={}", s.id),
                    ))
                }
            }
        }
        "clip" => {
            let clip = window.state::<ClipboardModuleState>();
            let state = clip.get_status()?;
            if prefs(window.app_handle())["clipboard"] != true
                || !state.consent_accepted
                || state.privacy_mode_until_ms.is_some()
            {
                return Err(denied());
            }
            let data = clip.list_items(
                window.app_handle(),
                ClipboardListQuery {
                    search: Some(q.into()),
                    limit: Some(60),
                    ..Default::default()
                },
            )?;
            for x in data.items {
                if !x.is_sensitive
                    && x.has_plain_text
                    && !detect_sensitive_content(&x.preview_text).is_sensitive
                {
                    out.push(row(
                        kind,
                        x.preview_text.chars().take(200).collect(),
                        String::new(),
                        format!("/clipboard?item={}", x.id),
                    ))
                }
            }
            for x in clip.list_snippets()? {
                if x.title.to_lowercase().contains(&q.to_lowercase())
                    && !detect_sensitive_content(&x.title).is_sensitive
                {
                    out.push(row(
                        kind,
                        x.title,
                        String::new(),
                        format!("/clipboard?section=snippets&item={}", x.id),
                    ))
                }
            }
        }
        _ => return Err(invalid()),
    }
    Ok(out)
}
#[tauri::command]
pub async fn catalog(window: WebviewWindow, kind: String, q: String) -> AppResult<Vec<Entry>> {
    guard(&window)?;
    if kind == "saved" {
        return tauri::async_runtime::spawn_blocking(move || external::restore(&window, &q))
            .await
            .map_err(|_| AppError::internal())?;
    }
    if q.len() > 1024 {
        return Err(invalid());
    }
    if matches!(kind.as_str(), "everything" | "windows") {
        return external::query(window, &kind, q).await;
    }
    tauri::async_runtime::spawn_blocking(move || records(&window, &kind, &q))
        .await
        .map_err(|_| AppError::internal())?
}
#[tauri::command]
pub async fn search(window: WebviewWindow, query: rank::Query) -> AppResult<Value> {
    guard(&window)?;
    tauri::async_runtime::spawn_blocking(move || rank::find(&window, query))
        .await
        .map_err(|_| AppError::internal())?
}
#[tauri::command]
pub async fn operation(window: WebviewWindow, action: String, target: String) -> AppResult<Value> {
    guard(&window)?;
    if matches!(action.as_str(), "scanTree" | "scanFolder") {
        return area::start(window, target, action == "scanTree");
    }
    tauri::async_runtime::spawn_blocking(move || actions::perform(&window, &action, &target))
        .await
        .map_err(|_| AppError::internal())?
}
