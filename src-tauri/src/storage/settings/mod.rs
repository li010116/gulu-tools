use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Deserializer, Serialize};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::logging::{is_sensitive_key, log_event, DiagnosticLogLevel, LogLevel};
use crate::platform::windows::display::WindowLogicalBounds;
use crate::platform::windows::material::NativeWindowBackdrop;

const SETTINGS_FILE_NAME: &str = "settings.json";
const SETTINGS_TMP_FILE_NAME: &str = "settings.json.tmp";
pub const CURRENT_SETTINGS_SCHEMA_VERSION: u32 = 2;
pub const SETTINGS_BUNDLE_FORMAT: &str = "desktop-tools.settings-bundle";

/// User-selected theme preference persisted on disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    Light,
    Dark,
    #[default]
    System,
}

impl ThemeMode {
    pub const fn to_tauri_theme(self) -> Option<tauri::Theme> {
        match self {
            Self::Light => Some(tauri::Theme::Light),
            Self::Dark => Some(tauri::Theme::Dark),
            Self::System => None,
        }
    }
}

/// User-selected language mode persisted on disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum LanguageMode {
    #[default]
    #[serde(rename = "system")]
    System,
    #[serde(rename = "zh-CN")]
    ZhCn,
    #[serde(rename = "zh-TW")]
    ZhTw,
    #[serde(rename = "en-US")]
    EnUs,
}

/// User-selected interface density persisted on disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DensityMode {
    Compact,
    #[default]
    Standard,
    Comfortable,
}

fn deserialize_theme_mode_lossy<'de, D>(deserializer: D) -> Result<ThemeMode, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(match value.and_then(|v| v.as_str().map(str::to_string)) {
        Some(raw) if raw == "light" => ThemeMode::Light,
        Some(raw) if raw == "dark" => ThemeMode::Dark,
        _ => ThemeMode::System,
    })
}

fn deserialize_language_mode_lossy<'de, D>(deserializer: D) -> Result<LanguageMode, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(match value.and_then(|v| v.as_str().map(str::to_string)) {
        Some(raw) if raw == "zh-CN" => LanguageMode::ZhCn,
        Some(raw) if raw == "zh-TW" => LanguageMode::ZhTw,
        Some(raw) if raw == "en-US" => LanguageMode::EnUs,
        _ => LanguageMode::System,
    })
}

fn deserialize_density_mode_lossy<'de, D>(deserializer: D) -> Result<DensityMode, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(match value.and_then(|v| v.as_str().map(str::to_string)) {
        Some(raw) if raw == "compact" => DensityMode::Compact,
        Some(raw) if raw == "comfortable" => DensityMode::Comfortable,
        _ => DensityMode::Standard,
    })
}

fn default_true() -> bool {
    true
}

/// Global motion intensity preference persisted in `settings.json`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MotionMode {
    #[default]
    System,
    Full,
    Reduced,
    Off,
}

/// Global material rendering quality preference persisted in `settings.json`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MaterialQualityMode {
    #[default]
    Auto,
    High,
    Balanced,
    Low,
    Off,
}

/// Persisted icon, motion & material effect preferences shared across Icon, Motion & Material systems.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectsPreferences {
    #[serde(default)]
    pub motion_mode: MotionMode,
    #[serde(default = "default_true")]
    pub page_transitions: bool,
    #[serde(default = "default_true")]
    pub data_animations: bool,
    #[serde(default = "default_true")]
    pub animated_icons: bool,
    #[serde(default)]
    pub pause_non_essential_animations: bool,
    #[serde(default = "default_true")]
    pub glass_icons: bool,
    #[serde(default)]
    pub low_performance_mode: bool,
    #[serde(default = "default_true")]
    pub glass_materials: bool,
    #[serde(default = "default_true")]
    pub shader_effects: bool,
    #[serde(default)]
    pub material_quality: MaterialQualityMode,
    #[serde(default = "default_true")]
    pub dynamic_material_lighting: bool,
}

impl Default for EffectsPreferences {
    fn default() -> Self {
        Self {
            motion_mode: MotionMode::System,
            page_transitions: true,
            data_animations: true,
            animated_icons: true,
            pause_non_essential_animations: false,
            glass_icons: true,
            low_performance_mode: false,
            glass_materials: true,
            shader_effects: true,
            material_quality: MaterialQualityMode::Auto,
            dynamic_material_lighting: true,
        }
    }
}

fn parse_motion_mode_lossy(value: Option<&serde_json::Value>) -> MotionMode {
    match value.and_then(|v| v.as_str()) {
        Some("full") => MotionMode::Full,
        Some("reduced") => MotionMode::Reduced,
        Some("off") => MotionMode::Off,
        _ => MotionMode::System,
    }
}

fn parse_material_quality_lossy(value: Option<&serde_json::Value>) -> MaterialQualityMode {
    match value.and_then(|v| v.as_str()) {
        Some("high") => MaterialQualityMode::High,
        Some("balanced") => MaterialQualityMode::Balanced,
        Some("low") => MaterialQualityMode::Low,
        Some("off") => MaterialQualityMode::Off,
        _ => MaterialQualityMode::Auto,
    }
}

fn deserialize_effects_lossy<'de, D>(deserializer: D) -> Result<EffectsPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(EffectsPreferences::default());
    };

    let defaults = EffectsPreferences::default();
    Ok(EffectsPreferences {
        motion_mode: obj
            .get("motionMode")
            .map(|v| parse_motion_mode_lossy(Some(v)))
            .unwrap_or(defaults.motion_mode),
        page_transitions: obj
            .get("pageTransitions")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.page_transitions),
        data_animations: obj
            .get("dataAnimations")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.data_animations),
        animated_icons: obj
            .get("animatedIcons")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.animated_icons),
        pause_non_essential_animations: obj
            .get("pauseNonEssentialAnimations")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.pause_non_essential_animations),
        glass_icons: obj
            .get("glassIcons")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.glass_icons),
        low_performance_mode: obj
            .get("lowPerformanceMode")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.low_performance_mode),
        glass_materials: obj
            .get("glassMaterials")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.glass_materials),
        shader_effects: obj
            .get("shaderEffects")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.shader_effects),
        material_quality: obj
            .get("materialQuality")
            .map(|v| parse_material_quality_lossy(Some(v)))
            .unwrap_or(defaults.material_quality),
        dynamic_material_lighting: obj
            .get("dynamicMaterialLighting")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.dynamic_material_lighting),
    })
}

/// Versioned main & utility window bounds persisted across sessions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowPlacementSettings {
    #[serde(default = "default_layout_version")]
    pub version: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub main_bounds: Option<WindowLogicalBounds>,
    #[serde(default)]
    pub main_maximized: bool,
    #[serde(default)]
    pub main_always_on_top: bool,
    #[serde(default)]
    pub native_backdrop: NativeWindowBackdrop,
    #[serde(default)]
    pub utility_bounds: HashMap<String, WindowLogicalBounds>,
}

