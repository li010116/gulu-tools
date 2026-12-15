use std::sync::Mutex;

use serde::Serialize;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::{EVENT_COMMAND_TRIGGERED, EVENT_HIDDEN_TO_TRAY, EVENT_TRAY_CHANGED};
use crate::core::lifecycle::request_clean_exit;
use crate::core::logging::{log_event, LogLevel};
use crate::core::shortcuts::wake_main_window;
use crate::core::window::MAIN_WINDOW_LABEL;

pub const MAIN_TRAY_ID: &str = "main-tray";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayStatusDto {
    pub active: bool,
    pub supported: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_error: Option<String>,
}

#[derive(Debug, Default)]
struct TrayInner {
    active: bool,
    last_error: Option<String>,
    last_signature: String,
}

#[derive(Debug, Default)]
pub struct TrayManagerState {
    inner: Mutex<TrayInner>,
}

struct TrayCopy {
    show_main: &'static str,
    monitor: &'static str,
    floating_monitor: &'static str,
    restore_floating_input: &'static str,
    command_palette: &'static str,
    settings: &'static str,
    status_line: String,
    quit: &'static str,
}

fn localized_tray_copy(locale: &str, active_tasks: usize, autostart_enabled: bool) -> TrayCopy {
    match locale {
        "zh-CN" => TrayCopy {
            show_main: "打开主窗口",
            monitor: "系统及网络监控",
            floating_monitor: "打开 / 隐藏悬浮监控",
            restore_floating_input: "恢复悬浮窗鼠标交互",
            command_palette: "命令面板",
            settings: "全局设置",
            status_line: format!(
                "后台任务：{} · 开机自启：{}",
                active_tasks,
                if autostart_enabled {
                    "已开启"
                } else {
                    "关闭"
                }
            ),
            quit: "退出应用",
        },
        "zh-TW" => TrayCopy {
            show_main: "開啟主視窗",
            monitor: "系統及網路監控",
            floating_monitor: "開啟 / 隱藏懸浮監控",
            restore_floating_input: "恢復懸浮窗滑鼠互動",
            command_palette: "命令面板",
            settings: "全域設定",
            status_line: format!(
                "背景工作：{} · 開機自啟：{}",
                active_tasks,
                if autostart_enabled {
                    "已開啟"
                } else {
                    "關閉"
                }
            ),
            quit: "結束應用程式",
        },
        _ => TrayCopy {
            show_main: "Open Main Window",
            monitor: "System & Network Monitor",
            floating_monitor: "Toggle Floating Monitor",
            restore_floating_input: "Restore Floating Window Input",
            command_palette: "Command Palette",
            settings: "Settings",
            status_line: format!(
                "Active tasks: {} · Autostart: {}",
                active_tasks,
                if autostart_enabled { "On" } else { "Off" }
            ),
            quit: "Quit Desktop Tools",
        },
    }
}

fn build_tray_menu(
    app: &AppHandle,
    locale: &str,
    active_tasks: usize,
    autostart_enabled: bool,
) -> tauri::Result<Menu<tauri::Wry>> {
    let copy = localized_tray_copy(locale, active_tasks, autostart_enabled);
    let show_item = MenuItem::with_id(app, "tray.show", copy.show_main, true, None::<&str>)?;
    let monitor_item = MenuItem::with_id(app, "tray.monitor", copy.monitor, true, None::<&str>)?;
    let floating_item = MenuItem::with_id(
        app,
        "tray.floatingMonitor",
        copy.floating_monitor,
        true,
        None::<&str>,
    )?;
    let restore_floating_item = MenuItem::with_id(
        app,
        "tray.disableClickThrough",
        copy.restore_floating_input,
        true,
        None::<&str>,
    )?;
    let palette_item = MenuItem::with_id(
        app,
        "tray.palette",
        copy.command_palette,
        true,
        None::<&str>,
    )?;
    let settings_item = MenuItem::with_id(app, "tray.settings", copy.settings, true, None::<&str>)?;
    let status_item = MenuItem::with_id(app, "tray.status", copy.status_line, false, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "tray.quit", copy.quit, true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let sep3 = PredefinedMenuItem::separator(app)?;

    Menu::with_items(
        app,
        &[
            &show_item,
            &palette_item,
            &settings_item,
            &sep1,
            &monitor_item,
            &floating_item,
            &restore_floating_item,
            &sep2,
            &status_item,
            &sep3,
            &quit_item,
        ],
    )
}

impl TrayManagerState {
    pub fn snapshot(&self) -> AppResult<TrayStatusDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        Ok(TrayStatusDto {
            active: guard.active,
            supported: true,
            last_error: guard.last_error.clone(),
        })
    }

    pub fn is_active(&self) -> bool {
        self.inner.lock().map(|g| g.active).unwrap_or(false)
    }
}

