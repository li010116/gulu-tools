use std::collections::HashMap;
use std::str::FromStr;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::{EVENT_SHORTCUTS_CHANGED, EVENT_SHORTCUT_TRIGGERED};
use crate::core::logging::{log_event, LogLevel};
use crate::core::window::MAIN_WINDOW_LABEL;
use crate::storage::settings::{AppSettings, ShortcutBindingPref};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalShortcutSpec {
    pub id: String,
    pub command_id: String,
    pub default_accelerator: String,
    pub implemented: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalShortcutStatusDto {
    pub id: String,
    pub command_id: String,
    pub accelerator: Option<String>,
    pub enabled: bool,
    pub registered: bool,
    pub implemented: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutTriggeredEvent {
    pub id: String,
    pub command_id: String,
    pub accelerator: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalShortcutUpdateResult {
    pub status: GlobalShortcutStatusDto,
    pub reverted: bool,
    pub all_statuses: Vec<GlobalShortcutStatusDto>,
}

#[derive(Debug, Clone)]
struct GlobalShortcutEntry {
    id: String,
    command_id: String,
    default_accelerator: Option<String>,
    accelerator: Option<String>,
    enabled: bool,
    registered: bool,
    implemented: bool,
    error_reason: Option<String>,
    parsed: Option<Shortcut>,
}

/// Core global shortcut registry and OS registration manager.
#[derive(Debug)]
pub struct ShortcutManagerState {
    inner: Mutex<HashMap<String, GlobalShortcutEntry>>,
}

impl Default for ShortcutManagerState {
    fn default() -> Self {
        Self::new()
    }
}

pub fn is_windows_reserved_shortcut(normalized: &str) -> bool {
    let lower = normalized.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "ctrl+alt+delete"
            | "ctrl+alt+del"
            | "ctrl+shift+escape"
            | "ctrl+shift+esc"
            | "alt+f4"
            | "alt+tab"
            | "alt+shift+tab"
            | "super+l"
            | "win+l"
            | "super+d"
            | "win+d"
            | "super+r"
            | "win+r"
            | "super+tab"
            | "win+tab"
            | "ctrl+alt+tab"
    )
}

pub fn normalize_shortcut_input(raw: &str) -> Option<String> {
    let parts: Vec<String> = raw
        .split('+')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if parts.is_empty() {
        return None;
    }

    let mut has_ctrl = false;
    let mut has_alt = false;
    let mut has_shift = false;
    let mut has_super = false;
    let mut key: Option<String> = None;

    for part in parts {
        match part.to_ascii_lowercase().as_str() {
            "ctrl" | "control" => has_ctrl = true,
            "alt" | "option" => has_alt = true,
            "shift" => has_shift = true,
            "win" | "super" | "meta" | "command" | "cmd" => has_super = true,
            other => {
                if key.is_some() {
                    return None;
                }
                let normalized_key = match other {
                    "space" | " " => "Space".to_string(),
                    "esc" | "escape" => "Escape".to_string(),
                    "del" | "delete" => "Delete".to_string(),
                    "enter" | "return" => "Enter".to_string(),
                    "up" | "arrowup" => "ArrowUp".to_string(),
                    "down" | "arrowdown" => "ArrowDown".to_string(),
                    "left" | "arrowleft" => "ArrowLeft".to_string(),
                    "right" | "arrowright" => "ArrowRight".to_string(),
                    "comma" | "," => "Comma".to_string(),
                    _ if other.len() == 1 => other.to_ascii_uppercase(),
                    _ if other.starts_with('f')
                        && other[1..].chars().all(|c| c.is_ascii_digit()) =>
                    {
                        other.to_ascii_uppercase()
                    }
                    _ => part.trim().to_string(),
                };
                key = Some(normalized_key);
            }
        }
    }

    let final_key = key?;
    let mut ordered = Vec::new();
    if has_ctrl {
        ordered.push("Ctrl".to_string());
    }
    if has_alt {
        ordered.push("Alt".to_string());
    }
    if has_shift {
        ordered.push("Shift".to_string());
    }
    if has_super {
        ordered.push("Super".to_string());
    }
    if ordered.is_empty() {
        return None;
    }
    ordered.push(final_key);
    Some(ordered.join("+"))
}

fn to_tauri_shortcut_string(normalized: &str) -> String {
    normalized
        .replace("Ctrl+", "Control+")
        .replace("Win+", "Super+")
}

fn default_global_specs() -> Vec<GlobalShortcutEntry> {
    vec![
        GlobalShortcutEntry {
            id: "global.showMainWindow".to_string(),
            command_id: "app.showMainWindow".to_string(),
            default_accelerator: Some("Ctrl+Alt+M".to_string()),
            accelerator: Some("Ctrl+Alt+M".to_string()),
            enabled: true,
            registered: false,
            implemented: true,
            error_reason: None,
            parsed: None,
        },
        GlobalShortcutEntry {
            id: "global.openCommandPalette".to_string(),
            command_id: "app.openCommandPalette".to_string(),
            default_accelerator: Some("Ctrl+Alt+P".to_string()),
            accelerator: Some("Ctrl+Alt+P".to_string()),
            enabled: false,
            registered: false,
            implemented: true,
            error_reason: None,
            parsed: None,
        },
        GlobalShortcutEntry {
            id: "global.launcher".into(),
            command_id: "launcher.openOverlay".into(),
            default_accelerator: Some("Alt+Space".into()),
            accelerator: Some("Alt+Space".into()),
            enabled: true,
            registered: false,
            implemented: true,
            error_reason: None,
            parsed: None,
        },
        GlobalShortcutEntry {
            id: "global.clipboard".to_string(),
            command_id: "clipboard.openOverlay".to_string(),
            default_accelerator: Some("Ctrl+Alt+V".to_string()),
            accelerator: Some("Ctrl+Alt+V".to_string()),
            enabled: false,
            registered: false,
            implemented: true,
            error_reason: None,
            parsed: None,
        },
    ]
}

impl ShortcutManagerState {
    pub fn new() -> Self {
        let mut map = HashMap::new();
        for entry in default_global_specs() {
            map.insert(entry.id.clone(), entry);
        }
        Self {
            inner: Mutex::new(map),
        }
    }

    pub fn list_statuses(&self) -> AppResult<Vec<GlobalShortcutStatusDto>> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut list: Vec<GlobalShortcutStatusDto> = guard
            .values()
            .map(|e| GlobalShortcutStatusDto {
                id: e.id.clone(),
                command_id: e.command_id.clone(),
                accelerator: e.accelerator.clone(),
                enabled: e.enabled,
                registered: e.registered,
                implemented: e.implemented,
                error_reason: e.error_reason.clone(),
            })
            .collect();
        list.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(list)
    }

    pub fn find_by_shortcut(&self, shortcut: &Shortcut) -> Option<ShortcutTriggeredEvent> {
        let guard = self.inner.lock().ok()?;
        for entry in guard.values() {
            if entry.enabled && entry.registered {
                if let Some(ref parsed) = entry.parsed {
                    if parsed == shortcut {
                        return Some(ShortcutTriggeredEvent {
                            id: entry.id.clone(),
                            command_id: entry.command_id.clone(),
                            accelerator: entry.accelerator.clone().unwrap_or_default(),
                        });
                    }
                }
            }
        }
        None
    }

    pub fn sync_from_settings(&self, app: &AppHandle, settings: &AppSettings) {
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        let gs = app.global_shortcut();

        for entry in guard.values_mut() {
            if let Some(old) = entry.parsed.take() {
                let _ = gs.unregister(old);
            }
            entry.registered = false;
            entry.error_reason = None;

            if let Some(pref) = settings.shortcuts.bindings.get(&entry.id) {
                entry.enabled = pref.enabled;
                entry.accelerator = pref.accelerator.clone();
            } else {
                entry.accelerator = entry.default_accelerator.clone();
                entry.enabled = matches!(
                    entry.id.as_str(),
                    "global.showMainWindow" | "global.launcher"
                );
            }
        }

        // Check duplicates before OS registration
        let mut seen: HashMap<String, String> = HashMap::new();
        let ids: Vec<String> = guard.keys().cloned().collect();
        for id in ids {
            let Some(entry) = guard.get(&id).cloned() else {
                continue;
            };
            if !entry.enabled || !entry.implemented {
                continue;
            }
            let Some(ref raw_accel) = entry.accelerator else {
                continue;
            };
            let Some(normalized) = normalize_shortcut_input(raw_accel) else {
                if let Some(mut_e) = guard.get_mut(&id) {
                    mut_e.error_reason = Some("errors:shortcuts.invalidFormat".to_string());
                }
                continue;
            };
            if is_windows_reserved_shortcut(&normalized) {
                if let Some(mut_e) = guard.get_mut(&id) {
                    mut_e.error_reason = Some("errors:shortcuts.reservedSystem".to_string());
                }
                continue;
            }
            if let Some(existing_id) = seen.get(&normalized) {
                if let Some(mut_e) = guard.get_mut(&id) {
                    mut_e.error_reason = Some(format!("conflict:{existing_id}"));
                }
                continue;
            }
            let tauri_str = to_tauri_shortcut_string(&normalized);
            match Shortcut::from_str(&tauri_str) {
                Ok(parsed) => match gs.register(parsed) {
                    Ok(()) => {
                        seen.insert(normalized.clone(), id.clone());
                        if let Some(mut_e) = guard.get_mut(&id) {
                            mut_e.accelerator = Some(normalized);
                            mut_e.parsed = Some(parsed);
                            mut_e.registered = true;
                            mut_e.error_reason = None;
                        }
                    }
                    Err(err) => {
                        log_event(
                            LogLevel::Warn,
                            "core::shortcuts",
                            &format!("Failed to register global shortcut {normalized}: {err}"),
                        );
                        if let Some(mut_e) = guard.get_mut(&id) {
                            mut_e.accelerator = Some(normalized);
                            mut_e.registered = false;
                            mut_e.error_reason =
                                Some("errors:shortcuts.osRegistrationConflict".to_string());
                        }
                    }
                },
                Err(_) => {
                    if let Some(mut_e) = guard.get_mut(&id) {
                        mut_e.error_reason = Some("errors:shortcuts.invalidFormat".to_string());
                    }
                }
            }
        }
    }

    pub fn update_binding(
        &self,
        app: &AppHandle,
        id: &str,
        accelerator: Option<String>,
        enabled: bool,
    ) -> AppResult<GlobalShortcutUpdateResult> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        let prev = guard
            .get(id)
            .cloned()
            .ok_or_else(|| AppError::invalid_argument("errors:shortcuts.unknownId"))?;

        let normalized = match accelerator {
            Some(ref raw) if !raw.trim().is_empty() => {
                let norm = normalize_shortcut_input(raw)
                    .ok_or_else(|| AppError::invalid_argument("errors:shortcuts.invalidFormat"))?;
                if is_windows_reserved_shortcut(&norm) {
                    return Err(AppError::invalid_argument(
                        "errors:shortcuts.reservedSystem",
                    ));
                }
                for (other_id, other_entry) in guard.iter() {
                    if other_id != id
                        && other_entry.enabled
                        && other_entry.accelerator.as_deref() == Some(norm.as_str())
                    {
                        return Err(AppError::invalid_argument(
                            "errors:shortcuts.internalConflict",
                        )
                        .with_params(serde_json::json!({ "conflictId": other_id })));
                    }
                }
                Some(norm)
            }
            _ => None,
        };

        let gs = app.global_shortcut();
        if let Some(ref old_parsed) = prev.parsed {
            let _ = gs.unregister(*old_parsed);
        }

        let mut reverted = false;
        let mut next_entry = prev.clone();
        next_entry.accelerator = normalized.clone();
        next_entry.enabled = enabled;
        next_entry.registered = false;
        next_entry.parsed = None;
        next_entry.error_reason = None;

        if enabled && prev.implemented {
            if let Some(ref norm) = normalized {
                let tauri_str = to_tauri_shortcut_string(norm);
                match Shortcut::from_str(&tauri_str) {
                    Ok(parsed) => match gs.register(parsed) {
                        Ok(()) => {
                            next_entry.registered = true;
                            next_entry.parsed = Some(parsed);
                        }
                        Err(err) => {
                            log_event(
                                LogLevel::Warn,
                                "core::shortcuts",
                                &format!("Global shortcut registration failed for {norm}: {err}"),
                            );
                            // Attempt rollback to previous working registration
                            if prev.enabled && prev.registered {
                                if let Some(prev_parsed) = prev.parsed {
                                    if gs.register(prev_parsed).is_ok() {
                                        next_entry = prev.clone();
                                        next_entry.error_reason = Some(
                                            "errors:shortcuts.osRegistrationConflictReverted"
                                                .to_string(),
                                        );
                                        reverted = true;
                                    }
                                }
                            }
                            if !reverted {
                                next_entry.enabled = false;
                                next_entry.error_reason =
                                    Some("errors:shortcuts.osRegistrationConflict".to_string());
                            }
                        }
                    },
                    Err(_) => {
                        next_entry.enabled = false;
                        next_entry.error_reason =
                            Some("errors:shortcuts.invalidFormat".to_string());
                    }
                }
            } else {
                next_entry.enabled = false;
            }
        }

        guard.insert(id.to_string(), next_entry.clone());
        let mut all_statuses: Vec<GlobalShortcutStatusDto> = guard
            .values()
            .map(|e| GlobalShortcutStatusDto {
                id: e.id.clone(),
                command_id: e.command_id.clone(),
                accelerator: e.accelerator.clone(),
                enabled: e.enabled,
                registered: e.registered,
                implemented: e.implemented,
                error_reason: e.error_reason.clone(),
            })
            .collect();
        all_statuses.sort_by(|a, b| a.id.cmp(&b.id));

        let status = GlobalShortcutStatusDto {
            id: next_entry.id,
            command_id: next_entry.command_id,
            accelerator: next_entry.accelerator,
            enabled: next_entry.enabled,
            registered: next_entry.registered,
            implemented: next_entry.implemented,
            error_reason: next_entry.error_reason,
        };

        Ok(GlobalShortcutUpdateResult {
            status,
            reverted,
            all_statuses,
        })
    }
}

