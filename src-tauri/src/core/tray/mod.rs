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
    frp_open: &'static str,
    frp_submenu: &'static str,
    frp_no_profiles: &'static str,
    frp_start_prefix: &'static str,
    frp_stop_prefix: &'static str,
    monitor: &'static str,
    floating_monitor: &'static str,
    restore_floating_input: &'static str,
    clipboard_open: &'static str,
    launcher: &'static str,
    clipboard_quick_paste: &'static str,
    clipboard_privacy: &'static str,
    command_palette: &'static str,
    settings: &'static str,
    status_line: String,
    quit: &'static str,
}

fn localized_tray_copy(
    locale: &str,
    active_tasks: usize,
    autostart_enabled: bool,
    frp_summary: (usize, usize, usize),
    clip_summary: (usize, bool),
) -> TrayCopy {
    let (frp_running, frp_connected, frp_errors) = frp_summary;
    let (clip_count, clip_privacy) = clip_summary;
    match locale {
        "zh-CN" => TrayCopy {
            show_main: "打开主窗口",
            frp_open: "FRP 管理",
            frp_submenu: "FRP 实例快捷控制",
            frp_no_profiles: "暂无可用非服务实例",
            frp_start_prefix: "启动",
            frp_stop_prefix: "停止",
            monitor: "系统及网络监控",
            floating_monitor: "打开 / 隐藏悬浮监控",
            restore_floating_input: "恢复悬浮窗鼠标交互",
            clipboard_open: "剪贴板管理",
            launcher: "全局搜索",
            clipboard_quick_paste: "快速粘贴浮窗",
            clipboard_privacy: if clip_privacy {
                "退出剪贴板隐私暂停"
            } else {
                "暂停剪贴板监听 (15 分钟)"
            },
            command_palette: "命令面板",
            settings: "全局设置",
            status_line: format!(
                "任务：{} · 剪贴板 {} 条 · FRP {}/{}/{} · 自启：{}",
                active_tasks,
                clip_count,
                frp_running,
                frp_connected,
                frp_errors,
                if autostart_enabled { "开" } else { "关" }
            ),
            quit: "退出应用",
        },
        "zh-TW" => TrayCopy {
            show_main: "開啟主視窗",
            frp_open: "FRP 管理",
            frp_submenu: "FRP 執行個體控制",
            frp_no_profiles: "尚無可用非服務執行個體",
            frp_start_prefix: "啟動",
            frp_stop_prefix: "停止",
            monitor: "系統及網路監控",
            floating_monitor: "開啟 / 隱藏懸浮監控",
            restore_floating_input: "恢復懸浮窗滑鼠互動",
            clipboard_open: "剪貼簿管理",
            launcher: "全域搜尋",
            clipboard_quick_paste: "快速貼上浮窗",
            clipboard_privacy: if clip_privacy {
                "結束剪貼簿隱私暫停"
            } else {
                "暫停剪貼簿監聽 (15 分鐘)"
            },
            command_palette: "命令面板",
            settings: "全域設定",
            status_line: format!(
                "工作：{} · 剪貼簿 {} 筆 · FRP {}/{}/{} · 自啟：{}",
                active_tasks,
                clip_count,
                frp_running,
                frp_connected,
                frp_errors,
                if autostart_enabled { "開" } else { "關" }
            ),
            quit: "結束應用程式",
        },
        _ => TrayCopy {
            show_main: "Open Main Window",
            frp_open: "FRP Manager",
            frp_submenu: "FRP Profiles",
            frp_no_profiles: "No managed profiles",
            frp_start_prefix: "Start",
            frp_stop_prefix: "Stop",
            monitor: "System & Network Monitor",
            floating_monitor: "Toggle Floating Monitor",
            restore_floating_input: "Restore Floating Window Input",
            clipboard_open: "Clipboard Manager",
            launcher: "Global search",
            clipboard_quick_paste: "Quick Paste Overlay",
            clipboard_privacy: if clip_privacy {
                "Resume Clipboard Monitoring"
            } else {
                "Pause Clipboard (15m Privacy)"
            },
            command_palette: "Command Palette",
            settings: "Settings",
            status_line: format!(
                "Tasks: {} · Clip {} · FRP {}/{}/{} · Autostart: {}",
                active_tasks,
                clip_count,
                frp_running,
                frp_connected,
                frp_errors,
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
    frp_summary: (usize, usize, usize),
    frp_profiles: &[(String, String, bool)],
    clip_summary: (usize, bool),
) -> tauri::Result<Menu<tauri::Wry>> {
    use tauri::menu::Submenu;

    let copy = localized_tray_copy(
        locale,
        active_tasks,
        autostart_enabled,
        frp_summary,
        clip_summary,
    );
    let show_item = MenuItem::with_id(app, "tray.show", copy.show_main, true, None::<&str>)?;
    let search_item = MenuItem::with_id(app, "tray.launcher", copy.launcher, true, None::<&str>)?;
    let clip_quick_item = MenuItem::with_id(
        app,
        "tray.clipboardQuickPaste",
        copy.clipboard_quick_paste,
        true,
        None::<&str>,
    )?;
    let clip_open_item = MenuItem::with_id(
        app,
        "tray.clipboard",
        copy.clipboard_open,
        true,
        None::<&str>,
    )?;
    let clip_privacy_item = MenuItem::with_id(
        app,
        "tray.clipboardPrivacy",
        copy.clipboard_privacy,
        true,
        None::<&str>,
    )?;
    let frp_item = MenuItem::with_id(app, "tray.frp", copy.frp_open, true, None::<&str>)?;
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

    let frp_submenu = Submenu::new(app, copy.frp_submenu, true)?;
    if frp_profiles.is_empty() {
        let empty = MenuItem::with_id(
            app,
            "tray.frp.none",
            copy.frp_no_profiles,
            false,
            None::<&str>,
        )?;
        let _ = frp_submenu.append(&empty);
    } else {
        for (pid, name, running) in frp_profiles {
            let prefix = if *running {
                copy.frp_stop_prefix
            } else {
                copy.frp_start_prefix
            };
            let label = format!("{prefix}: {name}");
            let id = format!(
                "frp.toggle.{}:{}",
                if *running { "stop" } else { "start" },
                pid
            );
            if let Ok(item) = MenuItem::with_id(app, id, label, true, None::<&str>) {
                let _ = frp_submenu.append(&item);
            }
        }
    }

    Menu::with_items(
        app,
        &[
            &show_item,
            &palette_item,
            &settings_item,
            &sep1,
            &search_item,
            &clip_quick_item,
            &clip_open_item,
            &clip_privacy_item,
            &frp_item,
            &frp_submenu,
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

struct TrayContext {
    locale: String,
    active_tasks: usize,
    autostart: bool,
    frp_summary: (usize, usize, usize),
    frp_profiles: Vec<(String, String, bool)>,
    clip_summary: (usize, bool),
}

fn current_tray_context(app: &AppHandle) -> TrayContext {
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

    let (frp_summary, frp_profiles) = app
        .try_state::<crate::modules::frp::FrpModuleState>()
        .map(|s| (s.tray_summary(), s.list_tray_profiles()))
        .unwrap_or(((0, 0, 0), vec![]));

    let clip_summary = app
        .try_state::<crate::modules::clipboard::ClipboardModuleState>()
        .map(|s| {
            let (_st, _en, cnt, priv_on) = s.tray_summary();
            (cnt, priv_on)
        })
        .unwrap_or((0, false));

    TrayContext {
        locale,
        active_tasks,
        autostart,
        frp_summary,
        frp_profiles,
        clip_summary,
    }
}

fn format_tray_signature(ctx: &TrayContext) -> String {
    let prof_sig: String = ctx
        .frp_profiles
        .iter()
        .map(|(id, name, run)| format!("{id}:{name}:{run}"))
        .collect::<Vec<_>>()
        .join(",");
    format!(
        "{}|{}|{}|{}-{}-{}|{}|{}|{prof_sig}",
        ctx.locale,
        ctx.active_tasks,
        ctx.autostart,
        ctx.frp_summary.0,
        ctx.frp_summary.1,
        ctx.frp_summary.2,
        ctx.clip_summary.0,
        ctx.clip_summary.1,
    )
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

    let ctx = current_tray_context(app);
    let signature = format_tray_signature(&ctx);

    let menu = match build_tray_menu(
        app,
        &ctx.locale,
        ctx.active_tasks,
        ctx.autostart,
        ctx.frp_summary,
        &ctx.frp_profiles,
        ctx.clip_summary,
    ) {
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
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if let Some(rest) = id.strip_prefix("frp.toggle.") {
                if let Some((act, pid)) = rest.split_once(':') {
                    let app_c = app.clone();
                    let pid_owned = pid.to_string();
                    let act_owned = act.to_string();
                    tauri::async_runtime::spawn(async move {
                        if let Some(frp) = app_c.try_state::<crate::modules::frp::FrpModuleState>()
                        {
                            if let Ok(sup) = frp.supervisor() {
                                if act_owned == "stop" {
                                    let _ = sup.stop_profile(&app_c, &pid_owned).await;
                                } else {
                                    let _ = sup.start_profile(&app_c, &pid_owned, 0).await;
                                }
                            }
                        }
                    });
                }
                return;
            }
            match id {
                "tray.show" => wake_main_window(app),
                "tray.launcher" => crate::core::window::toggle_launcher(app),
                "tray.clipboardQuickPaste" => {
                    crate::core::window::toggle_or_open_quick_paste(app);
                }
                "tray.clipboard" => {
                    wake_main_window(app);
                    let _ = app.emit(EVENT_COMMAND_TRIGGERED, "clipboard.open");
                }
                "tray.clipboardPrivacy" => {
                    if let Some(clip) =
                        app.try_state::<crate::modules::clipboard::ClipboardModuleState>()
                    {
                        let _ = clip.toggle_privacy_mode_from_tray(15);
                    }
                }
                "tray.frp" => {
                    wake_main_window(app);
                    let _ = app.emit(EVENT_COMMAND_TRIGGERED, "frp.open");
                }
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
            }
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
    let ctx = current_tray_context(app);
    let signature = format_tray_signature(&ctx);

    if let Some(state) = app.try_state::<TrayManagerState>() {
        if let Ok(guard) = state.inner.lock() {
            if guard.last_signature == signature {
                return;
            }
        }
    }

    if let Ok(menu) = build_tray_menu(
        app,
        &ctx.locale,
        ctx.active_tasks,
        ctx.autostart,
        ctx.frp_summary,
        &ctx.frp_profiles,
        ctx.clip_summary,
    ) {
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