fn current_tray_context(app: &AppHandle) -> (String, usize, bool) {
    let locale = app
        .try_state::<crate::core::locale::LocaleManagerState>()
        .and_then(|s| s.snapshot(None).ok())
        .map(|d| d.resolved_locale.as_str().to_string())
        .unwrap_or_else(|| "zh-CN".to_string());

    let active_tasks = app
        .try_state::<crate::core::tasks::TaskManagerState>()
        .map(|s| s.active_count())
        .unwrap_or(0);

    let autostart =
        crate::platform::windows::autostart::query_os_autostart_enabled(app).unwrap_or(false);

    (locale, active_tasks, autostart)
}

pub fn ensure_system_tray(app: &AppHandle, enabled: bool) -> TrayStatusDto {
    if !enabled {
        destroy_system_tray(app);
        return TrayStatusDto {
            active: false,
            supported: true,
            last_error: None,
        };
    }

    if app.tray_by_id(MAIN_TRAY_ID).is_some() {
        refresh_tray_menu(app);
        return app
            .try_state::<TrayManagerState>()
            .and_then(|s| s.snapshot().ok())
            .unwrap_or(TrayStatusDto {
                active: true,
                supported: true,
                last_error: None,
            });
    }

    let (locale, active_tasks, autostart) = current_tray_context(app);
    let signature = format!("{locale}|{active_tasks}|{autostart}");

    let menu = match build_tray_menu(app, &locale, active_tasks, autostart) {
        Ok(m) => m,
        Err(err) => {
            log_event(
                LogLevel::Error,
                "core::tray",
                &format!("Failed to build system tray menu: {err}"),
            );
            return TrayStatusDto {
                active: false,
                supported: true,
                last_error: Some(err.to_string()),
            };
        }
    };

    let mut builder = TrayIconBuilder::with_id(MAIN_TRAY_ID)
        .menu(&menu)
        .tooltip("Desktop Tools")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray.show" => wake_main_window(app),
            "tray.monitor" => {
                wake_main_window(app);
                let _ = app.emit(EVENT_COMMAND_TRIGGERED, "module.openMonitor");
            }
            "tray.floatingMonitor" => {
                let _ = app.emit(EVENT_COMMAND_TRIGGERED, "monitor.toggleFloating");
            }
            "tray.disableClickThrough" => {
                if let Some(win) = app.get_webview_window("floating-monitor") {
                    let _ = win.set_ignore_cursor_events(false);
                    let _ = win.show();
                    let _ = win.set_focus();
                }
                let _ = app.emit(EVENT_COMMAND_TRIGGERED, "monitor.restoreFloatingInput");
            }
            "tray.palette" => {
                wake_main_window(app);
                let _ = app.emit(EVENT_COMMAND_TRIGGERED, "app.openCommandPalette");
            }
            "tray.settings" => {
                wake_main_window(app);
                let _ = app.emit(EVENT_COMMAND_TRIGGERED, "app.openSettings");
            }
            "tray.quit" => request_clean_exit(app, false),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                wake_main_window(tray.app_handle());
            } else if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                wake_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    let status = match builder.build(app) {
        Ok(_) => {
            if let Some(state) = app.try_state::<TrayManagerState>() {
                if let Ok(mut guard) = state.inner.lock() {
                    guard.active = true;
                    guard.last_error = None;
                    guard.last_signature = signature;
                }
            }
            TrayStatusDto {
                active: true,
                supported: true,
                last_error: None,
            }
        }
        Err(err) => {
            log_event(
                LogLevel::Error,
                "core::tray",
                &format!("Failed to create Windows system tray icon: {err}"),
            );
            if let Some(state) = app.try_state::<TrayManagerState>() {
                if let Ok(mut guard) = state.inner.lock() {
                    guard.active = false;
                    guard.last_error = Some(err.to_string());
                }
            }
            TrayStatusDto {
                active: false,
                supported: true,
                last_error: Some(err.to_string()),
            }
        }
    };

    let _ = app.emit(EVENT_TRAY_CHANGED, &status);
    status
}

