use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::json;
use tauri::AppHandle;

use crate::core::app::dto::{PingResponse, RuntimeInfoDto};
use crate::core::config::MAX_PING_MESSAGE_LEN;
use crate::core::error::{AppError, AppResult};

#[tauri::command]
pub fn ping(message: String) -> AppResult<PingResponse> {
    let trimmed = message.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid_argument("errors:ipc.emptyPingMessage"));
    }

    if trimmed.chars().count() > MAX_PING_MESSAGE_LEN {
        return Err(
            AppError::invalid_argument("errors:ipc.pingMessageTooLong").with_params(json!({
                "max": MAX_PING_MESSAGE_LEN
            })),
        );
    }

    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::internal().with_source(err))?;

    let timestamp_ms =
        u64::try_from(duration.as_millis()).map_err(|err| AppError::internal().with_source(err))?;

    Ok(PingResponse {
        echo: trimmed.to_string(),
        timestamp_ms,
    })
}

#[tauri::command]
pub fn get_runtime_info(app: AppHandle) -> AppResult<RuntimeInfoDto> {
    let pkg = app.package_info();

    Ok(RuntimeInfoDto {
        app_name: pkg.name.clone(),
        app_version: pkg.version.to_string(),
        tauri_version: tauri::VERSION.to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::error::ErrorCode;

    #[test]
    fn ping_echoes_trimmed_message() {
        let result = ping("  hello-rust  ".to_string());
        assert!(result.is_ok());
        if let Ok(response) = result {
            assert_eq!(response.echo, "hello-rust");
            assert!(response.timestamp_ms > 0);
        }
    }

    #[test]
    fn ping_rejects_empty_message_with_standard_code() {
        let result = ping("   ".to_string());
        assert!(result.is_err());
        if let Err(err) = result {
            assert_eq!(err.code, ErrorCode::InvalidArgument);
            assert_eq!(err.message_key, "errors:ipc.emptyPingMessage");
        }
    }

    #[test]
    fn ping_rejects_oversized_message_with_params() {
        let long_msg = "a".repeat(MAX_PING_MESSAGE_LEN + 1);
        let result = ping(long_msg);
        assert!(result.is_err());
        if let Err(err) = result {
            assert_eq!(err.code, ErrorCode::InvalidArgument);
            assert_eq!(err.message_key, "errors:ipc.pingMessageTooLong");
            assert_eq!(
                err.params.as_ref().and_then(|v| v.get("max")),
                Some(&json!(MAX_PING_MESSAGE_LEN))
            );
        }
    }
}