impl Default for WindowPlacementSettings {
    fn default() -> Self {
        Self {
            version: 1,
            main_bounds: None,
            main_maximized: false,
            main_always_on_top: false,
            native_backdrop: NativeWindowBackdrop::None,
            utility_bounds: HashMap::new(),
        }
    }
}

fn default_layout_version() -> u32 {
    1
}

fn default_sidebar_width() -> u32 {
    236
}

fn default_inspector_width() -> u32 {
    320
}

fn default_bottom_panel_height() -> u32 {
    210
}

fn default_bottom_panel_tab() -> String {
    "output".to_string()
}

/// Persisted global App Shell layout preferences + isolated per-module layout snapshots.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppLayoutPreferences {
    #[serde(default = "default_layout_version")]
    pub version: u32,
    #[serde(default = "default_true")]
    pub sidebar_expanded: bool,
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: u32,
    #[serde(default)]
    pub inspector_open: bool,
    #[serde(default = "default_inspector_width")]
    pub inspector_width: u32,
    #[serde(default)]
    pub bottom_panel_open: bool,
    #[serde(default = "default_bottom_panel_height")]
    pub bottom_panel_height: u32,
    #[serde(default = "default_bottom_panel_tab")]
    pub bottom_panel_tab: String,
    #[serde(default)]
    pub module_layouts: HashMap<String, serde_json::Value>,
}

impl Default for AppLayoutPreferences {
    fn default() -> Self {
        Self {
            version: 1,
            sidebar_expanded: true,
            sidebar_width: default_sidebar_width(),
            inspector_open: false,
            inspector_width: default_inspector_width(),
            bottom_panel_open: false,
            bottom_panel_height: default_bottom_panel_height(),
            bottom_panel_tab: default_bottom_panel_tab(),
            module_layouts: HashMap::new(),
        }
    }
}

fn parse_native_backdrop_lossy(value: Option<&serde_json::Value>) -> NativeWindowBackdrop {
    match value.and_then(|v| v.as_str()) {
        Some("mica") => NativeWindowBackdrop::Mica,
        Some("mica-alt") => NativeWindowBackdrop::MicaAlt,
        Some("acrylic") => NativeWindowBackdrop::Acrylic,
        _ => NativeWindowBackdrop::None,
    }
}

fn deserialize_window_placement_lossy<'de, D>(
    deserializer: D,
) -> Result<WindowPlacementSettings, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(WindowPlacementSettings::default());
    };
    let defaults = WindowPlacementSettings::default();
    let main_bounds = obj
        .get("mainBounds")
        .and_then(|v| serde_json::from_value::<WindowLogicalBounds>(v.clone()).ok());
    let utility_bounds = obj
        .get("utilityBounds")
        .and_then(|v| {
            serde_json::from_value::<HashMap<String, WindowLogicalBounds>>(v.clone()).ok()
        })
        .unwrap_or_default();

    Ok(WindowPlacementSettings {
        version: obj
            .get("version")
            .and_then(|v| v.as_u64())
            .and_then(|n| u32::try_from(n).ok())
            .unwrap_or(defaults.version),
        main_bounds,
        main_maximized: obj
            .get("mainMaximized")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.main_maximized),
        main_always_on_top: obj
            .get("mainAlwaysOnTop")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.main_always_on_top),
        native_backdrop: obj
            .get("nativeBackdrop")
            .map(|v| parse_native_backdrop_lossy(Some(v)))
            .unwrap_or(defaults.native_backdrop),
        utility_bounds,
    })
}

fn deserialize_layout_lossy<'de, D>(deserializer: D) -> Result<AppLayoutPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(AppLayoutPreferences::default());
    };
    let defaults = AppLayoutPreferences::default();

    let clamp_u32 = |key: &str, min: u32, max: u32, fallback: u32| -> u32 {
        obj.get(key)
            .and_then(|v| v.as_u64())
            .and_then(|n| u32::try_from(n).ok())
            .map(|v| v.clamp(min, max))
            .unwrap_or(fallback)
    };

    let module_layouts = obj
        .get("moduleLayouts")
        .and_then(|v| serde_json::from_value::<HashMap<String, serde_json::Value>>(v.clone()).ok())
        .unwrap_or_default();

    Ok(AppLayoutPreferences {
        version: clamp_u32("version", 1, 100, defaults.version),
        sidebar_expanded: obj
            .get("sidebarExpanded")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.sidebar_expanded),
        sidebar_width: clamp_u32("sidebarWidth", 180, 420, defaults.sidebar_width),
        inspector_open: obj
            .get("inspectorOpen")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.inspector_open),
        inspector_width: clamp_u32("inspectorWidth", 240, 560, defaults.inspector_width),
        bottom_panel_open: obj
            .get("bottomPanelOpen")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.bottom_panel_open),
        bottom_panel_height: clamp_u32("bottomPanelHeight", 140, 480, defaults.bottom_panel_height),
        bottom_panel_tab: obj
            .get("bottomPanelTab")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(str::to_string)
            .unwrap_or(defaults.bottom_panel_tab),
        module_layouts,
    })
}

fn default_schema_version() -> u32 {
    CURRENT_SETTINGS_SCHEMA_VERSION
}

fn default_start_route() -> String {
    "/overview".to_string()
}

pub fn sanitize_start_route(raw: &str) -> String {
    match raw.trim() {
        "/overview" | "/process" | "/monitor" | "/frp" | "/api" | "/clipboard" | "/launcher"
        | "/capture" => raw.trim().to_string(),
        _ => default_start_route(),
    }
}

fn default_accent_color() -> String {
    "cobalt".to_string()
}

pub fn sanitize_accent_color(raw: &str) -> String {
    let trimmed = raw.trim();
    match trimmed {
        "cobalt" | "teal" | "indigo" | "emerald" | "amber" | "rose" => trimmed.to_string(),
        _ if trimmed.len() == 7
            && trimmed.starts_with('#')
            && trimmed[1..].bytes().all(|b| b.is_ascii_hexdigit()) =>
        {
            trimmed.to_ascii_uppercase()
        }
        _ => default_accent_color(),
    }
}

fn default_ui_font_preset() -> String {
    "system".to_string()
}

fn sanitize_ui_font_preset(raw: &str) -> String {
    match raw.trim() {
        "system" | "segoe" | "yahei" => raw.trim().to_string(),
        _ => default_ui_font_preset(),
    }
}

fn default_ui_font_scale() -> u16 {
    100
}

pub fn sanitize_ui_font_scale(raw: u16) -> u16 {
    match raw {
        90 | 100 | 110 | 120 => raw,
        v if v < 95 => 90,
        v if v < 105 => 100,
        v if v < 115 => 110,
        _ => 120,
    }
}

