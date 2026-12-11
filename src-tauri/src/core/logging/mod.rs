use std::time::{SystemTime, UNIX_EPOCH};

/// Standard application log levels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum LogLevel {
    Trace,
    Debug,
    Info,
    Warn,
    Error,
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

pub fn format_log_entry(level: LogLevel, module: &str, message: &str) -> String {
    let timestamp_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);

    format!("[{timestamp_ms}] [{}] [{module}] {message}", level.as_str())
}

pub fn log_event(level: LogLevel, module: &str, message: &str) {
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
    }

    #[test]
    fn formats_structured_log_entry_with_level_and_module() {
        let entry = format_log_entry(LogLevel::Info, "core::lifecycle", "started");
        assert!(entry.contains("[INFO]"));
        assert!(entry.contains("[core::lifecycle]"));
        assert!(entry.contains("started"));
    }
}
