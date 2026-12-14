use tauri::{Emitter, Manager, WindowEvent};

use crate::core::density::DensityManagerState;
use crate::core::effects::EffectsManagerState;
use crate::core::events::EVENT_WINDOW_STATE_CHANGED;
use crate::core::locale::{apply_native_chrome_locale_to_window, LocaleManagerState};
use crate::core::logging::{log_event, LogLevel};
use crate::core::settings::SettingsManagerState;
use crate::core::theme::{
    apply_native_theme_to_window, broadcast_theme_state, ResolvedTheme, ThemeManagerState,
};
use crate::core::window::{
    emit_window_closed, emit_window_focused, LayoutManagerState, WindowManagerState,
    MAIN_WINDOW_LABEL,
};
use crate::platform::windows::display::{clamp_bounds_to_monitors, collect_monitor_infos};
use crate::platform::windows::locale::detect_windows_user_locale;
use crate::platform::windows::material::apply_native_window_backdrop;
use crate::platform::windows::theme::detect_windows_system_theme;
use crate::platform::windows::window::{apply_clamped_window_bounds, read_window_logical_bounds};

pub fn run() {
    log_event(
        LogLevel::Info,
        "core::lifecycle",
        "Starting Desktop Tools application",
    );

    let builder = tauri::Builder::default()
        .setup(|app| {
            let config_dir = app.path().app_config_dir().ok();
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

            if let Some(main_window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
                let placement = window_state.saved_main_placement();
                let general_prefs = settings_state.general_snapshot().unwrap_or_default();
                if general_prefs.restore_window_bounds {
                    if let Some(saved_bounds) = placement.main_bounds {
                        let monitors = collect_monitor_infos(&main_window);
                        let clamped = clamp_bounds_to_monitors(saved_bounds, &monitors, 800, 600);
                        apply_clamped_window_bounds(&main_window, clamped);
                    }
                }
                if placement.main_always_on_top {
                    let _ = main_window.set_always_on_top(true);
                }
                if general_prefs.restore_window_maximized && placement.main_maximized {
                    let _ = main_window.maximize();
                }

                if let Ok(theme_snap) = theme_state.snapshot(None) {
                    apply_native_theme_to_window(&main_window, theme_snap.mode);
                    let effective = apply_native_window_backdrop(
                        &main_window,
                        placement.native_backdrop,
                        theme_snap.mode,
                        theme_snap.system_theme,
                    );
                    window_state.set_native_backdrop_pref(MAIN_WINDOW_LABEL, effective);
                }
                if let Ok(locale_snap) = locale_state.snapshot(None) {
                    apply_native_chrome_locale_to_window(&main_window, locale_snap.resolved_locale);
                }

                let _ = main_window.show();
                let _ = main_window.set_focus();
            }

            app.manage(theme_state);
            app.manage(locale_state);
            app.manage(density_state);
            app.manage(effects_state);
            app.manage(window_state);
            app.manage(layout_state);
            app.manage(settings_state);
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
                    if let Some(web_win) = app_handle.get_webview_window(&label) {
                        let is_minimized = web_win.is_minimized().unwrap_or(false);
                        let is_maximized = web_win.is_maximized().unwrap_or(false);
                        if !is_minimized {
                            if let Some(window_mgr) = app_handle.try_state::<WindowManagerState>() {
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
                WindowEvent::CloseRequested { .. } => {
                    if label == MAIN_WINDOW_LABEL {
                        // Cleanly close secondary windows when main application window exits
                        let other_windows: Vec<_> = app_handle
                            .webview_windows()
                            .into_iter()
                            .filter(|(other_label, _)| other_label != MAIN_WINDOW_LABEL)
                            .map(|(_, win)| win)
                            .collect();
                        for win in other_windows {
                            let _ = win.close();
                        }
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