fn default_mono_font_preset() -> String {
    "cascadia".to_string()
}

fn sanitize_mono_font_preset(raw: &str) -> String {
    match raw.trim() {
        "cascadia" | "jetbrains" | "consolas" | "system" => raw.trim().to_string(),
        _ => default_mono_font_preset(),
    }
}

fn default_editor_font_size() -> u16 {
    13
}

pub fn sanitize_editor_font_size(raw: u16) -> u16 {
    raw.clamp(11, 20)
}

fn default_locale_token() -> String {
    "locale".to_string()
}

fn sanitize_date_format(raw: &str) -> String {
    match raw.trim() {
        "locale" | "iso" | "short" | "medium" | "long" => raw.trim().to_string(),
        _ => default_locale_token(),
    }
}

fn sanitize_time_format(raw: &str) -> String {
    match raw.trim() {
        "locale" | "12h" | "24h" => raw.trim().to_string(),
        _ => default_locale_token(),
    }
}

fn default_file_size_standard() -> String {
    "binary".to_string()
}

fn sanitize_file_size_standard(raw: &str) -> String {
    match raw.trim() {
        "binary" | "decimal" => raw.trim().to_string(),
        _ => default_file_size_standard(),
    }
}

fn default_network_rate_unit() -> String {
    "bit".to_string()
}

fn sanitize_network_rate_unit(raw: &str) -> String {
    match raw.trim() {
        "bit" | "byte" => raw.trim().to_string(),
        _ => default_network_rate_unit(),
    }
}

fn default_system_str() -> String {
    "system".to_string()
}

fn sanitize_contrast_pref(raw: &str) -> String {
    match raw.trim() {
        "system" | "normal" | "high" => raw.trim().to_string(),
        _ => default_system_str(),
    }
}

fn sanitize_reduced_motion_pref(raw: &str) -> String {
    match raw.trim() {
        "system" | "reduce" | "no-preference" => raw.trim().to_string(),
        _ => default_system_str(),
    }
}

fn default_close_behavior() -> String {
    "ask".to_string()
}

pub fn sanitize_close_behavior(raw: &str) -> String {
    match raw.trim() {
        "exit" | "minimize-to-tray" | "ask" => raw.trim().to_string(),
        _ => default_close_behavior(),
    }
}

fn default_dnd_mode() -> String {
    "off".to_string()
}

pub fn sanitize_dnd_mode(raw: &str) -> String {
    match raw.trim() {
        "off" | "on" | "scheduled" => raw.trim().to_string(),
        _ => default_dnd_mode(),
    }
}

fn default_dnd_start_hour() -> u8 {
    22
}

fn default_dnd_end_hour() -> u8 {
    8
}

fn default_retention_days() -> u16 {
    7
}

pub fn sanitize_retention_days(raw: u16) -> u16 {
    raw.clamp(1, 90)
}

fn default_max_task_history() -> u16 {
    100
}

pub fn sanitize_max_task_history(raw: u16) -> u16 {
    raw.clamp(10, 500)
}

/// General startup & workspace behavior preferences.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneralPreferences {
    #[serde(default = "default_start_route")]
    pub default_start_route: String,
    #[serde(default)]
    pub restore_last_workspace: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_visited_route: Option<String>,
    #[serde(default = "default_true")]
    pub record_recent_modules: bool,
    #[serde(default = "default_true")]
    pub restore_window_bounds: bool,
    #[serde(default = "default_true")]
    pub restore_window_maximized: bool,
    #[serde(default)]
    pub launch_on_boot: bool,
    #[serde(default)]
    pub start_minimized: bool,
    #[serde(default)]
    pub start_in_tray: bool,
    #[serde(default = "default_close_behavior")]
    pub close_behavior: String,
    #[serde(default = "default_true")]
    pub tray_enabled: bool,
    #[serde(default)]
    pub background_prompt_shown: bool,
}

impl Default for GeneralPreferences {
    fn default() -> Self {
        Self {
            default_start_route: default_start_route(),
            restore_last_workspace: false,
            last_visited_route: None,
            record_recent_modules: true,
            restore_window_bounds: true,
            restore_window_maximized: true,
            launch_on_boot: false,
            start_minimized: false,
            start_in_tray: false,
            close_behavior: default_close_behavior(),
            tray_enabled: true,
            background_prompt_shown: false,
        }
    }
}

/// Persisted binding override for a single shortcut ID.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutBindingPref {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accelerator: Option<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

/// Global & in-app shortcut preferences persisted by command/shortcut ID.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutPreferences {
    #[serde(default)]
    pub bindings: HashMap<String, ShortcutBindingPref>,
}

/// Notification routing, DND, and retention preferences.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationPreferences {
    #[serde(default = "default_true")]
    pub in_app_enabled: bool,
    #[serde(default = "default_true")]
    pub windows_native_enabled: bool,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default = "default_dnd_mode")]
    pub dnd_mode: String,
    #[serde(default = "default_dnd_start_hour")]
    pub dnd_start_hour: u8,
    #[serde(default = "default_dnd_end_hour")]
    pub dnd_end_hour: u8,
    #[serde(default = "default_retention_days")]
    pub retention_days: u16,
    #[serde(default = "default_true")]
    pub task_completion_notify: bool,
    #[serde(default)]
    pub module_overrides: HashMap<String, bool>,
}

impl Default for NotificationPreferences {
    fn default() -> Self {
        Self {
            in_app_enabled: true,
            windows_native_enabled: true,
            sound_enabled: true,
            dnd_mode: default_dnd_mode(),
            dnd_start_hour: default_dnd_start_hour(),
            dnd_end_hour: default_dnd_end_hour(),
            retention_days: default_retention_days(),
            task_completion_notify: true,
            module_overrides: HashMap::new(),
        }
    }
}

/// Background task center preferences.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskPreferences {
    #[serde(default = "default_true")]
    pub notify_on_complete: bool,
    #[serde(default = "default_true")]
    pub notify_on_failure: bool,
    #[serde(default = "default_max_task_history")]
    pub max_history: u16,
}

impl Default for TaskPreferences {
    fn default() -> Self {
        Self {
            notify_on_complete: true,
            notify_on_failure: true,
            max_history: default_max_task_history(),
        }
    }
}

/// Appearance preferences beyond Light/Dark & Density (accent color + typography).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearancePreferences {
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    #[serde(default = "default_ui_font_preset")]
    pub ui_font_preset: String,
    #[serde(default = "default_ui_font_scale")]
    pub ui_font_scale: u16,
    #[serde(default = "default_mono_font_preset")]
    pub mono_font_preset: String,
    #[serde(default = "default_editor_font_size")]
    pub editor_font_size: u16,
}

