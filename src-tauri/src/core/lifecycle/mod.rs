use tauri::{Manager, WindowEvent};

use crate::core::density::DensityManagerState;
use crate::core::effects::EffectsManagerState;
use crate::core::locale::{apply_native_chrome_locale_to_window, LocaleManagerState};
use crate::core::logging::{log_event, LogLevel};
use crate::core::theme::{
    apply_native_theme_to_window, broadcast_theme_state, ResolvedTheme, ThemeManagerState,
};
use crate::platform::windows::locale::detect_windows_user_locale;

pub fn run() {
    log_event(
        LogLevel::Info,
        "core::lifecycle",
        "Starting Desktop Tools application",
    );

    let builder = tauri::Builder::default()
        .setup(|app| {
            let config_dir = app.path().app_config_dir().ok();
            let initial_system_theme = app
                .get_webview_window("main")
                .and_then(|win| win.theme().ok())
                .map(ResolvedTheme::from)
                .unwrap_or(ResolvedTheme::Light);

            let theme_state =
                ThemeManagerState::initialize(config_dir.clone(), initial_system_theme);
            let detected_locale = detect_windows_user_locale();
            let locale_state = LocaleManagerState::initialize(config_dir.clone(), detected_locale);
            let density_state = DensityManagerState::initialize(config_dir.clone());
            let effects_state = EffectsManagerState::initialize(config_dir);

            if let Some(main_window) = app.get_webview_window("main") {
                if let Ok(theme_snap) = theme_state.snapshot(None) {
                    apply_native_theme_to_window(&main_window, theme_snap.mode);
                }
                if let Ok(locale_snap) = locale_state.snapshot(None) {
                    apply_native_chrome_locale_to_window(&main_window, locale_snap.resolved_locale);
                }
            }

            app.manage(theme_state);
            app.manage(locale_state);
            app.manage(density_state);
            app.manage(effects_state);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::ThemeChanged(native_theme) = event {
                let app_handle = window.app_handle();
                if let Some(theme_state) = app_handle.try_state::<ThemeManagerState>() {
                    let observed = ResolvedTheme::from(*native_theme);
                    if let Ok(Some(dto)) = theme_state.handle_window_theme_event(observed) {
                        broadcast_theme_state(app_handle, &dto);
                    }
                }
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