pub fn refresh_tray_menu(app: &AppHandle) {
    let Some(tray) = app.tray_by_id(MAIN_TRAY_ID) else {
        return;
    };
    let (locale, active_tasks, autostart) = current_tray_context(app);
    let signature = format!("{locale}|{active_tasks}|{autostart}");

    if let Some(state) = app.try_state::<TrayManagerState>() {
        if let Ok(guard) = state.inner.lock() {
            if guard.last_signature == signature {
                return;
            }
        }
    }

    if let Ok(menu) = build_tray_menu(app, &locale, active_tasks, autostart) {
        if tray.set_menu(Some(menu)).is_ok() {
            if let Some(state) = app.try_state::<TrayManagerState>() {
                if let Ok(mut guard) = state.inner.lock() {
                    guard.last_signature = signature;
                }
            }
        }
    }
}

pub fn update_monitor_tray_status(app: &AppHandle, summary: Option<String>) {
    let Some(tray) = app.tray_by_id(MAIN_TRAY_ID) else {
        return;
    };
    let text = match summary {
        Some(s) if !s.trim().is_empty() => format!("Desktop Tools — {s}"),
        _ => "Desktop Tools".to_string(),
    };
    let _ = tray.set_tooltip(Some(&text));
}

pub fn destroy_system_tray(app: &AppHandle) {
    let _ = app.remove_tray_by_id(MAIN_TRAY_ID);
    if let Some(state) = app.try_state::<TrayManagerState>() {
        if let Ok(mut guard) = state.inner.lock() {
            guard.active = false;
            guard.last_signature.clear();
        }
    }
    let _ = app.emit(
        EVENT_TRAY_CHANGED,
        TrayStatusDto {
            active: false,
            supported: true,
            last_error: None,
        },
    );
}

#[tauri::command]
pub fn tray_get_status(state: State<'_, TrayManagerState>) -> AppResult<TrayStatusDto> {
    state.snapshot()
}

#[tauri::command]
pub fn tray_set_enabled(
    app: AppHandle,
    settings_mgr: State<'_, crate::core::settings::SettingsManagerState>,
    enabled: bool,
) -> AppResult<TrayStatusDto> {
    let status = ensure_system_tray(&app, enabled);
    let (dto, changed) = settings_mgr.update_general(
        crate::core::settings::UpdateGeneralSettingsRequest {
            default_start_route: None,
            restore_last_workspace: None,
            last_visited_route: None,
            record_recent_modules: None,
            restore_window_bounds: None,
            restore_window_maximized: None,
            launch_on_boot: None,
            start_minimized: None,
            start_in_tray: None,
            close_behavior: None,
            tray_enabled: Some(status.active),
            background_prompt_shown: None,
        },
        None,
    )?;
    if changed {
        crate::core::settings::broadcast_settings_state(&app, &dto);
    }
    Ok(status)
}

#[tauri::command]
pub fn tray_hide_main_window(
    app: AppHandle,
    tray_state: State<'_, TrayManagerState>,
) -> AppResult<bool> {
    if !tray_state.is_active() {
        return Err(AppError::new(ErrorCode::NotSupported));
    }
    if let Some(win) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = win.hide();
        let _ = app.emit(EVENT_HIDDEN_TO_TRAY, true);
        return Ok(true);
    }
    Ok(false)
}