impl Default for AppearancePreferences {
    fn default() -> Self {
        Self {
            accent_color: default_accent_color(),
            ui_font_preset: default_ui_font_preset(),
            ui_font_scale: default_ui_font_scale(),
            mono_font_preset: default_mono_font_preset(),
            editor_font_size: default_editor_font_size(),
        }
    }
}

/// Regional formatting preferences applied via `src/i18n/formatters`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocaleFormatPreferences {
    #[serde(default = "default_locale_token")]
    pub date_format: String,
    #[serde(default = "default_locale_token")]
    pub time_format: String,
    #[serde(default = "default_file_size_standard")]
    pub file_size_standard: String,
    #[serde(default = "default_network_rate_unit")]
    pub network_rate_unit: String,
    #[serde(default = "default_true")]
    pub number_grouping: bool,
}

impl Default for LocaleFormatPreferences {
    fn default() -> Self {
        Self {
            date_format: default_locale_token(),
            time_format: default_locale_token(),
            file_size_standard: default_file_size_standard(),
            network_rate_unit: default_network_rate_unit(),
            number_grouping: true,
        }
    }
}

/// Accessibility preferences coordinating with OS High Contrast & Reduced Motion.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccessibilityPreferences {
    #[serde(default = "default_system_str")]
    pub contrast_preference: String,
    #[serde(default = "default_system_str")]
    pub reduced_motion_preference: String,
    #[serde(default)]
    pub enhanced_focus_ring: bool,
}

impl Default for AccessibilityPreferences {
    fn default() -> Self {
        Self {
            contrast_preference: default_system_str(),
            reduced_motion_preference: default_system_str(),
            enhanced_focus_ring: false,
        }
    }
}

/// Developer & diagnostics preferences (never grants extra OS/shell privileges).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeveloperPreferences {
    #[serde(default)]
    pub developer_mode_enabled: bool,
    #[serde(default)]
    pub diagnostic_log_level: DiagnosticLogLevel,
}

impl Default for DeveloperPreferences {
    fn default() -> Self {
        Self {
            developer_mode_enabled: false,
            diagnostic_log_level: DiagnosticLogLevel::Info,
        }
    }
}

fn deserialize_general_lossy<'de, D>(deserializer: D) -> Result<GeneralPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(GeneralPreferences::default());
    };
    let defaults = GeneralPreferences::default();
    Ok(GeneralPreferences {
        default_start_route: obj
            .get("defaultStartRoute")
            .and_then(|v| v.as_str())
            .map(sanitize_start_route)
            .unwrap_or(defaults.default_start_route),
        restore_last_workspace: obj
            .get("restoreLastWorkspace")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.restore_last_workspace),
        last_visited_route: obj
            .get("lastVisitedRoute")
            .and_then(|v| v.as_str())
            .map(sanitize_start_route),
        record_recent_modules: obj
            .get("recordRecentModules")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.record_recent_modules),
        restore_window_bounds: obj
            .get("restoreWindowBounds")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.restore_window_bounds),
        restore_window_maximized: obj
            .get("restoreWindowMaximized")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.restore_window_maximized),
        launch_on_boot: obj
            .get("launchOnBoot")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.launch_on_boot),
        start_minimized: obj
            .get("startMinimized")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.start_minimized),
        start_in_tray: obj
            .get("startInTray")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.start_in_tray),
        close_behavior: obj
            .get("closeBehavior")
            .and_then(|v| v.as_str())
            .map(sanitize_close_behavior)
            .unwrap_or(defaults.close_behavior),
        tray_enabled: obj
            .get("trayEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.tray_enabled),
        background_prompt_shown: obj
            .get("backgroundPromptShown")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.background_prompt_shown),
    })
}

fn deserialize_shortcuts_lossy<'de, D>(deserializer: D) -> Result<ShortcutPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(ShortcutPreferences::default());
    };
    let mut bindings = HashMap::new();
    if let Some(raw_map) = obj.get("bindings").and_then(|v| v.as_object()) {
        for (id, entry) in raw_map {
            let trimmed_id = id.trim();
            if trimmed_id.is_empty() || trimmed_id.len() > 80 {
                continue;
            }
            if let Some(entry_obj) = entry.as_object() {
                let accelerator = entry_obj
                    .get("accelerator")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty() && s.len() <= 64);
                let enabled = entry_obj
                    .get("enabled")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                bindings.insert(
                    trimmed_id.to_string(),
                    ShortcutBindingPref {
                        accelerator,
                        enabled,
                    },
                );
            }
        }
    }
    Ok(ShortcutPreferences { bindings })
}

fn deserialize_notifications_lossy<'de, D>(
    deserializer: D,
) -> Result<NotificationPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(NotificationPreferences::default());
    };
    let defaults = NotificationPreferences::default();
    let mut module_overrides = HashMap::new();
    if let Some(raw_map) = obj.get("moduleOverrides").and_then(|v| v.as_object()) {
        for (k, v) in raw_map {
            if let Some(b) = v.as_bool() {
                let trimmed = k.trim();
                if !trimmed.is_empty() && trimmed.len() <= 40 {
                    module_overrides.insert(trimmed.to_string(), b);
                }
            }
        }
    }
    Ok(NotificationPreferences {
        in_app_enabled: obj
            .get("inAppEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.in_app_enabled),
        windows_native_enabled: obj
            .get("windowsNativeEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.windows_native_enabled),
        sound_enabled: obj
            .get("soundEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.sound_enabled),
        dnd_mode: obj
            .get("dndMode")
            .and_then(|v| v.as_str())
            .map(sanitize_dnd_mode)
            .unwrap_or(defaults.dnd_mode),
        dnd_start_hour: obj
            .get("dndStartHour")
            .and_then(|v| v.as_u64())
            .and_then(|n| u8::try_from(n).ok())
            .map(|h| h.min(23))
            .unwrap_or(defaults.dnd_start_hour),
        dnd_end_hour: obj
            .get("dndEndHour")
            .and_then(|v| v.as_u64())
            .and_then(|n| u8::try_from(n).ok())
            .map(|h| h.min(23))
            .unwrap_or(defaults.dnd_end_hour),
        retention_days: obj
            .get("retentionDays")
            .and_then(|v| v.as_u64())
            .and_then(|n| u16::try_from(n).ok())
            .map(sanitize_retention_days)
            .unwrap_or(defaults.retention_days),
        task_completion_notify: obj
            .get("taskCompletionNotify")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.task_completion_notify),
        module_overrides,
    })
}

fn deserialize_tasks_lossy<'de, D>(deserializer: D) -> Result<TaskPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(TaskPreferences::default());
    };
    let defaults = TaskPreferences::default();
    Ok(TaskPreferences {
        notify_on_complete: obj
            .get("notifyOnComplete")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.notify_on_complete),
        notify_on_failure: obj
            .get("notifyOnFailure")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.notify_on_failure),
        max_history: obj
            .get("maxHistory")
            .and_then(|v| v.as_u64())
            .and_then(|n| u16::try_from(n).ok())
            .map(sanitize_max_task_history)
            .unwrap_or(defaults.max_history),
    })
}

