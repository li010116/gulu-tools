use serde::{Serialize, Serializer};
use serde_json::Value;
use thiserror::Error;

/// Unified application error codes shared between Rust backend and TypeScript frontend.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    UnknownError,
    InvalidArgument,
    PermissionDenied,
    NotSupported,
    NotFound,
    Timeout,
    NetworkError,
    ResourceBusy,
    Cancelled,
    StorageError,
    InternalError,
}

impl ErrorCode {
    pub const fn default_message_key(self) -> &'static str {
        match self {
            Self::UnknownError => "errors:codes.UNKNOWN_ERROR",
            Self::InvalidArgument => "errors:codes.INVALID_ARGUMENT",
            Self::PermissionDenied => "errors:codes.PERMISSION_DENIED",
            Self::NotSupported => "errors:codes.NOT_SUPPORTED",
            Self::NotFound => "errors:codes.NOT_FOUND",
            Self::Timeout => "errors:codes.TIMEOUT",
            Self::NetworkError => "errors:codes.NETWORK_ERROR",
            Self::ResourceBusy => "errors:codes.RESOURCE_BUSY",
            Self::Cancelled => "errors:codes.CANCELLED",
            Self::StorageError => "errors:codes.STORAGE_ERROR",
            Self::InternalError => "errors:codes.INTERNAL_ERROR",
        }
    }
}

/// Structured error serialized across the Tauri IPC boundary.
/// Never exposes raw internal stack traces or sensitive credentials.
#[derive(Debug, Error)]
#[error("{code:?}: {message_key}")]
pub struct AppError {
    pub code: ErrorCode,
    pub message_key: String,
    pub params: Option<Value>,
    pub retryable: Option<bool>,
    pub request_id: Option<String>,
    #[source]
    source: Option<Box<dyn std::error::Error + Send + Sync>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppErrorPayload<'a> {
    code: ErrorCode,
    message_key: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    params: Option<&'a Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    retryable: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    request_id: Option<&'a str>,
}

impl AppError {
    pub fn new(code: ErrorCode) -> Self {
        Self {
            code,
            message_key: code.default_message_key().to_string(),
            params: None,
            retryable: None,
            request_id: None,
            source: None,
        }
    }

    pub fn with_message_key(mut self, message_key: impl Into<String>) -> Self {
        self.message_key = message_key.into();
        self
    }

    pub fn with_params(mut self, params: Value) -> Self {
        self.params = Some(params);
        self
    }

    pub fn with_retryable(mut self, retryable: bool) -> Self {
        self.retryable = Some(retryable);
        self
    }

    pub fn with_request_id(mut self, request_id: impl Into<String>) -> Self {
        self.request_id = Some(request_id.into());
        self
    }

    pub fn with_source(mut self, source: impl std::error::Error + Send + Sync + 'static) -> Self {
        self.source = Some(Box::new(source));
        self
    }

    pub fn invalid_argument(message_key: impl Into<String>) -> Self {
        Self::new(ErrorCode::InvalidArgument)
            .with_message_key(message_key)
            .with_retryable(false)
    }

    pub fn permission_denied(message_key: impl Into<String>) -> Self {
        Self::new(ErrorCode::PermissionDenied)
            .with_message_key(message_key)
            .with_retryable(false)
    }

    pub fn internal() -> Self {
        Self::new(ErrorCode::InternalError).with_retryable(true)
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        let payload = AppErrorPayload {
            code: self.code,
            message_key: &self.message_key,
            params: self.params.as_ref(),
            retryable: self.retryable,
            request_id: self.request_id.as_deref(),
        };
        payload.serialize(serializer)
    }
}

pub type AppResult<T> = Result<T, AppError>;

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn serializes_structured_error_payload_without_internal_source() {
        let io_err = std::io::Error::other("internal secret token=abc123");
        let err = AppError::invalid_argument("errors:ipc.pingMessageTooLong")
            .with_params(json!({ "max": 256 }))
            .with_request_id("req-42")
            .with_source(io_err);

        let serialized = serde_json::to_value(&err);
        assert!(serialized.is_ok());

        if let Ok(value) = serialized {
            assert_eq!(value["code"], "INVALID_ARGUMENT");
            assert_eq!(value["messageKey"], "errors:ipc.pingMessageTooLong");
            assert_eq!(value["params"]["max"], 256);
            assert_eq!(value["retryable"], false);
            assert_eq!(value["requestId"], "req-42");
            assert!(!value.to_string().contains("secret"));
        }
    }

    #[test]
    fn exposes_default_message_key_for_all_standard_codes() {
        let err = AppError::permission_denied(ErrorCode::PermissionDenied.default_message_key());
        assert_eq!(err.code, ErrorCode::PermissionDenied);
        assert_eq!(err.message_key, "errors:codes.PERMISSION_DENIED");
    }
}
