use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

use crate::core::density::DensityManagerState;
use crate::core::effects::EffectsManagerState;
use crate::core::error::AppResult;
use crate::core::events::{
    EVENT_EXIT_CONFIRMATION, EVENT_HIDDEN_TO_TRAY, EVENT_SINGLE_INSTANCE,
    EVENT_WINDOW_STATE_CHANGED,
};
use crate::core::locale::{apply_native_chrome_locale_to_window, LocaleManagerState};
use crate::core::logging::{log_event, LogLevel};
use crate::core::settings::SettingsManagerState;
use crate::core::shortcuts::{
    build_global_shortcut_plugin, unregister_all_global_shortcuts, wake_main_window,
    ShortcutManagerState,
};
use crate::core::tasks::TaskManagerState;
use crate::core::theme::{
    apply_native_theme_to_window, broadcast_theme_state, ResolvedTheme, ThemeManagerState,
};
use crate::core::tray::{destroy_system_tray, ensure_system_tray, TrayManagerState};
use crate::core::window::{
    emit_window_closed, emit_window_focused, is_valid_identifier, LayoutManagerState,
    WindowManagerState, MAIN_WINDOW_LABEL,
};
use crate::platform::windows::display::{clamp_bounds_to_monitors, collect_monitor_infos};
use crate::platform::windows::locale::detect_windows_user_locale;
use crate::platform::windows::material::apply_native_window_backdrop;
use crate::platform::windows::theme::detect_windows_system_theme;
use crate::platform::windows::window::{apply_clamped_window_bounds, read_window_logical_bounds};
use crate::storage::settings::load_settings;

#[derive(Debug, Default)]
pub struct LifecycleState {
    exiting: AtomicBool,
    launch_args: Mutex<Vec<String>>,
}

impl LifecycleState {
    pub fn is_exiting(&self) -> bool {
        self.exiting.load(Ordering::SeqCst)
    }