fn deserialize_appearance_lossy<'de, D>(deserializer: D) -> Result<AppearancePreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(AppearancePreferences::default());
    };
    let defaults = AppearancePreferences::default();
    Ok(AppearancePreferences {
        accent_color: obj
            .get("accentColor")
            .and_then(|v| v.as_str())
            .map(sanitize_accent_color)
            .unwrap_or(defaults.accent_color),
        ui_font_preset: obj
            .get("uiFontPreset")
            .and_then(|v| v.as_str())
            .map(sanitize_ui_font_preset)
            .unwrap_or(defaults.ui_font_preset),
        ui_font_scale: obj
            .get("uiFontScale")
            .and_then(|v| v.as_u64())
            .and_then(|n| u16::try_from(n).ok())
            .map(sanitize_ui_font_scale)
            .unwrap_or(defaults.ui_font_scale),
        mono_font_preset: obj
            .get("monoFontPreset")
            .and_then(|v| v.as_str())
            .map(sanitize_mono_font_preset)
            .unwrap_or(defaults.mono_font_preset),
        editor_font_size: obj
            .get("editorFontSize")
            .and_then(|v| v.as_u64())
            .and_then(|n| u16::try_from(n).ok())
            .map(sanitize_editor_font_size)
            .unwrap_or(defaults.editor_font_size),
    })
}

fn deserialize_locale_format_lossy<'de, D>(
    deserializer: D,
) -> Result<LocaleFormatPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(LocaleFormatPreferences::default());
    };
    let defaults = LocaleFormatPreferences::default();
    Ok(LocaleFormatPreferences {
        date_format: obj
            .get("dateFormat")
            .and_then(|v| v.as_str())
            .map(sanitize_date_format)
            .unwrap_or(defaults.date_format),
        time_format: obj
            .get("timeFormat")
            .and_then(|v| v.as_str())
            .map(sanitize_time_format)
            .unwrap_or(defaults.time_format),
        file_size_standard: obj
            .get("fileSizeStandard")
            .and_then(|v| v.as_str())
            .map(sanitize_file_size_standard)
            .unwrap_or(defaults.file_size_standard),
        network_rate_unit: obj
            .get("networkRateUnit")
            .and_then(|v| v.as_str())
            .map(sanitize_network_rate_unit)
            .unwrap_or(defaults.network_rate_unit),
        number_grouping: obj
            .get("numberGrouping")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.number_grouping),
    })
}

fn deserialize_accessibility_lossy<'de, D>(
    deserializer: D,
) -> Result<AccessibilityPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(AccessibilityPreferences::default());
    };
    let defaults = AccessibilityPreferences::default();
    Ok(AccessibilityPreferences {
        contrast_preference: obj
            .get("contrastPreference")
            .and_then(|v| v.as_str())
            .map(sanitize_contrast_pref)
            .unwrap_or(defaults.contrast_preference),
        reduced_motion_preference: obj
            .get("reducedMotionPreference")
            .and_then(|v| v.as_str())
            .map(sanitize_reduced_motion_pref)
            .unwrap_or(defaults.reduced_motion_preference),
        enhanced_focus_ring: obj
            .get("enhancedFocusRing")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.enhanced_focus_ring),
    })
}

fn deserialize_developer_lossy<'de, D>(deserializer: D) -> Result<DeveloperPreferences, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(DeveloperPreferences::default());
    };
    let defaults = DeveloperPreferences::default();
    let diagnostic_log_level = match obj.get("diagnosticLogLevel").and_then(|v| v.as_str()) {
        Some("debug") => DiagnosticLogLevel::Debug,
        Some("warn") => DiagnosticLogLevel::Warn,
        Some("error") => DiagnosticLogLevel::Error,
        _ => defaults.diagnostic_log_level,
    };
    Ok(DeveloperPreferences {
        developer_mode_enabled: obj
            .get("developerModeEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(defaults.developer_mode_enabled),
        diagnostic_log_level,
    })
}

fn deserialize_module_settings_lossy<'de, D>(
    deserializer: D,
) -> Result<HashMap<String, serde_json::Value>, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(obj) = value.and_then(|v| v.as_object().cloned()) else {
        return Ok(HashMap::new());
    };
    let mut sanitized = HashMap::new();
    let mut dropped = Vec::new();
    for (k, v) in obj {
        if !k.trim().is_empty() && !is_sensitive_key(&k) {
            sanitized.insert(
                k.clone(),
                strip_sensitive_keys_from_value(&v, &mut dropped, &k),
            );
        }
    }
    Ok(sanitized)
}

/// Recursively strips sensitive keys before storing module settings or exporting bundles.
pub fn strip_sensitive_keys_from_value(
    value: &serde_json::Value,
    excluded: &mut Vec<String>,
    prefix: &str,
) -> serde_json::Value {
    match value {
        serde_json::Value::Object(map) => {
            let mut next = serde_json::Map::new();
            for (k, v) in map {
                let path = if prefix.is_empty() {
                    k.clone()
                } else {
                    format!("{prefix}.{k}")
                };
                if is_sensitive_key(k) {
                    excluded.push(path);
                } else {
                    next.insert(
                        k.clone(),
                        strip_sensitive_keys_from_value(v, excluded, &path),
                    );
                }
            }
            serde_json::Value::Object(next)
        }
        serde_json::Value::Array(arr) => serde_json::Value::Array(
            arr.iter()
                .enumerate()
                .map(|(i, item)| {
                    strip_sensitive_keys_from_value(item, excluded, &format!("{prefix}[{i}]"))
                })
                .collect(),
        ),
        _ => value.clone(),
    }
}

/// Metadata tracking schema migrations performed when reading disk or importing bundles.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsMigrationInfo {
    pub schema_version: u32,
    pub migrated: bool,
    pub from_version: u32,
    pub warnings: Vec<String>,
}

