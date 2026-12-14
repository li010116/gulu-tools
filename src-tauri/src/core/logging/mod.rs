use std::sync::atomic::{AtomicU8, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

/// Standard application log levels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum LogLevel {
    Trace = 0,
    Debug = 1,
    Info = 2,
    Warn = 3,
    Error = 4,
}

impl LogLevel {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Trace => "TRACE",
            Self::Debug => "DEBUG",
            Self::Info => "INFO",
            Self::Warn => "WARN",
            Self::Error => "ERROR",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiagnosticLogLevel {
    Debug,
    #[default]
    Info,
    Warn,
    Error,
}

impl DiagnosticLogLevel {
    pub const fn to_u8(self) -> u8 {
        match self {
            Self::Debug => LogLevel::Debug as u8,
            Self::Info => LogLevel::Info as u8,
            Self::Warn => LogLevel::Warn as u8,
            Self::Error => LogLevel::Error as u8,
        }
    }

    pub const fn from_u8(raw: u8) -> Self {
        match raw {
            1 => Self::Debug,
            3 => Self::Warn,
            4 => Self::Error,
            _ => Self::Info,
        }
    }
}

static RUNTIME_MIN_LOG_LEVEL: AtomicU8 = AtomicU8::new(LogLevel::Info as u8);

pub fn set_runtime_log_level(level: DiagnosticLogLevel) {
    RUNTIME_MIN_LOG_LEVEL.store(level.to_u8(), Ordering::Relaxed);
}

pub fn get_runtime_log_level() -> DiagnosticLogLevel {
    DiagnosticLogLevel::from_u8(RUNTIME_MIN_LOG_LEVEL.load(Ordering::Relaxed))
}

const SENSITIVE_FIELD_MARKERS: [&str; 6] = [
    "password",
    "passwd",
    "token",
    "secret",
    "authorization",
    "api_key",
];

/// Masks sensitive field values before logging.
pub fn redact_field<'a>(key: &str, value: &'a str) -> &'a str {
    let lower = key.to_ascii_lowercase();
    if SENSITIVE_FIELD_MARKERS
        .iter()
        .any(|marker| lower.contains(marker))
    {
        "[REDACTED]"
    } else {
        value
    }
}

pub fn is_sensitive_key(key: &str) -> bool {
    let lower = key.to_ascii_lowercase();
    lower.contains("password")
        || lower.contains("passwd")
        || lower.contains("token")
        || lower.contains("secret")
        || lower.contains("authorization")
        || lower.contains("api_key")
        || lower.contains("apikey")
        || lower.contains("credential")
}

pub fn format_log_entry(level: LogLevel, module: &str, message: &str) -> String {
    let timestamp_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);

    format!("[{timestamp_ms}] [{}] [{module}] {message}", level.as_str())
}

pub fn log_event(level: LogLevel, module: &str, message: &str) {
    let min_level = RUNTIME_MIN_LOG_LEVEL.load(Ordering::Relaxed);
    if (level as u8) < min_level && level != LogLevel::Error {
        return;
    }

    let line = format_log_entry(level, module, message);
    match level {
        LogLevel::Warn | LogLevel::Error => eprintln!("{line}"),
        LogLevel::Trace | LogLevel::Debug | LogLevel::Info => {
            #[cfg(debug_assertions)]
            eprintln!("{line}");
            #[cfg(not(debug_assertions))]
            let _ = line;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_sensitive_credential_fields() {
        assert_eq!(redact_field("Authorization", "Bearer xyz"), "[REDACTED]");
        assert_eq!(redact_field("db_password", "hunter2"), "[REDACTED]");
        assert_eq!(redact_field("api_key", "sk-123"), "[REDACTED]");
        assert_eq!(redact_field("module", "core::app"), "core::app");
        assert!(is_sensitive_key("frpToken"));
        assert!(is_sensitive_key("apiKey"));
        assert!(!is_sensitive_key("themeMode"));
    }

    #[test]
    fn updates_runtime_diagnostic_log_level() {
        set_runtime_log_level(DiagnosticLogLevel::Debug);
        assert_eq!(get_runtime_log_level(), DiagnosticLogLevel::Debug);
        set_runtime_log_level(DiagnosticLogLevel::Info);
        assert_eq!(get_runtime_log_level(), DiagnosticLogLevel::Info);
    }
}
