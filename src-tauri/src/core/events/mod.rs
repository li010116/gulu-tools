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
pub const EVENT_SHORTCUT_TRIGGERED: &str = "app:shortcut-triggered";
pub const EVENT_SHORTCUTS_CHANGED: &str = "app:shortcuts-changed";
pub const EVENT_TRAY_CHANGED: &str = "app:tray-changed";
pub const EVENT_SINGLE_INSTANCE: &str = "app:single-instance-activated";
pub const EVENT_EXIT_CONFIRMATION: &str = "app:exit-confirmation-requested";
pub const EVENT_HIDDEN_TO_TRAY: &str = "app:window-hidden-to-tray";
pub const EVENT_TASK_UPDATED: &str = "app:task-updated";
pub const EVENT_SERVICE_UPDATED: &str = "app:service-updated";
pub const EVENT_COMMAND_TRIGGERED: &str = "app:command-triggered";
pub const EVENT_MONITOR_SAMPLE: &str = "monitor:sample";
pub const EVENT_MONITOR_ALERT: &str = "monitor:alert";
pub const EVENT_CLIPBOARD_CHANGED: &str = "clipboard:changed";

/// Typed event payload envelope aligned with frontend event protocol.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppEventEnvelope<T: Serialize> {
    pub event: &'static str,
    pub timestamp_ms: u64,
    pub payload: T,
}
