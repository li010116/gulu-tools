use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_notification::{NotificationExt, PermissionState};

use crate::core::error::AppResult;
use crate::core::logging::{log_event, LogLevel};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationCapabilitiesDto {
    pub native_supported: bool,
    pub permission_state: String,
    pub supports_action_buttons: bool,
    pub supports_sound: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeNotificationResultDto {
    pub delivered: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

fn sanitize_notification_text(raw: &str, max_chars: usize) -> String {
    let trimmed = raw.trim();
    let mut sanitized = trimmed.to_string();
    for marker in ["password=", "token=", "api_key=", "apikey=", "Bearer "] {
        if let Some(idx) = sanitized
            .to_ascii_lowercase()
            .find(&marker.to_ascii_lowercase())
        {
            sanitized.truncate(idx);
            sanitized.push_str("[REDACTED]");
        }
    }
    sanitized.chars().take(max_chars).collect()
}

#[tauri::command]
pub fn notification_get_capabilities(app: AppHandle) -> AppResult<NotificationCapabilitiesDto> {
    let perm = match app.notification().permission_state() {
        Ok(PermissionState::Granted) => "granted",
        Ok(PermissionState::Denied) => "denied",
        Ok(PermissionState::Prompt) => "prompt",
        Ok(PermissionState::PromptWithRationale) => "prompt-with-rationale",
        Err(_) => "unknown",
    };

    Ok(NotificationCapabilitiesDto {
        native_supported: true,
        permission_state: perm.to_string(),
        supports_action_buttons: false,
        supports_sound: true,
    })
}

#[tauri::command]
pub fn notification_send_native(
    app: AppHandle,
    title: String,
    body: String,
) -> AppResult<NativeNotificationResultDto> {
    let safe_title = sanitize_notification_text(&title, 120);
    let safe_body = sanitize_notification_text(&body, 360);

    if safe_title.is_empty() {
        return Ok(NativeNotificationResultDto {
            delivered: false,
            reason: Some("empty_title".to_string()),
        });
    }

    match app
        .notification()
        .builder()
        .title(&safe_title)
        .body(&safe_body)
        .show()
    {
        Ok(()) => Ok(NativeNotificationResultDto {
            delivered: true,
            reason: None,
        }),
        Err(err) => {
            log_event(
                LogLevel::Warn,
                "core::notifications",
                &format!("Native Windows notification failed: {err}"),
            );
            Ok(NativeNotificationResultDto {
                delivered: false,
                reason: Some(err.to_string()),
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_sensitive_tokens_before_native_toast() {
        let out = sanitize_notification_text("Request failed with token=secret123", 200);
        assert!(!out.contains("secret123"));
        assert!(out.contains("[REDACTED]"));
    }
}