/// Persisted lightweight application settings stored in `<app_config_dir>/settings.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default, deserialize_with = "deserialize_theme_mode_lossy")]
    pub theme_mode: ThemeMode,
    #[serde(default, deserialize_with = "deserialize_language_mode_lossy")]
    pub language_mode: LanguageMode,
    #[serde(default, deserialize_with = "deserialize_density_mode_lossy")]
    pub density_mode: DensityMode,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub formatting_locale: Option<String>,
    #[serde(default, deserialize_with = "deserialize_effects_lossy")]
    pub effects: EffectsPreferences,
    #[serde(default, deserialize_with = "deserialize_window_placement_lossy")]
    pub window_placement: WindowPlacementSettings,
    #[serde(default, deserialize_with = "deserialize_layout_lossy")]
    pub layout: AppLayoutPreferences,
    #[serde(default, deserialize_with = "deserialize_general_lossy")]
    pub general: GeneralPreferences,
    #[serde(default, deserialize_with = "deserialize_appearance_lossy")]
    pub appearance: AppearancePreferences,
    #[serde(default, deserialize_with = "deserialize_locale_format_lossy")]
    pub locale_format: LocaleFormatPreferences,
    #[serde(default, deserialize_with = "deserialize_accessibility_lossy")]
    pub accessibility: AccessibilityPreferences,
    #[serde(default, deserialize_with = "deserialize_developer_lossy")]
    pub developer: DeveloperPreferences,
    #[serde(default, deserialize_with = "deserialize_shortcuts_lossy")]
    pub shortcuts: ShortcutPreferences,
    #[serde(default, deserialize_with = "deserialize_notifications_lossy")]
    pub notifications: NotificationPreferences,
    #[serde(default, deserialize_with = "deserialize_tasks_lossy")]
    pub tasks: TaskPreferences,
    #[serde(default, deserialize_with = "deserialize_module_settings_lossy")]
    pub module_settings: HashMap<String, serde_json::Value>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SETTINGS_SCHEMA_VERSION,
            theme_mode: ThemeMode::default(),
            language_mode: LanguageMode::default(),
            density_mode: DensityMode::default(),
            formatting_locale: None,
            effects: EffectsPreferences::default(),
            window_placement: WindowPlacementSettings::default(),
            layout: AppLayoutPreferences::default(),
            general: GeneralPreferences::default(),
            appearance: AppearancePreferences::default(),
            locale_format: LocaleFormatPreferences::default(),
            accessibility: AccessibilityPreferences::default(),
            developer: DeveloperPreferences::default(),
            shortcuts: ShortcutPreferences::default(),
            notifications: NotificationPreferences::default(),
            tasks: TaskPreferences::default(),
            module_settings: HashMap::new(),
        }
    }
}

/// Safe versioned bundle used for Settings Export / Import (excludes credentials & volatile routes).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedSettingsBundle {
    pub format: String,
    pub schema_version: u32,
    pub app_version: String,
    pub exported_at_ms: u64,
    #[serde(default)]
    pub excluded_fields: Vec<String>,
    pub settings: AppSettings,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreviewResult {
    pub valid: bool,
    pub format_version: u32,
    pub app_version: String,
    pub migrated_from_version: Option<u32>,
    pub categories: Vec<String>,
    pub excluded_fields: Vec<String>,
    pub warnings: Vec<String>,
}

pub fn migrate_settings_json(raw: serde_json::Value) -> (AppSettings, SettingsMigrationInfo) {
    let raw_version = raw
        .get("schemaVersion")
        .and_then(|v| v.as_u64())
        .and_then(|n| u32::try_from(n).ok())
        .unwrap_or(1);

    let mut warnings = Vec::new();
    let migrated = raw_version < CURRENT_SETTINGS_SCHEMA_VERSION;
    if raw_version > CURRENT_SETTINGS_SCHEMA_VERSION {
        warnings.push("errors:settings.futureSchemaDowngraded".to_string());
    }

    let mut parsed = serde_json::from_value::<AppSettings>(raw).unwrap_or_else(|_| {
        warnings.push("errors:settings.corruptedFallback".to_string());
        AppSettings::default()
    });
    parsed.schema_version = CURRENT_SETTINGS_SCHEMA_VERSION;

    let info = SettingsMigrationInfo {
        schema_version: CURRENT_SETTINGS_SCHEMA_VERSION,
        migrated,
        from_version: raw_version,
        warnings,
    };
    (parsed, info)
}

pub fn build_sanitized_export_bundle(
    settings: &AppSettings,
    app_version: &str,
    exported_at_ms: u64,
) -> ExportedSettingsBundle {
    let mut cloned = settings.clone();
    let mut excluded_fields = Vec::new();

    if cloned.general.last_visited_route.take().is_some() {
        excluded_fields.push("general.lastVisitedRoute".to_string());
    }
    if !cloned.window_placement.utility_bounds.is_empty() {
        cloned.window_placement.utility_bounds.clear();
        excluded_fields.push("windowPlacement.utilityBounds".to_string());
    }
    cloned.window_placement.main_bounds = None;
    excluded_fields.push("windowPlacement.mainBounds".to_string());

    let mut clean_modules = HashMap::new();
    for (module_id, value) in &cloned.module_settings {
        if is_sensitive_key(module_id) {
            excluded_fields.push(format!("moduleSettings.{module_id}"));
            continue;
        }
        clean_modules.insert(
            module_id.clone(),
            strip_sensitive_keys_from_value(
                value,
                &mut excluded_fields,
                &format!("moduleSettings.{module_id}"),
            ),
        );
    }
    cloned.module_settings = clean_modules;
    cloned.schema_version = CURRENT_SETTINGS_SCHEMA_VERSION;

    ExportedSettingsBundle {
        format: SETTINGS_BUNDLE_FORMAT.to_string(),
        schema_version: CURRENT_SETTINGS_SCHEMA_VERSION,
        app_version: app_version.to_string(),
        exported_at_ms,
        excluded_fields,
        settings: cloned,
    }
}

