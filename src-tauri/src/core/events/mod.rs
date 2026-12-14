use serde::Serialize;

pub const EVENT_SETTINGS_CHANGED: &str = "app:settings-changed";
pub const EVENT_THEME_CHANGED: &str = "app:theme-changed";
pub const EVENT_LANGUAGE_CHANGED: &str = "app:language-changed";
pub const EVENT_DENSITY_CHANGED: &str = "app:density-changed";
pub const EVENT_EFFECTS_CHANGED: &str = "app:effects-changed";

/// Typed event payload envelope aligned with frontend event protocol.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppEventEnvelope<T: Serialize> {
    pub event: &'static str,
    pub timestamp_ms: u64,
    pub payload: T,
}
