use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Deserializer, Serialize};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::logging::{log_event, LogLevel};

const SETTINGS_FILE_NAME: &str = "settings.json";
const SETTINGS_TMP_FILE_NAME: &str = "settings.json.tmp";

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

/// Persisted lightweight application settings stored in `<app_config_dir>/settings.json`.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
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
}

pub fn settings_file_path(config_dir: &Path) -> PathBuf {
    config_dir.join(SETTINGS_FILE_NAME)
}

/// Loads persisted settings from disk, falling back to safe defaults if missing or corrupted.
pub fn load_settings(config_dir: &Path) -> AppSettings {
    let path = settings_file_path(config_dir);
    let raw = match fs::read_to_string(&path) {
        Ok(content) => content,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return AppSettings::default();
        }
        Err(err) => {
            log_event(
                LogLevel::Warn,
                "storage::settings",
                &format!("Failed to read settings file, falling back to defaults: {err}"),
            );
            return AppSettings::default();
        }
    };

    match serde_json::from_str::<AppSettings>(&raw) {
        Ok(settings) => settings,
        Err(err) => {
            log_event(
                LogLevel::Warn,
                "storage::settings",
                &format!("Corrupted settings file detected, falling back to defaults: {err}"),
            );
            AppSettings::default()
        }
    }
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

        let _ = fs::remove_dir_all(&dir);
    }
}