pub fn parse_and_validate_import_bundle(
    raw_json: &str,
) -> AppResult<(AppSettings, ImportPreviewResult)> {
    let value: serde_json::Value = serde_json::from_str(raw_json)
        .map_err(|_| AppError::invalid_argument("errors:settings.invalidBundleJson"))?;

    let Some(obj) = value.as_object() else {
        return Err(AppError::invalid_argument(
            "errors:settings.invalidBundleStructure",
        ));
    };

    let format_tag = obj
        .get("format")
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::invalid_argument("errors:settings.invalidBundleFormat"))?;

    if format_tag != SETTINGS_BUNDLE_FORMAT {
        return Err(AppError::invalid_argument(
            "errors:settings.invalidBundleFormat",
        ));
    }

    let settings_val = obj
        .get("settings")
        .cloned()
        .ok_or_else(|| AppError::invalid_argument("errors:settings.missingSettingsSection"))?;

    if !settings_val.is_object() {
        return Err(AppError::invalid_argument(
            "errors:settings.invalidBundleStructure",
        ));
    }

    let app_version = obj
        .get("appVersion")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown")
        .to_string();

    let (mut migrated_settings, migration) = migrate_settings_json(settings_val.clone());

    let mut excluded_fields = Vec::new();
    // Never allow imported bundle to inject privileged/volatile paths or sensitive keys
    if migrated_settings
        .general
        .last_visited_route
        .take()
        .is_some()
    {
        excluded_fields.push("general.lastVisitedRoute".to_string());
    }
    migrated_settings.window_placement.main_bounds = None;
    migrated_settings.window_placement.utility_bounds.clear();

    let mut clean_modules = HashMap::new();
    for (k, v) in &migrated_settings.module_settings {
        clean_modules.insert(
            k.clone(),
            strip_sensitive_keys_from_value(
                v,
                &mut excluded_fields,
                &format!("moduleSettings.{k}"),
            ),
        );
    }
    // A whole-settings restore must not bypass the launcher's per-command review.
    // Do this only on import, never on a normal restart or export.
    if let Some(items) = clean_modules
        .get_mut("launcher")
        .and_then(|v| v.get_mut("custom"))
        .and_then(serde_json::Value::as_array_mut)
    {
        let mut changed = false;
        for item in items
            .iter_mut()
            .filter_map(serde_json::Value::as_object_mut)
        {
            changed |= item.get("enabled").is_some_and(|v| v != false);
            item.insert("enabled".into(), serde_json::Value::Bool(false));
        }
        if changed {
            excluded_fields.push("moduleSettings.launcher.custom.enabled".into());
        }
    }
    migrated_settings.module_settings = clean_modules;

    let mut categories = Vec::new();
    if let Some(s_obj) = settings_val.as_object() {
        for key in [
            "general",
            "themeMode",
            "densityMode",
            "appearance",
            "languageMode",
            "localeFormat",
            "effects",
            "windowPlacement",
            "layout",
            "accessibility",
            "developer",
            "moduleSettings",
        ] {
            if s_obj.contains_key(key) {
                categories.push(key.to_string());
            }
        }
    }

    let preview = ImportPreviewResult {
        valid: true,
        format_version: migration.from_version,
        app_version,
        migrated_from_version: if migration.migrated {
            Some(migration.from_version)
        } else {
            None
        },
        categories,
        excluded_fields,
        warnings: migration.warnings,
    };

    Ok((migrated_settings, preview))
}

pub fn settings_file_path(config_dir: &Path) -> PathBuf {
    config_dir.join(SETTINGS_FILE_NAME)
}

/// Loads persisted settings with explicit schema migration metadata.
pub fn load_settings_with_migration(config_dir: &Path) -> (AppSettings, SettingsMigrationInfo) {
    let path = settings_file_path(config_dir);
    let raw = match fs::read_to_string(&path) {
        Ok(content) => content,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return (
                AppSettings::default(),
                SettingsMigrationInfo {
                    schema_version: CURRENT_SETTINGS_SCHEMA_VERSION,
                    migrated: false,
                    from_version: CURRENT_SETTINGS_SCHEMA_VERSION,
                    warnings: Vec::new(),
                },
            );
        }
        Err(err) => {
            log_event(
                LogLevel::Warn,
                "storage::settings",
                &format!("Failed to read settings file, falling back to defaults: {err}"),
            );
            return (
                AppSettings::default(),
                SettingsMigrationInfo {
                    schema_version: CURRENT_SETTINGS_SCHEMA_VERSION,
                    migrated: false,
                    from_version: CURRENT_SETTINGS_SCHEMA_VERSION,
                    warnings: vec!["errors:settings.readFallback".to_string()],
                },
            );
        }
    };

    match serde_json::from_str::<serde_json::Value>(&raw) {
        Ok(value) => migrate_settings_json(value),
        Err(err) => {
            log_event(
                LogLevel::Warn,
                "storage::settings",
                &format!("Corrupted settings file detected, falling back to defaults: {err}"),
            );
            (
                AppSettings::default(),
                SettingsMigrationInfo {
                    schema_version: CURRENT_SETTINGS_SCHEMA_VERSION,
                    migrated: false,
                    from_version: CURRENT_SETTINGS_SCHEMA_VERSION,
                    warnings: vec!["errors:settings.corruptedFallback".to_string()],
                },
            )
        }
    }
}

/// Loads persisted settings from disk, falling back to safe defaults if missing or corrupted.
pub fn load_settings(config_dir: &Path) -> AppSettings {
    load_settings_with_migration(config_dir).0
}

/// Persists settings atomically via write-to-temp + rename to avoid half-written files.
pub fn save_settings(config_dir: &Path, settings: &AppSettings) -> AppResult<()> {
    fs::create_dir_all(config_dir).map_err(|err| {
        AppError::new(ErrorCode::StorageError)
            .with_retryable(false)
            .with_source(err)
    })?;

    let payload = serde_json::to_string_pretty(settings).map_err(|err| {
        AppError::new(ErrorCode::StorageError)
            .with_retryable(false)
            .with_source(err)
    })?;

    let tmp_path = config_dir.join(SETTINGS_TMP_FILE_NAME);
    let target_path = settings_file_path(config_dir);

    fs::write(&tmp_path, payload).map_err(|err| {
        AppError::new(ErrorCode::StorageError)
            .with_retryable(false)
            .with_source(err)
    })?;

    if target_path.exists() {
        let _ = fs::remove_file(&target_path);
    }

    fs::rename(&tmp_path, &target_path).map_err(|err| {
        let _ = fs::remove_file(&tmp_path);
        AppError::new(ErrorCode::StorageError)
            .with_retryable(false)
            .with_source(err)
    })?;

    Ok(())
}

