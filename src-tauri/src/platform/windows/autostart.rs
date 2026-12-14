use serde::Serialize;
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_autostart::ManagerExt;

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::settings::{
    broadcast_settings_state, SettingsManagerState, UpdateGeneralSettingsRequest,
};
use crate::core::tray::refresh_tray_menu;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutostartStatusDto {
    pub supported: bool,
    pub os_enabled: bool,
    pub user_preference: bool,
    pub mismatch: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_reason: Option<String>,
}

pub fn query_os_autostart_enabled(app: &AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|err| err.to_string())
}

#[tauri::command]
pub fn autostart_get_status(
    app: AppHandle,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<AutostartStatusDto> {
    let general = settings.general_snapshot()?;
    match query_os_autostart_enabled(&app) {
        Ok(os_enabled) => Ok(AutostartStatusDto {
            supported: true,
            os_enabled,
            user_preference: general.launch_on_boot,
            mismatch: os_enabled != general.launch_on_boot,
            error_reason: None,
        }),
        Err(err) => Ok(AutostartStatusDto {
            supported: false,
            os_enabled: false,
            user_preference: general.launch_on_boot,
            mismatch: general.launch_on_boot,
            error_reason: Some(err),
        }),
    }
}

#[tauri::command]
pub fn autostart_set_enabled(
    app: AppHandle,
    window: WebviewWindow,
    settings: State<'_, SettingsManagerState>,
    enabled: bool,
) -> AppResult<AutostartStatusDto> {
    let manager = app.autolaunch();
    let op_res = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };

    if let Err(err) = op_res {
        return Err(AppError::new(ErrorCode::NotSupported)
            .with_params(serde_json::json!({ "detail": err.to_string() })));
    }

    // Re-read real OS registration state rather than trusting requested boolean blindly.
    let actual_os_enabled = query_os_autostart_enabled(&app).unwrap_or(enabled);
    let origin = Some(window.label().to_string());
    let (dto, changed) = settings.update_general(
        UpdateGeneralSettingsRequest {
            default_start_route: None,
            restore_last_workspace: None,
            last_visited_route: None,
            record_recent_modules: None,
            restore_window_bounds: None,
            restore_window_maximized: None,
            launch_on_boot: Some(actual_os_enabled),
            start_minimized: None,
            start_in_tray: None,
            close_behavior: None,
            tray_enabled: None,
            background_prompt_shown: None,
        },
        origin,
    )?;

    if changed {
        broadcast_settings_state(&app, &dto);
    }
    refresh_tray_menu(&app);

    Ok(AutostartStatusDto {
        supported: true,
        os_enabled: actual_os_enabled,
        user_preference: dto.general.launch_on_boot,
        mismatch: actual_os_enabled != dto.general.launch_on_boot,
        error_reason: None,
    })
}