    pub fn mark_exiting(&self) {
        self.exiting.store(true, Ordering::SeqCst);
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SingleInstancePayload {
    pub args: Vec<String>,
    pub wake_main: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExitConfirmationPayload {
    pub close_behavior: String,
    pub tray_active: bool,
    pub active_task_count: usize,
    pub can_hide_to_tray: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LifecycleStatusDto {
    pub single_instance_active: bool,
    pub launch_args: Vec<String>,
    pub tray_active: bool,
    pub active_task_count: usize,
}

/// Strictly validates external launch arguments from CLI or single-instance forwarding.
/// Rejects arbitrary URLs, shell arguments, or unrecognized tokens.
pub fn sanitize_launch_args<I, S>(raw_args: I) -> Vec<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut sanitized = Vec::new();
    for raw in raw_args {
        let arg = raw.as_ref().trim();
        match arg {
            "--autostart" | "--minimized" | "--tray" => {
                if !sanitized.iter().any(|existing| existing == arg) {
                    sanitized.push(arg.to_string());
                }
            }
            _ if arg.starts_with("--module=") => {
                let module_id = arg.trim_start_matches("--module=").trim();
                if is_valid_identifier(module_id) {
                    sanitized.push(format!("--module={module_id}"));
                }
            }
            _ => {}
        }
    }
    sanitized
}

pub fn request_clean_exit(app: &AppHandle, force: bool) {
    let active_tasks = app
        .try_state::<TaskManagerState>()
        .map(|s| s.active_count())
        .unwrap_or(0);

    if !force && active_tasks > 0 {
        let close_behavior = app
            .try_state::<SettingsManagerState>()
            .and_then(|s| s.general_snapshot().ok())
            .map(|g| g.close_behavior)
            .unwrap_or_else(|| "ask".to_string());
        let tray_active = app
            .try_state::<TrayManagerState>()
            .map(|s| s.is_active())
            .unwrap_or(false);
        wake_main_window(app);
        let _ = app.emit(
            EVENT_EXIT_CONFIRMATION,
            ExitConfirmationPayload {
                close_behavior,
                tray_active,
                active_task_count: active_tasks,
                can_hide_to_tray: tray_active,
            },
        );
        return;
    }

    if let Some(lifecycle) = app.try_state::<LifecycleState>() {
        lifecycle.mark_exiting();
    }

    if let Some(tasks) = app.try_state::<TaskManagerState>() {
        tasks.cancel_all_for_exit();
    }

    if let Some(monitor) = app.try_state::<crate::modules::monitor::MonitorModuleState>() {
        monitor.shutdown();
    }

    if let Some(frp) = app.try_state::<crate::modules::frp::FrpModuleState>() {
        frp.shutdown();
    }

    if let Some(clip) = app.try_state::<crate::modules::clipboard::ClipboardModuleState>() {
        clip.shutdown();
    }

    unregister_all_global_shortcuts(app);
    destroy_system_tray(app);

    let all_windows: Vec<_> = app.webview_windows().into_values().collect();
    for win in all_windows {
        let _ = win.close();
    }

    log_event(
        LogLevel::Info,
        "core::lifecycle",
        "Desktop Tools shutting down cleanly",
    );
    app.exit(0);
}

#[tauri::command]
pub fn app_request_exit(app: AppHandle, force: bool) -> AppResult<()> {
    request_clean_exit(&app, force);
    Ok(())
}

#[tauri::command]
pub fn app_get_lifecycle_status(
    app: AppHandle,
    lifecycle: State<'_, LifecycleState>,
    tray_state: State<'_, TrayManagerState>,
    task_state: State<'_, TaskManagerState>,
) -> AppResult<LifecycleStatusDto> {
    let args = lifecycle
        .launch_args
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let tray_status = tray_state.snapshot()?;
    let _ = app;
    Ok(LifecycleStatusDto {
        single_instance_active: true,
        launch_args: args,
        tray_active: tray_status.active,
        active_task_count: task_state.active_count(),
    })
}

pub fn run() {
    log_event(
        LogLevel::Info,
        "core::lifecycle",
        "Starting Desktop Tools application",
    );

    let initial_launch_args = sanitize_launch_args(std::env::args().skip(1));

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let safe_args = sanitize_launch_args(argv.iter().skip(1));
            let silent = safe_args
                .iter()
                .any(|a| a == "--tray" || a == "--minimized");
            if !silent {
                wake_main_window(app);
            }
            let _ = app.emit(
                EVENT_SINGLE_INSTANCE,
                SingleInstancePayload {
                    args: safe_args,
                    wake_main: !silent,
                },
            );
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(build_global_shortcut_plugin())
        .setup(move |app| {
            let config_dir = app.path().app_config_dir().ok();
            let loaded_settings = config_dir.as_deref().map(load_settings).unwrap_or_default();

            let initial_system_theme = detect_windows_system_theme().unwrap_or_else(|| {
                app.get_webview_window(MAIN_WINDOW_LABEL)
                    .and_then(|win| win.theme().ok())
                    .map(ResolvedTheme::from)
                    .unwrap_or(ResolvedTheme::Light)
            });

            let theme_state =
                ThemeManagerState::initialize(config_dir.clone(), initial_system_theme);
            let detected_locale = detect_windows_user_locale();
            let locale_state = LocaleManagerState::initialize(config_dir.clone(), detected_locale);
            let density_state = DensityManagerState::initialize(config_dir.clone());
            let effects_state = EffectsManagerState::initialize(config_dir.clone());
            let window_state = WindowManagerState::initialize(config_dir.clone());
            let layout_state = LayoutManagerState::initialize(config_dir.clone());
            let settings_state = SettingsManagerState::initialize(config_dir);
            let shortcut_state = ShortcutManagerState::new();
            let tray_state = TrayManagerState::default();
            let task_state = TaskManagerState::default();
            let lifecycle_state = LifecycleState {
                exiting: AtomicBool::new(false),
                launch_args: Mutex::new(initial_launch_args.clone()),
            };

            let general_prefs = settings_state.general_snapshot().unwrap_or_default();

            app.manage(theme_state);
            app.manage(locale_state);
            app.manage(density_state);
            app.manage(effects_state);
            app.manage(window_state);
            app.manage(layout_state);
            app.manage(settings_state);
            app.manage(shortcut_state);
            app.manage(tray_state);
            app.manage(task_state);
            app.manage(lifecycle_state);
            app.manage(crate::modules::process::ProcessModuleState::default());
            app.manage(crate::modules::monitor::MonitorModuleState::default());
            if let Some(mon) = app.try_state::<crate::modules::monitor::MonitorModuleState>() {
                mon.initialize(app.handle());
            }
            app.manage(crate::modules::frp::FrpModuleState::default());
            if let Some(frp) = app.try_state::<crate::modules::frp::FrpModuleState>() {
                frp.initialize(app.handle());
            }
            app.manage(crate::modules::api_debugger::ApiDebuggerState::default());
            crate::modules::launcher::start(app.handle());
            app.manage(crate::modules::clipboard::ClipboardModuleState::default());
            if let Some(clip) = app.try_state::<crate::modules::clipboard::ClipboardModuleState>() {
                clip.initialize(app.handle());
            }

            let tray_status = ensure_system_tray(app.handle(), general_prefs.tray_enabled);
            if let Some(shortcuts) = app.try_state::<ShortcutManagerState>() {
                shortcuts.sync_from_settings(app.handle(), &loaded_settings);
            }

            if let Some(main_window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
                if let Some(win_mgr) = app.try_state::<WindowManagerState>() {
                    let placement = win_mgr.saved_main_placement();
                    if general_prefs.restore_window_bounds {
                        if let Some(saved_bounds) = placement.main_bounds {
                            let monitors = collect_monitor_infos(&main_window);
                            let clamped =
                                clamp_bounds_to_monitors(saved_bounds, &monitors, 800, 600);
                            apply_clamped_window_bounds(&main_window, clamped);
                        }
                    }
                    if placement.main_always_on_top {
                        let _ = main_window.set_always_on_top(true);
                    }
                    if general_prefs.restore_window_maximized && placement.main_maximized {
                        let _ = main_window.maximize();
                    }

                    if let Some(theme_mgr) = app.try_state::<ThemeManagerState>() {
                        if let Ok(theme_snap) = theme_mgr.snapshot(None) {
                            apply_native_theme_to_window(&main_window, theme_snap.mode);
                            let effective = apply_native_window_backdrop(
                                &main_window,
                                placement.native_backdrop,
                                theme_snap.mode,
                                theme_snap.system_theme,
                            );
                            win_mgr.set_native_backdrop_pref(MAIN_WINDOW_LABEL, effective);
                        }
                    }
                }

                if let Some(locale_mgr) = app.try_state::<LocaleManagerState>() {
                    if let Ok(locale_snap) = locale_mgr.snapshot(None) {
                        apply_native_chrome_locale_to_window(
                            &main_window,
                            locale_snap.resolved_locale,
                        );
                    }
                }

                let is_autostart = initial_launch_args.iter().any(|a| a == "--autostart");
                let force_tray = initial_launch_args.iter().any(|a| a == "--tray");
                let force_min = initial_launch_args.iter().any(|a| a == "--minimized");

                if (force_tray || (is_autostart && general_prefs.start_in_tray))
                    && tray_status.active
                {
                    let _ = main_window.hide();
                } else if force_min || (is_autostart && general_prefs.start_minimized) {
                    let _ = main_window.show();
                    let _ = main_window.minimize();
                } else {
                    let _ = main_window.show();
                    let _ = main_window.set_focus();
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            let app_handle = window.app_handle();
            let label = window.label().to_string();

            match event {
                WindowEvent::ThemeChanged(native_theme) => {
                    if let Some(theme_state) = app_handle.try_state::<ThemeManagerState>() {
                        let observed = detect_windows_system_theme()
                            .unwrap_or_else(|| ResolvedTheme::from(*native_theme));
                        if let Ok((dto, true)) = theme_state.update_system_theme(observed, None) {
                            if dto.mode == crate::storage::settings::ThemeMode::System {
                                if let Some(window_mgr) =
                                    app_handle.try_state::<WindowManagerState>()
                                {
                                    let backdrop = window_mgr.active_native_backdrop();
                                    if let Some(main_win) =
                                        app_handle.get_webview_window(MAIN_WINDOW_LABEL)
                                    {
                                        apply_native_window_backdrop(
                                            &main_win,
                                            backdrop,
                                            dto.mode,
                                            dto.system_theme,
                                        );
                                    }
                                }
                            }
                            broadcast_theme_state(app_handle, &dto);
                        }
                    }
                }
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                    // The launcher commits only completed user moves/resizes via
                    // WM_EXITSIZEMOVE. Automatic centering must not replace the saved position.
                    if label == "launcher" {
                        return;
                    }
                    if let Some(web_win) = app_handle.get_webview_window(&label) {
                        let is_minimized = web_win.is_minimized().unwrap_or(false);
                        let is_maximized = web_win.is_maximized().unwrap_or(false);
                        if !is_minimized {
                            if let Some(window_mgr) = app_handle.try_state::<WindowManagerState>() {
                                if label == "floating-monitor"
                                    && window_mgr.floating_frame_interacting()
                                {
                                    return;
                                }
                                if let Some(bounds) = read_window_logical_bounds(&web_win) {
                                    window_mgr.record_window_bounds(&label, bounds, is_maximized);
                                }
                                if let Some(dto) = window_mgr.build_state_dto(&web_win) {
                                    let _ = app_handle.emit(EVENT_WINDOW_STATE_CHANGED, dto);
                                }
                            }
                        }
                    }
                }
                WindowEvent::Focused(focused) => {
                    if label == "launcher" && !*focused {
                        let _ = window.hide();
                    }
                    if *focused {
                        if let Some(live_os) = detect_windows_system_theme() {
                            if let Some(theme_state) = app_handle.try_state::<ThemeManagerState>() {
                                if let Ok((dto, true)) =
                                    theme_state.update_system_theme(live_os, None)
                                {
                                    if dto.mode == crate::storage::settings::ThemeMode::System {
                                        if let Some(window_mgr) =
                                            app_handle.try_state::<WindowManagerState>()
                                        {
                                            let backdrop = window_mgr.active_native_backdrop();
                                            if let Some(main_win) =
                                                app_handle.get_webview_window(MAIN_WINDOW_LABEL)
                                            {
                                                apply_native_window_backdrop(
                                                    &main_win,
                                                    backdrop,
                                                    dto.mode,
                                                    dto.system_theme,
                                                );
                                            }
                                        }
                                    }
                                    broadcast_theme_state(app_handle, &dto);
                                }
                            }
                        }
                    }
                    if let Some(window_mgr) = app_handle.try_state::<WindowManagerState>() {
                        if *focused {
                            emit_window_focused(app_handle, &window_mgr, &label);
                        }
                        if let Some(web_win) = app_handle.get_webview_window(&label) {
                            if let Some(dto) = window_mgr.build_state_dto(&web_win) {
                                let _ = app_handle.emit(EVENT_WINDOW_STATE_CHANGED, dto);
                            }
                        }
                    }
                }
                WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, position })
                    if label == MAIN_WINDOW_LABEL =>
                {
                    if let Some(api) =
                        app_handle.try_state::<crate::modules::api_debugger::ApiDebuggerState>()
                    {
                        api.note_drop(paths);
                        let _ = app_handle.emit_to(
                            MAIN_WINDOW_LABEL,
                            "app:api-user-drop",
                            (position.x, position.y),
                        );
                    }
                }
                WindowEvent::CloseRequested { api, .. } => {
                    if label == "launcher" {
                        api.prevent_close();
                        let _ = window.hide();
                        return;
                    }
                    if label == MAIN_WINDOW_LABEL {
                        let already_exiting = app_handle
                            .try_state::<LifecycleState>()
                            .map(|s| s.is_exiting())
                            .unwrap_or(false);
                        if already_exiting {
                            return;
                        }

                        let close_behavior = app_handle
                            .try_state::<SettingsManagerState>()
                            .and_then(|s| s.general_snapshot().ok())
                            .map(|g| g.close_behavior)
                            .unwrap_or_else(|| "ask".to_string());
                        let tray_active = app_handle
                            .try_state::<TrayManagerState>()
                            .map(|s| s.is_active())
                            .unwrap_or(false);
                        let active_task_count = app_handle
                            .try_state::<TaskManagerState>()
                            .map(|s| s.active_count())
                            .unwrap_or(0);

                        if close_behavior == "minimize-to-tray" && tray_active {
                            api.prevent_close();
                            if let Some(win) = app_handle.get_webview_window(MAIN_WINDOW_LABEL) {
                                let _ = win.hide();
                                let _ = app_handle.emit(EVENT_HIDDEN_TO_TRAY, true);
                            }
                            return;
                        }

                        if close_behavior == "exit" && active_task_count == 0 {
                            api.prevent_close();
                            request_clean_exit(app_handle, true);
                            return;
                        }

                        // Ask user via ExitConfirmationDialog (when "ask", active tasks > 0, or tray unavailable)
                        api.prevent_close();
                        let _ = app_handle.emit(
                            EVENT_EXIT_CONFIRMATION,
                            ExitConfirmationPayload {
                                close_behavior,
                                tray_active,
                                active_task_count,
                                can_hide_to_tray: tray_active,
                            },
                        );
                    }
                }
                WindowEvent::Destroyed => {
                    if let Some(window_mgr) = app_handle.try_state::<WindowManagerState>() {
                        if let Some(kind) = window_mgr.unregister_window(&label) {
                            emit_window_closed(app_handle, &label, kind);
                        }
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            crate::core::app::commands::ping,
            crate::core::app::commands::get_runtime_info,
            crate::core::theme::theme_get_state,
            crate::core::theme::theme_set_mode,
            crate::core::theme::theme_sync_system_theme,
            crate::core::theme::theme_open_preview_window,
            crate::core::locale::locale_get_state,
            crate::core::locale::locale_set_mode,
            crate::core::locale::locale_sync_system_locale,
            crate::core::locale::locale_get_native_labels,
            crate::core::locale::locale_open_preview_window,
            crate::core::density::density_get_state,
            crate::core::density::density_set_mode,
            crate::core::density::density_reset_default,
            crate::core::effects::effects_get_state,
            crate::core::effects::effects_update_state,
            crate::core::effects::effects_reset_default,
            crate::core::window::window_open,
            crate::core::window::window_close,
            crate::core::window::window_focus,
            crate::core::window::window_show,
            crate::core::window::window_hide,
            crate::core::window::window_minimize,
            crate::core::window::window_toggle_maximize,
            crate::core::window::window_set_always_on_top,
            crate::core::window::window_set_ignore_cursor_events,
            crate::core::window::window_set_bounds,
            crate::core::window::window_get_state,
            crate::core::window::window_list,
            crate::core::window::window_list_monitors,
            crate::core::window::window_get_native_material_support,
            crate::core::window::window_set_native_material,
            crate::core::window::layout_get_state,
            crate::core::window::layout_update_state,
            crate::core::window::layout_update_module_state,
            crate::core::window::layout_reset_default,
            crate::core::settings::settings_get_state,
            crate::core::settings::settings_update_general,
            crate::core::settings::settings_update_appearance,
            crate::core::settings::settings_update_locale_format,
            crate::core::settings::settings_update_accessibility,
            crate::core::settings::settings_update_developer,
            crate::core::settings::settings_update_shortcuts,
            crate::core::settings::settings_update_notifications,
            crate::core::settings::settings_update_tasks,
            crate::core::settings::settings_update_module_config,
            crate::core::settings::settings_reset_category,
            crate::core::settings::settings_get_storage_info,
            crate::core::settings::settings_open_storage_dir,
            crate::core::settings::settings_clear_storage_dir,
            crate::core::settings::settings_build_export_bundle,
            crate::core::settings::settings_export_with_dialog,
            crate::core::settings::settings_preview_import_bundle,
            crate::core::settings::settings_pick_import_file_with_dialog,
            crate::core::settings::settings_apply_import_bundle,
            crate::core::shortcuts::shortcut_list_global,
            crate::core::shortcuts::shortcut_update_global,
            crate::core::tray::tray_get_status,
            crate::core::tray::tray_set_enabled,
            crate::core::tray::tray_hide_main_window,
            crate::core::notifications::notification_get_capabilities,
            crate::core::notifications::notification_send_native,
            crate::core::tasks::task_list,
            crate::core::tasks::task_create_dev_sample,
            crate::core::tasks::task_cancel,
            crate::core::tasks::task_pause,
            crate::core::tasks::task_resume,
            crate::core::tasks::task_retry,
            crate::core::tasks::task_clear_completed,
            crate::platform::windows::autostart::autostart_get_status,
            crate::platform::windows::autostart::autostart_set_enabled,
            crate::modules::process::commands::process_get_snapshot,
            crate::modules::process::commands::process_get_tree,
            crate::modules::process::commands::process_get_details,
            crate::modules::process::commands::process_get_icon,
            crate::modules::process::commands::process_open_file_location,
            crate::modules::process::commands::process_request_close,
            crate::modules::process::commands::process_terminate,
            crate::modules::process::commands::process_terminate_tree,
            crate::modules::process::commands::port_lookup,
            crate::modules::process::commands::port_diagnose,
            crate::modules::process::commands::port_release,
            crate::modules::process::commands::service_get_details,
            crate::modules::process::commands::service_start,
            crate::modules::process::commands::service_stop,
            crate::modules::process::commands::process_list_operations,
            crate::modules::process::commands::process_clear_operations,
            crate::modules::process::commands::process_export_data,
            crate::modules::monitor::commands::monitor_get_static_info,
            crate::modules::monitor::commands::monitor_get_snapshot,
            crate::modules::monitor::commands::monitor_set_subscription,
            crate::modules::monitor::commands::monitor_remove_subscription,
            crate::modules::monitor::commands::monitor_configure_runtime,
            crate::modules::monitor::commands::monitor_query_history,
            crate::modules::monitor::commands::monitor_query_traffic_summary,
            crate::modules::monitor::commands::monitor_get_db_stats,
            crate::modules::monitor::commands::monitor_clear_history,
            crate::modules::monitor::commands::monitor_export_report,
            crate::modules::monitor::commands::monitor_list_alert_rules,
            crate::modules::monitor::commands::monitor_upsert_alert_rule,
            crate::modules::monitor::commands::monitor_delete_alert_rule,
            crate::modules::monitor::commands::monitor_list_alert_history,
            crate::modules::monitor::commands::monitor_acknowledge_alert,
            crate::modules::monitor::commands::monitor_clear_alert_history,
            crate::modules::monitor::commands::monitor_list_quality_targets,
            crate::modules::monitor::commands::monitor_upsert_quality_target,
            crate::modules::monitor::commands::monitor_delete_quality_target,
            crate::modules::monitor::commands::monitor_get_network_route_overview,
            crate::modules::monitor::commands::monitor_resolve_best_route,
            crate::modules::monitor::commands::monitor_run_ping,
            crate::modules::monitor::commands::monitor_run_tcp_check,
            crate::modules::monitor::commands::monitor_run_dns_lookup,
            crate::modules::monitor::commands::monitor_run_traceroute,
            crate::modules::monitor::commands::monitor_cancel_diagnostic,
            crate::modules::monitor::commands::monitor_get_performance_telemetry,
            crate::modules::frp::commands::frp_get_workspace_snapshot,
            crate::modules::frp::commands::frp_save_server,
            crate::modules::frp::commands::frp_delete_server,
            crate::modules::frp::commands::frp_save_profile,
            crate::modules::frp::commands::frp_delete_profile,
            crate::modules::frp::commands::frp_save_credential,
            crate::modules::frp::commands::frp_reveal_credential,
            crate::modules::frp::commands::frp_delete_credential,
            crate::modules::frp::commands::frp_get_version_capabilities,
            crate::modules::frp::commands::frp_fetch_releases,
            crate::modules::frp::commands::frp_probe_mirrors,
            crate::modules::frp::commands::frp_download_install_version,
            crate::modules::frp::commands::frp_download_by_version,
            crate::modules::frp::commands::frp_import_local_binary,
            crate::modules::frp::commands::frp_get_default_binaries_dir,
            crate::modules::frp::commands::frp_validate_binaries_dir,
            crate::modules::frp::commands::frp_pick_binaries_directory,
            crate::modules::frp::commands::frp_migrate_binaries,
            crate::modules::frp::commands::frp_set_default_version,
            crate::modules::frp::commands::frp_remove_version,
            crate::modules::frp::commands::frp_check_binary_health,
            crate::modules::frp::commands::frp_render_profile_source,
            crate::modules::frp::commands::frp_apply_profile_source,
            crate::modules::frp::commands::frp_validate_profile,
            crate::modules::frp::commands::frp_preview_import_source,
            crate::modules::frp::commands::frp_pick_and_preview_import_file,
            crate::modules::frp::commands::frp_commit_import,
            crate::modules::frp::commands::frp_export_profile,
            crate::modules::frp::commands::frp_start_profile,
            crate::modules::frp::commands::frp_stop_profile,
            crate::modules::frp::commands::frp_restart_profile,
            crate::modules::frp::commands::frp_reload_profile,
            crate::modules::frp::commands::frp_batch_profile_action,
            crate::modules::frp::commands::frp_get_logs,
            crate::modules::frp::commands::frp_clear_logs,
            crate::modules::frp::commands::frp_export_logs,
            crate::modules::frp::commands::frp_run_diagnostics,
            crate::modules::frp::commands::frp_fetch_server_dashboard,
            crate::modules::frp::commands::frp_test_server_dashboard,
            crate::modules::frp::commands::frp_fetch_proxy_traffic,
            crate::modules::frp::commands::frp_list_templates,
            crate::modules::frp::commands::frp_list_profile_history,
            crate::modules::frp::commands::frp_mark_last_known_good,
            crate::modules::frp::commands::frp_restore_config_history,
            crate::modules::frp::commands::frp_pick_directory,
            crate::modules::frp::commands::frp_open_data_dir,
            crate::modules::frp::commands::frp_get_service_status,
            crate::modules::frp::commands::frp_service_action,
            crate::modules::frp::commands::frp_scan_external_processes,
            crate::modules::api_debugger::commands::api_workspace,
            crate::modules::api_debugger::commands::api_save_workspace,
            crate::modules::api_debugger::commands::api_history,
            crate::modules::api_debugger::commands::api_change_history,
            crate::modules::api_debugger::commands::api_history_restore,
            crate::modules::api_debugger::commands::api_history_body,
            crate::modules::api_debugger::commands::api_update_secret,
            crate::modules::api_debugger::commands::api_clipboard,
            crate::modules::api_debugger::commands::api_pick_upload,
            crate::modules::api_debugger::commands::api_dropped_uploads,
            crate::modules::api_debugger::commands::api_dropped_import,
            crate::modules::api_debugger::commands::api_yaml_to_json,
            crate::modules::api_debugger::commands::api_file_text,
            crate::modules::api_debugger::commands::api_preview_request,
            crate::modules::api_debugger::commands::api_send,
            crate::modules::api_debugger::commands::api_cancel,
            crate::modules::api_debugger::commands::api_grpc_methods,
            crate::modules::api_debugger::commands::api_grpc_send,
            crate::modules::api_debugger::commands::api_progress,
            crate::modules::api_debugger::commands::api_read_response,
            crate::modules::api_debugger::commands::api_search_response,
            crate::modules::api_debugger::commands::api_save_response,
            crate::modules::api_debugger::commands::api_cookies,
            crate::modules::api_debugger::commands::api_cookie_edit,
            crate::modules::api_debugger::commands::api_cookie_remove,
            crate::modules::api_debugger::commands::api_ws_connect,
            crate::modules::api_debugger::commands::api_ws_snapshot,
            crate::modules::api_debugger::commands::api_ws_action,
            crate::modules::api_debugger::commands::api_oauth_exchange,
            crate::modules::api_debugger::commands::api_oauth_cancel,
            crate::modules::api_debugger::commands::api_runner_start,
            crate::modules::api_debugger::commands::api_runner_status,
            crate::modules::api_debugger::commands::api_runner_control,
            crate::modules::launcher::search,
            crate::modules::launcher::control,
            crate::modules::launcher::operation,
            crate::modules::launcher::catalog,
            crate::modules::clipboard::commands::clipboard_get_status,
            crate::modules::clipboard::commands::clipboard_get_settings,
            crate::modules::clipboard::commands::clipboard_update_settings,
            crate::modules::clipboard::commands::clipboard_set_paused,
            crate::modules::clipboard::commands::clipboard_list_items,
            crate::modules::clipboard::commands::clipboard_get_item_detail,
            crate::modules::clipboard::commands::clipboard_create_manual_item,
            crate::modules::clipboard::commands::clipboard_paste_item,
            crate::modules::clipboard::commands::clipboard_paste_raw_text,
            crate::modules::clipboard::commands::clipboard_merge_and_paste,
            crate::modules::clipboard::commands::clipboard_update_flags,
            crate::modules::clipboard::commands::clipboard_update_tags_and_notes,
            crate::modules::clipboard::commands::clipboard_edit_item_text,
            crate::modules::clipboard::commands::clipboard_soft_delete_items,
            crate::modules::clipboard::commands::clipboard_restore_items,
            crate::modules::clipboard::commands::clipboard_permanent_delete_items,
            crate::modules::clipboard::commands::clipboard_empty_trash,
            crate::modules::clipboard::commands::clipboard_clear_all_history,
            crate::modules::clipboard::commands::clipboard_list_collections,
            crate::modules::clipboard::commands::clipboard_save_collection,
            crate::modules::clipboard::commands::clipboard_delete_collection,
            crate::modules::clipboard::commands::clipboard_list_tags,
            crate::modules::clipboard::commands::clipboard_list_snippets,
            crate::modules::clipboard::commands::clipboard_save_snippet,
            crate::modules::clipboard::commands::clipboard_delete_snippet,
            crate::modules::clipboard::commands::clipboard_render_and_paste_snippet,
            crate::modules::clipboard::commands::clipboard_list_transforms,
            crate::modules::clipboard::commands::clipboard_execute_transform,
            crate::modules::clipboard::commands::clipboard_convert_image,
            crate::modules::clipboard::commands::clipboard_copy_resized_image,
            crate::modules::clipboard::commands::clipboard_save_image_with_dialog,
            crate::modules::clipboard::commands::clipboard_open_file_location,
            crate::modules::clipboard::commands::clipboard_list_paste_queue,
            crate::modules::clipboard::commands::clipboard_set_paste_queue,
            crate::modules::clipboard::commands::clipboard_set_paste_queue_texts,
            crate::modules::clipboard::commands::clipboard_advance_paste_queue,
            crate::modules::clipboard::commands::clipboard_clear_paste_queue,
            crate::modules::clipboard::commands::clipboard_get_stats,
            crate::modules::clipboard::commands::clipboard_export_with_dialog,
            crate::modules::clipboard::commands::clipboard_pick_and_preview_import,
            crate::modules::clipboard::commands::clipboard_preview_import,
            crate::modules::clipboard::commands::clipboard_commit_import,
            crate::modules::clipboard::commands::clipboard_open_data_dir,
            app_request_exit,
            app_get_lifecycle_status,
        ]);

    if let Err(err) = builder.run(tauri::generate_context!()) {
        log_event(
            LogLevel::Error,
            "core::lifecycle",
            &format!("Application runtime terminated with error: {err}"),
        );
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_external_launch_args_strictly() {
        let out = sanitize_launch_args([
            "--autostart",
            "--module=process",
            "--module=../evil",
            "--exec=cmd.exe",
            "https://evil.invalid",
            "--minimized",
            "--autostart",
        ]);
        assert_eq!(out, vec!["--autostart", "--module=process", "--minimized"]);
    }
}