/// Updates settings atomically by merging with the latest on-disk settings to avoid clobbering sibling fields.
pub fn update_settings<F>(config_dir: &Path, mutate: F) -> AppResult<AppSettings>
where
    F: FnOnce(&mut AppSettings),
{
    let mut current = load_settings(config_dir);
    mutate(&mut current);
    save_settings(config_dir, &current)?;
    Ok(current)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("desktop-tools-{label}-{nanos}"))
    }

    #[test]
    fn falls_back_to_system_when_settings_file_is_missing() {
        let dir = unique_temp_dir("missing");
        let loaded = load_settings(&dir);
        assert_eq!(loaded.theme_mode, ThemeMode::System);
        assert_eq!(loaded.language_mode, LanguageMode::System);
        assert_eq!(loaded.density_mode, DensityMode::Standard);
    }

    #[test]
    fn falls_back_to_defaults_when_settings_file_is_corrupted() {
        let dir = unique_temp_dir("corrupt");
        let _ = fs::create_dir_all(&dir);
        let write_ok = fs::write(settings_file_path(&dir), "{ not valid json");
        assert!(write_ok.is_ok());

        let loaded = load_settings(&dir);
        assert_eq!(loaded.theme_mode, ThemeMode::System);
        assert_eq!(loaded.language_mode, LanguageMode::System);
        assert_eq!(loaded.density_mode, DensityMode::Standard);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn preserves_valid_sibling_fields_when_one_field_is_invalid() {
        let dir = unique_temp_dir("partial-invalid");
        let _ = fs::create_dir_all(&dir);
        let write_ok = fs::write(
            settings_file_path(&dir),
            r#"{"themeMode":"dark","languageMode":"xx-INVALID","densityMode":"ultra-wide"}"#,
        );
        assert!(write_ok.is_ok());

        let loaded = load_settings(&dir);
        assert_eq!(loaded.theme_mode, ThemeMode::Dark);
        assert_eq!(loaded.language_mode, LanguageMode::System);
        assert_eq!(loaded.density_mode, DensityMode::Standard);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn round_trips_theme_language_and_density_atomically() {
        let dir = unique_temp_dir("roundtrip");
        let first = update_settings(&dir, |s| s.theme_mode = ThemeMode::Dark);
        assert!(first.is_ok());

        let second = update_settings(&dir, |s| s.language_mode = LanguageMode::ZhTw);
        assert!(second.is_ok());

        let third = update_settings(&dir, |s| s.density_mode = DensityMode::Compact);
        assert!(third.is_ok());

        let fourth = update_settings(&dir, |s| {
            s.effects.motion_mode = MotionMode::Reduced;
            s.effects.page_transitions = false;
            s.effects.data_animations = false;
            s.effects.animated_icons = false;
            s.effects.glass_icons = false;
            s.effects.low_performance_mode = true;
            s.effects.glass_materials = false;
            s.effects.shader_effects = false;
            s.effects.material_quality = MaterialQualityMode::High;
            s.effects.dynamic_material_lighting = false;
        });
        assert!(fourth.is_ok());

        let loaded = load_settings(&dir);
        assert_eq!(loaded.theme_mode, ThemeMode::Dark);
        assert_eq!(loaded.language_mode, LanguageMode::ZhTw);
        assert_eq!(loaded.density_mode, DensityMode::Compact);
        assert_eq!(loaded.effects.motion_mode, MotionMode::Reduced);
        assert!(!loaded.effects.page_transitions);
        assert!(!loaded.effects.data_animations);
        assert!(!loaded.effects.animated_icons);
        assert!(!loaded.effects.glass_icons);
        assert!(loaded.effects.low_performance_mode);
        assert!(!loaded.effects.glass_materials);
        assert!(!loaded.effects.shader_effects);
        assert_eq!(loaded.effects.material_quality, MaterialQualityMode::High);
        assert!(!loaded.effects.dynamic_material_lighting);

        let fifth = update_settings(&dir, |s| {
            s.layout.sidebar_expanded = false;
            s.layout.sidebar_width = 280;
            s.layout.inspector_open = true;
            s.window_placement.main_maximized = true;
            s.window_placement.native_backdrop = NativeWindowBackdrop::Mica;
        });
        assert!(fifth.is_ok());

        let loaded2 = load_settings(&dir);
        assert!(!loaded2.layout.sidebar_expanded);
        assert_eq!(loaded2.layout.sidebar_width, 280);
        assert!(loaded2.layout.inspector_open);
        assert!(loaded2.window_placement.main_maximized);
        assert_eq!(
            loaded2.window_placement.native_backdrop,
            NativeWindowBackdrop::Mica
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn migrates_legacy_v1_settings_without_data_loss() {
        let dir = unique_temp_dir("migrate-v1");
        let _ = fs::create_dir_all(&dir);
        let write_ok = fs::write(
            settings_file_path(&dir),
            r#"{"themeMode":"dark","languageMode":"zh-CN","densityMode":"compact"}"#,
        );
        assert!(write_ok.is_ok());

        let (loaded, migration) = load_settings_with_migration(&dir);
        assert_eq!(loaded.schema_version, CURRENT_SETTINGS_SCHEMA_VERSION);
        assert!(migration.migrated);
        assert_eq!(migration.from_version, 1);
        assert_eq!(loaded.theme_mode, ThemeMode::Dark);
        assert_eq!(loaded.language_mode, LanguageMode::ZhCn);
        assert_eq!(loaded.density_mode, DensityMode::Compact);
        assert_eq!(loaded.appearance.accent_color, "cobalt");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn imported_launcher_commands_require_review() -> AppResult<()> {
        let mut settings = AppSettings::default();
        settings.module_settings.insert("launcher".into(), serde_json::json!({
            "pinyin": true,
            "custom":[{"id":"a","type":"web","name":"Docs","target":"https://example.org","enabled":true},
                      {"id":"b","type":"command","name":"Monitor","target":"module.openMonitor","enabled":"true"}]
        }));
        let bundle = build_sanitized_export_bundle(&settings, "0.1.0", 1_700_000_000_000);
        assert_eq!(
            bundle.settings.module_settings["launcher"]["custom"][0]["enabled"],
            true
        );
        let (imported, preview) =
            parse_and_validate_import_bundle(&serde_json::json!(bundle).to_string())?;
        let launcher = &imported.module_settings["launcher"];
        assert_eq!(launcher["custom"][0]["enabled"], false);
        assert_eq!(launcher["custom"][1]["enabled"], false);
        assert_eq!(launcher["custom"][0]["target"], "https://example.org");
        assert_eq!(launcher["pinyin"], true);
        assert!(preview
            .excluded_fields
            .iter()
            .any(|s| s == "moduleSettings.launcher.custom.enabled"));
        Ok(())
    }

    #[test]
    fn sanitizes_export_bundle_and_rejects_malformed_imports() {
        let mut settings = AppSettings::default();
        settings.general.last_visited_route = Some("/process".to_string());
        settings.appearance.accent_color = sanitize_accent_color("#1d70b8");
        assert_eq!(settings.appearance.accent_color, "#1D70B8");
        assert_eq!(sanitize_accent_color("not-a-color"), "cobalt");
        assert_eq!(sanitize_start_route("https://evil.test"), "/overview");

        settings.module_settings.insert(
            "api".to_string(),
            serde_json::json!({
                "timeoutMs": 5000,
                "apiKey": "secret-123",
                "nested": { "token": "abc", "retryCount": 2 }
            }),
        );

        let bundle = build_sanitized_export_bundle(&settings, "0.1.0", 1_700_000_000_000);
        assert!(bundle.settings.general.last_visited_route.is_none());
        assert!(bundle.excluded_fields.iter().any(|f| f.contains("apiKey")));
        assert!(bundle.excluded_fields.iter().any(|f| f.contains("token")));

        let json_str = serde_json::to_string(&bundle).unwrap_or_default();
        let preview = parse_and_validate_import_bundle(&json_str);
        assert!(preview.is_ok());

        let bad_format = parse_and_validate_import_bundle(r#"{"format":"other","settings":{}}"#);
        assert!(bad_format.is_err());

        let bad_json = parse_and_validate_import_bundle("{not json");
        assert!(bad_json.is_err());
    }
}