pub fn build_global_shortcut_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state != ShortcutState::Pressed {
                return;
            }
            if let Some(state) = app.try_state::<ShortcutManagerState>() {
                if let Some(hit) = state.find_by_shortcut(shortcut) {
                    if hit.command_id == "app.showMainWindow"
                        || hit.command_id == "app.openCommandPalette"
                    {
                        wake_main_window(app);
                    } else if hit.command_id == "launcher.openOverlay" {
                        crate::core::window::toggle_launcher(app);
                        return;
                    } else if hit.command_id == "clipboard.openOverlay" {
                        crate::core::window::toggle_or_open_quick_paste(app);
                    }
                    let _ = app.emit(EVENT_SHORTCUT_TRIGGERED, hit);
                }
            }
        })
        .build()
}

pub fn wake_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

pub fn unregister_all_global_shortcuts(app: &AppHandle) {
    let _ = app.global_shortcut().unregister_all();
    if let Some(state) = app.try_state::<ShortcutManagerState>() {
        if let Ok(mut guard) = state.inner.lock() {
            for entry in guard.values_mut() {
                entry.registered = false;
                entry.parsed = None;
            }
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateGlobalShortcutRequest {
    pub id: String,
    pub accelerator: Option<String>,
    pub enabled: bool,
}

#[tauri::command]
pub fn shortcut_list_global(
    state: State<'_, ShortcutManagerState>,
) -> AppResult<Vec<GlobalShortcutStatusDto>> {
    state.list_statuses()
}

#[tauri::command]
pub fn shortcut_update_global(
    app: AppHandle,
    state: State<'_, ShortcutManagerState>,
    settings_mgr: State<'_, crate::core::settings::SettingsManagerState>,
    request: UpdateGlobalShortcutRequest,
) -> AppResult<GlobalShortcutUpdateResult> {
    let result = state.update_binding(&app, &request.id, request.accelerator, request.enabled)?;
    let mut map = settings_mgr.snapshot(None)?.shortcuts.bindings;
    map.insert(
        result.status.id.clone(),
        ShortcutBindingPref {
            accelerator: result.status.accelerator.clone(),
            enabled: result.status.enabled,
        },
    );
    let (settings_dto, changed) = settings_mgr.update_shortcuts(
        crate::core::settings::UpdateShortcutSettingsRequest { bindings: map },
        None,
    )?;
    if changed {
        crate::core::settings::broadcast_settings_state(&app, &settings_dto);
    }
    let _ = app.emit(EVENT_SHORTCUTS_CHANGED, &result.all_statuses);
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_and_validates_accelerators() {
        assert_eq!(
            normalize_shortcut_input("control+alt+m"),
            Some("Ctrl+Alt+M".to_string())
        );
        assert_eq!(
            normalize_shortcut_input("shift + ctrl + p"),
            Some("Ctrl+Shift+P".to_string())
        );
        assert_eq!(normalize_shortcut_input("M"), None);
        assert!(is_windows_reserved_shortcut("Ctrl+Alt+Delete"));
        assert!(is_windows_reserved_shortcut("Alt+F4"));
        assert!(!is_windows_reserved_shortcut("Ctrl+Alt+M"));
    }
}
