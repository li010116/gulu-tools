use serde::Serialize;

pub const EVENT_SETTINGS_CHANGED: &str = "app:settings-changed";
pub const EVENT_THEME_CHANGED: &str = "app:theme-changed";
pub const EVENT_LANGUAGE_CHANGED: &str = "app:language-changed";
pub const EVENT_DENSITY_CHANGED: &str = "app:density-changed";
pub const EVENT_EFFECTS_CHANGED: &str = "app:effects-changed";
pub const EVENT_LAYOUT_CHANGED: &str = "app:layout-changed";
pub const EVENT_WINDOW_CREATED: &str = "app:window-created";
pub const EVENT_WINDOW_CLOSED: &str = "app:window-closed";
pub const EVENT_WINDOW_FOCUSED: &str = "app:window-focused";
pub const EVENT_WINDOW_STATE_CHANGED: &str = "app:window-state-changed";

/// Typed event payload envelope aligned with frontend event protocol.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppEventEnvelope<T: Serialize> {
    pub event: &'static str,
    pub timestamp_ms: u64,
    pub payload: T,
}
