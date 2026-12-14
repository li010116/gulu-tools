use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

use crate::core::density::{broadcast_density_state, DensityManagerState};
use crate::core::effects::{broadcast_effects_state, EffectsManagerState};
use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::{EVENT_LAYOUT_CHANGED, EVENT_SETTINGS_CHANGED};
use crate::core::locale::{
    apply_native_chrome_locale_to_all_windows, broadcast_locale_state, LocaleManagerState,
};
use crate::core::logging::{log_event, set_runtime_log_level, DiagnosticLogLevel, LogLevel};
use crate::core::theme::{apply_native_theme_to_window, broadcast_theme_state, ThemeManagerState};
use crate::core::window::{LayoutManagerState, WindowManagerState, MAIN_WINDOW_LABEL};
use crate::platform::windows::dialog::{
    open_directory_in_explorer, pick_open_json_dialog, pick_save_json_dialog,
};
use crate::platform::windows::material::apply_native_window_backdrop;
use crate::storage::settings::{
    build_sanitized_export_bundle, load_settings, load_settings_with_migration,
    parse_and_validate_import_bundle, sanitize_accent_color, sanitize_close_behavior,
    sanitize_dnd_mode, sanitize_editor_font_size, sanitize_max_task_history,
    sanitize_retention_days, sanitize_start_route, sanitize_ui_font_scale, save_settings,
    settings_file_path, strip_sensitive_keys_from_value, update_settings, AccessibilityPreferences,
    AppSettings, AppearancePreferences, DeveloperPreferences, GeneralPreferences,
    ImportPreviewResult, LocaleFormatPreferences, NotificationPreferences, SettingsMigrationInfo,
    ShortcutBindingPref, ShortcutPreferences, TaskPreferences,
};

const MAX_IMPORT_BUNDLE_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsStateDto {
    pub schema_version: u32,
    pub general: GeneralPreferences,
    pub appearance: AppearancePreferences,
    pub locale_format: LocaleFormatPreferences,
    pub accessibility: AccessibilityPreferences,
    pub developer: DeveloperPreferences,
    pub shortcuts: ShortcutPreferences,
    pub notifications: NotificationPreferences,
    pub tasks: TaskPreferences,
    pub module_settings: HashMap<String, serde_json::Value>,
    pub migration: SettingsMigrationInfo,
    pub revision: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_window: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateGeneralSettingsRequest {
    pub default_start_route: Option<String>,
    pub restore_last_workspace: Option<bool>,
    pub last_visited_route: Option<Option<String>>,
    pub record_recent_modules: Option<bool>,
    pub restore_window_bounds: Option<bool>,
    pub restore_window_maximized: Option<bool>,
    pub launch_on_boot: Option<bool>,
    pub start_minimized: Option<bool>,
    pub start_in_tray: Option<bool>,
    pub close_behavior: Option<String>,
    pub tray_enabled: Option<bool>,
    pub background_prompt_shown: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAppearanceSettingsRequest {
    pub accent_color: Option<String>,
    pub ui_font_preset: Option<String>,
    pub ui_font_scale: Option<u16>,
    pub mono_font_preset: Option<String>,
    pub editor_font_size: Option<u16>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateLocaleFormatSettingsRequest {
    pub date_format: Option<String>,
    pub time_format: Option<String>,
    pub file_size_standard: Option<String>,
    pub network_rate_unit: Option<String>,
    pub number_grouping: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAccessibilitySettingsRequest {
    pub contrast_preference: Option<String>,
    pub reduced_motion_preference: Option<String>,
    pub enhanced_focus_ring: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDeveloperSettingsRequest {
    pub developer_mode_enabled: Option<bool>,
    pub diagnostic_log_level: Option<DiagnosticLogLevel>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateShortcutSettingsRequest {
    pub bindings: HashMap<String, ShortcutBindingPref>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNotificationSettingsRequest {
    pub in_app_enabled: Option<bool>,
    pub windows_native_enabled: Option<bool>,
    pub sound_enabled: Option<bool>,
    pub dnd_mode: Option<String>,
    pub dnd_start_hour: Option<u8>,
    pub dnd_end_hour: Option<u8>,
    pub retention_days: Option<u16>,
    pub task_completion_notify: Option<bool>,
    pub module_overrides: Option<HashMap<String, bool>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTaskSettingsRequest {
    pub notify_on_complete: Option<bool>,
    pub notify_on_failure: Option<bool>,
    pub max_history: Option<u16>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum StorageDirKind {
    Config,
    Data,
    Cache,
    Logs,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageDirectoryEntryDto {
    pub kind: StorageDirKind,
    pub path: String,
    pub exists: bool,
    pub bytes: u64,
    pub file_count: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageDiagnosticsDto {
    pub settings_file_path: String,
    pub settings_file_bytes: u64,
    pub directories: Vec<StorageDirectoryEntryDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupResultDto {
    pub kind: StorageDirKind,
    pub removed_files: u64,
    pub skipped_files: u64,
    pub freed_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportDialogResultDto {
    pub saved: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_name: Option<String>,
    pub excluded_fields: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportFilePickResultDto {
    pub picked: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub raw_json: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview: Option<ImportPreviewResult>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImportApplyMode {
    Replace,
    Merge,
}

#[derive(Debug)]
struct SettingsInner {
    schema_version: u32,
    general: GeneralPreferences,
    appearance: AppearancePreferences,
    locale_format: LocaleFormatPreferences,
    accessibility: AccessibilityPreferences,
    developer: DeveloperPreferences,
    shortcuts: ShortcutPreferences,
    notifications: NotificationPreferences,
    tasks: TaskPreferences,
    module_settings: HashMap<String, serde_json::Value>,
    migration: SettingsMigrationInfo,
    revision: u64,
    config_dir: Option<PathBuf>,
}

#[derive(Debug)]
pub struct SettingsManagerState {
    inner: Mutex<SettingsInner>,
}

impl SettingsManagerState {
    pub fn initialize(config_dir: Option<PathBuf>) -> Self {
        let (settings, migration) = config_dir
            .as_deref()
            .map(load_settings_with_migration)
            .unwrap_or_else(|| (AppSettings::default(), SettingsMigrationInfo::default()));

        set_runtime_log_level(settings.developer.diagnostic_log_level);

        Self {
            inner: Mutex::new(SettingsInner {
                schema_version: settings.schema_version,
                general: settings.general,
                appearance: settings.appearance,
                locale_format: settings.locale_format,
                accessibility: settings.accessibility,
                developer: settings.developer,
                shortcuts: settings.shortcuts,
                notifications: settings.notifications,
                tasks: settings.tasks,
                module_settings: settings.module_settings,
                migration,
                revision: 1,
                config_dir,
            }),
        }
    }

    fn build_dto(inner: &SettingsInner, origin_window: Option<String>) -> SettingsStateDto {
        SettingsStateDto {
            schema_version: inner.schema_version,
            general: inner.general.clone(),
            appearance: inner.appearance.clone(),
            locale_format: inner.locale_format.clone(),
            accessibility: inner.accessibility.clone(),
            developer: inner.developer.clone(),
            shortcuts: inner.shortcuts.clone(),
            notifications: inner.notifications.clone(),
            tasks: inner.tasks.clone(),
            module_settings: inner.module_settings.clone(),
            migration: inner.migration.clone(),
            revision: inner.revision,
            origin_window,
        }
    }

    pub fn snapshot(&self, origin_window: Option<String>) -> AppResult<SettingsStateDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        Ok(Self::build_dto(&guard, origin_window))
    }

    pub fn general_snapshot(&self) -> AppResult<GeneralPreferences> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        Ok(guard.general.clone())
    }

    pub fn sync_from_settings(
        &self,
        settings: &AppSettings,
        origin_window: Option<String>,
    ) -> AppResult<SettingsStateDto> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard.schema_version = settings.schema_version;
        guard.general = settings.general.clone();
        guard.appearance = settings.appearance.clone();
        guard.locale_format = settings.locale_format.clone();
        guard.accessibility = settings.accessibility.clone();
        guard.developer = settings.developer.clone();
        guard.shortcuts = settings.shortcuts.clone();
        guard.notifications = settings.notifications.clone();
        guard.tasks = settings.tasks.clone();
        guard.module_settings = settings.module_settings.clone();
        guard.revision = guard.revision.saturating_add(1);
        set_runtime_log_level(guard.developer.diagnostic_log_level);
        Ok(Self::build_dto(&guard, origin_window))
    }

    pub fn update_general(
        &self,
        req: UpdateGeneralSettingsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut next = guard.general.clone();
        if let Some(route) = req.default_start_route {
            next.default_start_route = sanitize_start_route(&route);
        }
        if let Some(v) = req.restore_last_workspace {
            next.restore_last_workspace = v;
        }
        if let Some(last_route) = req.last_visited_route {
            next.last_visited_route = last_route.map(|r| sanitize_start_route(&r));
        }
        if let Some(v) = req.record_recent_modules {
            next.record_recent_modules = v;
        }
        if let Some(v) = req.restore_window_bounds {
            next.restore_window_bounds = v;
        }
        if let Some(v) = req.restore_window_maximized {
            next.restore_window_maximized = v;
        }
        if let Some(v) = req.launch_on_boot {
            next.launch_on_boot = v;
        }
        if let Some(v) = req.start_minimized {
            next.start_minimized = v;
        }
        if let Some(v) = req.start_in_tray {
            next.start_in_tray = v;
        }
        if let Some(cb) = req.close_behavior {
            next.close_behavior = sanitize_close_behavior(&cb);
        }
        if let Some(v) = req.tray_enabled {
            next.tray_enabled = v;
        }
        if let Some(v) = req.background_prompt_shown {
            next.background_prompt_shown = v;
        }

        let changed = guard.general != next;
        if changed {
            guard.general = next.clone();
            guard.revision = guard.revision.saturating_add(1);
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.general = next)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_appearance(
        &self,
        req: UpdateAppearanceSettingsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut next = guard.appearance.clone();
        if let Some(accent) = req.accent_color {
            next.accent_color = sanitize_accent_color(&accent);
        }
        if let Some(font) = req.ui_font_preset {
            next.ui_font_preset = match font.trim() {
                "segoe" | "yahei" | "system" => font.trim().to_string(),
                _ => "system".to_string(),
            };
        }
        if let Some(scale) = req.ui_font_scale {
            next.ui_font_scale = sanitize_ui_font_scale(scale);
        }
        if let Some(mono) = req.mono_font_preset {
            next.mono_font_preset = match mono.trim() {
                "cascadia" | "jetbrains" | "consolas" | "system" => mono.trim().to_string(),
                _ => "cascadia".to_string(),
            };
        }
        if let Some(size) = req.editor_font_size {
            next.editor_font_size = sanitize_editor_font_size(size);
        }

        let changed = guard.appearance != next;
        if changed {
            guard.appearance = next.clone();
            guard.revision = guard.revision.saturating_add(1);
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.appearance = next)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_locale_format(
        &self,
        req: UpdateLocaleFormatSettingsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut next = guard.locale_format.clone();
        if let Some(df) = req.date_format {
            next.date_format = match df.trim() {
                "iso" | "short" | "medium" | "long" | "locale" => df.trim().to_string(),
                _ => "locale".to_string(),
            };
        }
        if let Some(tf) = req.time_format {
            next.time_format = match tf.trim() {
                "12h" | "24h" | "locale" => tf.trim().to_string(),
                _ => "locale".to_string(),
            };
        }
        if let Some(fs) = req.file_size_standard {
            next.file_size_standard = match fs.trim() {
                "decimal" | "binary" => fs.trim().to_string(),
                _ => "binary".to_string(),
            };
        }
        if let Some(net) = req.network_rate_unit {
            next.network_rate_unit = match net.trim() {
                "byte" | "bit" => net.trim().to_string(),
                _ => "bit".to_string(),
            };
        }
        if let Some(grp) = req.number_grouping {
            next.number_grouping = grp;
        }

        let changed = guard.locale_format != next;
        if changed {
            guard.locale_format = next.clone();
            guard.revision = guard.revision.saturating_add(1);
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.locale_format = next)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_accessibility(
        &self,
        req: UpdateAccessibilitySettingsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut next = guard.accessibility.clone();
        if let Some(contrast) = req.contrast_preference {
            next.contrast_preference = match contrast.trim() {
                "normal" | "high" | "system" => contrast.trim().to_string(),
                _ => "system".to_string(),
            };
        }
        if let Some(rm) = req.reduced_motion_preference {
            next.reduced_motion_preference = match rm.trim() {
                "reduce" | "no-preference" | "system" => rm.trim().to_string(),
                _ => "system".to_string(),
            };
        }
        if let Some(focus) = req.enhanced_focus_ring {
            next.enhanced_focus_ring = focus;
        }

        let changed = guard.accessibility != next;
        if changed {
            guard.accessibility = next.clone();
            guard.revision = guard.revision.saturating_add(1);
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.accessibility = next)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_developer(
        &self,
        req: UpdateDeveloperSettingsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut next = guard.developer.clone();
        if let Some(dev) = req.developer_mode_enabled {
            next.developer_mode_enabled = dev;
        }
        if let Some(lvl) = req.diagnostic_log_level {
            next.diagnostic_log_level = lvl;
        }

        let changed = guard.developer != next;
        if changed {
            guard.developer = next.clone();
            guard.revision = guard.revision.saturating_add(1);
            set_runtime_log_level(next.diagnostic_log_level);
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.developer = next)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_shortcuts(
        &self,
        req: UpdateShortcutSettingsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut bindings = HashMap::new();
        for (k, v) in req.bindings {
            let trimmed_id = k.trim();
            if trimmed_id.is_empty() || trimmed_id.len() > 80 {
                continue;
            }
            let accel = v
                .accelerator
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty() && s.len() <= 64);
            bindings.insert(
                trimmed_id.to_string(),
                ShortcutBindingPref {
                    accelerator: accel,
                    enabled: v.enabled,
                },
            );
        }
        let next = ShortcutPreferences { bindings };
        let changed = guard.shortcuts != next;
        if changed {
            guard.shortcuts = next.clone();
            guard.revision = guard.revision.saturating_add(1);
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.shortcuts = next)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_notifications(
        &self,
        req: UpdateNotificationSettingsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut next = guard.notifications.clone();
        if let Some(v) = req.in_app_enabled {
            next.in_app_enabled = v;
        }
        if let Some(v) = req.windows_native_enabled {
            next.windows_native_enabled = v;
        }
        if let Some(v) = req.sound_enabled {
            next.sound_enabled = v;
        }
        if let Some(mode) = req.dnd_mode {
            next.dnd_mode = sanitize_dnd_mode(&mode);
        }
        if let Some(h) = req.dnd_start_hour {
            next.dnd_start_hour = h.min(23);
        }
        if let Some(h) = req.dnd_end_hour {
            next.dnd_end_hour = h.min(23);
        }
        if let Some(days) = req.retention_days {
            next.retention_days = sanitize_retention_days(days);
        }
        if let Some(v) = req.task_completion_notify {
            next.task_completion_notify = v;
        }
        if let Some(overrides) = req.module_overrides {
            let mut sanitized = HashMap::new();
            for (k, v) in overrides {
                let trimmed = k.trim();
                if !trimmed.is_empty() && trimmed.len() <= 40 {
                    sanitized.insert(trimmed.to_string(), v);
                }
            }
            next.module_overrides = sanitized;
        }
        let changed = guard.notifications != next;
        if changed {
            guard.notifications = next.clone();
            guard.revision = guard.revision.saturating_add(1);
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.notifications = next)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_tasks(
        &self,
        req: UpdateTaskSettingsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut next = guard.tasks.clone();
        if let Some(v) = req.notify_on_complete {
            next.notify_on_complete = v;
        }
        if let Some(v) = req.notify_on_failure {
            next.notify_on_failure = v;
        }
        if let Some(max_hist) = req.max_history {
            next.max_history = sanitize_max_task_history(max_hist);
        }
        let changed = guard.tasks != next;
        if changed {
            guard.tasks = next.clone();
            guard.revision = guard.revision.saturating_add(1);
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.tasks = next)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_module_config(
        &self,
        module_id: &str,
        value: serde_json::Value,
        origin_window: Option<String>,
    ) -> AppResult<(SettingsStateDto, bool)> {
        if !crate::core::window::is_valid_identifier(module_id) {
            return Err(AppError::invalid_argument(
                "errors:settings.invalidModuleId",
            ));
        }
        let mut dropped = Vec::new();
        let sanitized = strip_sensitive_keys_from_value(&value, &mut dropped, module_id);

        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let prev = guard.module_settings.get(module_id).cloned();
        let changed = prev.as_ref() != Some(&sanitized);
        if changed {
            guard
                .module_settings
                .insert(module_id.to_string(), sanitized);
            guard.revision = guard.revision.saturating_add(1);
            let next_map = guard.module_settings.clone();
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| s.module_settings = next_map)?;
            }
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }
}

pub fn broadcast_settings_state(app: &AppHandle, dto: &SettingsStateDto) {
    if let Err(err) = app.emit(EVENT_SETTINGS_CHANGED, dto) {
        log_event(
            LogLevel::Warn,
            "core::settings",
            &format!("Failed to broadcast settings update event: {err}"),
        );
    }
}

fn sync_all_runtime_managers(
    app: &AppHandle,
    settings: &AppSettings,
    origin: Option<String>,
) -> AppResult<SettingsStateDto> {
    if let Some(theme_mgr) = app.try_state::<ThemeManagerState>() {
        let (dto, changed) = theme_mgr.sync_from_settings(settings, origin.clone())?;
        if let Some(window_mgr) = app.try_state::<WindowManagerState>() {
            window_mgr.set_native_backdrop_pref(
                MAIN_WINDOW_LABEL,
                settings.window_placement.native_backdrop,
            );
            if let Some(main_win) = app.get_webview_window(MAIN_WINDOW_LABEL) {
                apply_native_theme_to_window(&main_win, dto.mode);
                apply_native_window_backdrop(
                    &main_win,
                    settings.window_placement.native_backdrop,
                    dto.mode,
                    dto.system_theme,
                );
            }
        }
        if changed {
            broadcast_theme_state(app, &dto);
        }
    }

    if let Some(locale_mgr) = app.try_state::<LocaleManagerState>() {
        let (dto, changed) = locale_mgr.sync_from_settings(settings, origin.clone())?;
        if changed {
            apply_native_chrome_locale_to_all_windows(app, dto.resolved_locale);
            broadcast_locale_state(app, &dto);
        }
    }

    if let Some(density_mgr) = app.try_state::<DensityManagerState>() {
        let (dto, changed) = density_mgr.sync_from_settings(settings, origin.clone())?;
        if changed {
            broadcast_density_state(app, &dto);
        }
    }

    if let Some(effects_mgr) = app.try_state::<EffectsManagerState>() {
        let (dto, changed) = effects_mgr.sync_from_settings(settings, origin.clone())?;
        if changed {
            broadcast_effects_state(app, &dto);
        }
    }

    if let Some(layout_mgr) = app.try_state::<LayoutManagerState>() {
        let (dto, changed) = layout_mgr.sync_from_settings(settings, origin.clone())?;
        if changed {
            let _ = app.emit(EVENT_LAYOUT_CHANGED, dto);
        }
    }

    if let Some(shortcut_mgr) = app.try_state::<crate::core::shortcuts::ShortcutManagerState>() {
        shortcut_mgr.sync_from_settings(app, settings);
        if let Ok(statuses) = shortcut_mgr.list_statuses() {
            let _ = app.emit(crate::core::events::EVENT_SHORTCUTS_CHANGED, statuses);
        }
    }

    crate::core::tray::ensure_system_tray(app, settings.general.tray_enabled);

    let settings_mgr = app
        .try_state::<SettingsManagerState>()
        .ok_or_else(|| AppError::new(ErrorCode::InternalError))?;
    let next_dto = settings_mgr.sync_from_settings(settings, origin)?;
    broadcast_settings_state(app, &next_dto);
    Ok(next_dto)
}

fn dir_stats_recursive(path: &Path, depth: u8) -> (u64, u64) {
    if !path.exists() || depth > 4 {
        return (0, 0);
    }
    let Ok(entries) = fs::read_dir(path) else {
        return (0, 0);
    };
    let mut total_bytes: u64 = 0;
    let mut file_count: u64 = 0;
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_file() {
            total_bytes = total_bytes.saturating_add(meta.len());
            file_count = file_count.saturating_add(1);
        } else if meta.is_dir() {
            let (sub_b, sub_c) = dir_stats_recursive(&entry.path(), depth + 1);
            total_bytes = total_bytes.saturating_add(sub_b);
            file_count = file_count.saturating_add(sub_c);
        }
    }
    (total_bytes, file_count)
}

fn resolve_managed_storage_dir(app: &AppHandle, kind: StorageDirKind) -> AppResult<PathBuf> {
    let resolver = app.path();
    let dir = match kind {
        StorageDirKind::Config => resolver.app_config_dir(),
        StorageDirKind::Data => resolver.app_data_dir(),
        StorageDirKind::Cache => resolver.app_cache_dir(),
        StorageDirKind::Logs => resolver.app_log_dir(),
    }
    .map_err(|err| AppError::new(ErrorCode::StorageError).with_source(err))?;

    Ok(dir)
}

#[tauri::command]
pub fn settings_get_state(state: State<'_, SettingsManagerState>) -> AppResult<SettingsStateDto> {
    state.snapshot(None)
}

#[tauri::command]
pub fn settings_update_general(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    patch: UpdateGeneralSettingsRequest,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_general(patch, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_update_appearance(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    patch: UpdateAppearanceSettingsRequest,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_appearance(patch, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_update_locale_format(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    patch: UpdateLocaleFormatSettingsRequest,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_locale_format(patch, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_update_accessibility(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    patch: UpdateAccessibilitySettingsRequest,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_accessibility(patch, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_update_developer(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    patch: UpdateDeveloperSettingsRequest,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_developer(patch, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_update_shortcuts(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    patch: UpdateShortcutSettingsRequest,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_shortcuts(patch, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_update_notifications(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    patch: UpdateNotificationSettingsRequest,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_notifications(patch, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_update_tasks(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    patch: UpdateTaskSettingsRequest,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_tasks(patch, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_update_module_config(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, SettingsManagerState>,
    module_id: String,
    value: serde_json::Value,
) -> AppResult<SettingsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_module_config(&module_id, value, origin)?;
    if changed {
        broadcast_settings_state(&app, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn settings_reset_category(
    app: AppHandle,
    window: WebviewWindow,
    category: String,
) -> AppResult<SettingsStateDto> {
    let config_dir = resolve_managed_storage_dir(&app, StorageDirKind::Config)?;
    let defaults = AppSettings::default();
    let origin = Some(window.label().to_string());

    let next_settings = update_settings(&config_dir, |s| match category.as_str() {
        "general" => s.general = defaults.general.clone(),
        "appearance" => {
            s.theme_mode = defaults.theme_mode;
            s.density_mode = defaults.density_mode;
            s.appearance = defaults.appearance.clone();
            s.effects.animated_icons = defaults.effects.animated_icons;
            s.effects.glass_icons = defaults.effects.glass_icons;
        }
        "locale" | "localeFormat" => {
            s.language_mode = defaults.language_mode;
            s.formatting_locale = defaults.formatting_locale.clone();
            s.locale_format = defaults.locale_format.clone();
        }
        "effects" => s.effects = defaults.effects,
        "window" | "workspace" | "layout" => {
            s.layout = defaults.layout.clone();
            s.window_placement.native_backdrop = defaults.window_placement.native_backdrop;
            s.window_placement.main_always_on_top = defaults.window_placement.main_always_on_top;
        }
        "accessibility" => s.accessibility = defaults.accessibility.clone(),
        "developer" => s.developer = defaults.developer.clone(),
        "shortcuts" => s.shortcuts = defaults.shortcuts.clone(),
        "notifications" => s.notifications = defaults.notifications.clone(),
        "tasks" => s.tasks = defaults.tasks.clone(),
        "modules" => s.module_settings.clear(),
        "all" => {
            let preserved_bounds = s.window_placement.main_bounds;
            *s = defaults.clone();
            s.window_placement.main_bounds = preserved_bounds;
        }
        _ => {}
    })?;

    sync_all_runtime_managers(&app, &next_settings, origin)
}

#[tauri::command]
pub fn settings_get_storage_info(app: AppHandle) -> AppResult<StorageDiagnosticsDto> {
    let kinds = [
        StorageDirKind::Config,
        StorageDirKind::Data,
        StorageDirKind::Cache,
        StorageDirKind::Logs,
    ];
    let config_dir = resolve_managed_storage_dir(&app, StorageDirKind::Config)?;
    let settings_path = settings_file_path(&config_dir);
    let settings_file_bytes = fs::metadata(&settings_path).map(|m| m.len()).unwrap_or(0);

    let mut directories = Vec::new();
    for kind in kinds {
        let dir = resolve_managed_storage_dir(&app, kind)?;
        let exists = dir.exists();
        let (bytes, file_count) = dir_stats_recursive(&dir, 0);
        directories.push(StorageDirectoryEntryDto {
            kind,
            path: dir.to_string_lossy().to_string(),
            exists,
            bytes,
            file_count,
        });
    }

    Ok(StorageDiagnosticsDto {
        settings_file_path: settings_path.to_string_lossy().to_string(),
        settings_file_bytes,
        directories,
    })
}

#[tauri::command]
pub fn settings_open_storage_dir(app: AppHandle, kind: StorageDirKind) -> AppResult<()> {
    let dir = resolve_managed_storage_dir(&app, kind)?;
    if !dir.exists() {
        fs::create_dir_all(&dir)
            .map_err(|err| AppError::new(ErrorCode::StorageError).with_source(err))?;
    }
    open_directory_in_explorer(&dir)
}

#[tauri::command]
pub fn settings_clear_storage_dir(
    app: AppHandle,
    kind: StorageDirKind,
) -> AppResult<CleanupResultDto> {
    // Strictly allow clearing only regenerable cache or logs — never config or data directories.
    if !matches!(kind, StorageDirKind::Cache | StorageDirKind::Logs) {
        return Err(AppError::invalid_argument(
            "errors:settings.protectedStorageDir",
        ));
    }

    let dir = resolve_managed_storage_dir(&app, kind)?;
    if !dir.exists() {
        return Ok(CleanupResultDto {
            kind,
            removed_files: 0,
            skipped_files: 0,
            freed_bytes: 0,
        });
    }

    let mut removed_files: u64 = 0;
    let mut skipped_files: u64 = 0;
    let mut freed_bytes: u64 = 0;

    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => {
                    skipped_files = skipped_files.saturating_add(1);
                    continue;
                }
            };
            if meta.is_file() {
                let len = meta.len();
                if fs::remove_file(&path).is_ok() {
                    removed_files = removed_files.saturating_add(1);
                    freed_bytes = freed_bytes.saturating_add(len);
                } else {
                    skipped_files = skipped_files.saturating_add(1);
                }
            } else if meta.is_dir() {
                let (sub_b, sub_c) = dir_stats_recursive(&path, 0);
                if fs::remove_dir_all(&path).is_ok() {
                    removed_files = removed_files.saturating_add(sub_c);
                    freed_bytes = freed_bytes.saturating_add(sub_b);
                } else {
                    skipped_files = skipped_files.saturating_add(1);
                }
            }
        }
    }

    Ok(CleanupResultDto {
        kind,
        removed_files,
        skipped_files,
        freed_bytes,
    })
}

fn current_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(0))
        .unwrap_or(0)
}

#[tauri::command]
pub fn settings_build_export_bundle(app: AppHandle) -> AppResult<(String, Vec<String>)> {
    let config_dir = resolve_managed_storage_dir(&app, StorageDirKind::Config)?;
    let current = load_settings(&config_dir);
    let app_version = app.package_info().version.to_string();
    let bundle = build_sanitized_export_bundle(&current, &app_version, current_epoch_ms());
    let excluded = bundle.excluded_fields.clone();
    let json = serde_json::to_string_pretty(&bundle)
        .map_err(|err| AppError::new(ErrorCode::StorageError).with_source(err))?;
    Ok((json, excluded))
}

#[tauri::command]
pub async fn settings_export_with_dialog(
    app: AppHandle,
    dialog_title: String,
    default_file_name: String,
) -> AppResult<ExportDialogResultDto> {
    let config_dir = resolve_managed_storage_dir(&app, StorageDirKind::Config)?;
    let current = load_settings(&config_dir);
    let app_version = app.package_info().version.to_string();
    let bundle = build_sanitized_export_bundle(&current, &app_version, current_epoch_ms());
    let excluded = bundle.excluded_fields.clone();
    let json = serde_json::to_string_pretty(&bundle)
        .map_err(|err| AppError::new(ErrorCode::StorageError).with_source(err))?;

    let picked_path = tauri::async_runtime::spawn_blocking(move || {
        pick_save_json_dialog(&dialog_title, &default_file_name)
    })
    .await
    .map_err(|err| AppError::internal().with_source(err))?;

    let Some(target_path) = picked_path else {
        return Ok(ExportDialogResultDto {
            saved: false,
            file_name: None,
            excluded_fields: excluded,
        });
    };

    fs::write(&target_path, json)
        .map_err(|err| AppError::new(ErrorCode::StorageError).with_source(err))?;

    let file_name = target_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string());

    Ok(ExportDialogResultDto {
        saved: true,
        file_name,
        excluded_fields: excluded,
    })
}

#[tauri::command]
pub fn settings_preview_import_bundle(raw_json: String) -> AppResult<ImportPreviewResult> {
    if raw_json.len() as u64 > MAX_IMPORT_BUNDLE_BYTES {
        return Err(AppError::invalid_argument("errors:settings.bundleTooLarge"));
    }
    let (_, preview) = parse_and_validate_import_bundle(&raw_json)?;
    Ok(preview)
}

#[tauri::command]
pub async fn settings_pick_import_file_with_dialog(
    dialog_title: String,
) -> AppResult<ImportFilePickResultDto> {
    let picked_path =
        tauri::async_runtime::spawn_blocking(move || pick_open_json_dialog(&dialog_title))
            .await
            .map_err(|err| AppError::internal().with_source(err))?;

    let Some(path) = picked_path else {
        return Ok(ImportFilePickResultDto {
            picked: false,
            file_name: None,
            raw_json: None,
            preview: None,
        });
    };

    let meta = fs::metadata(&path)
        .map_err(|err| AppError::new(ErrorCode::StorageError).with_source(err))?;
    if meta.len() > MAX_IMPORT_BUNDLE_BYTES {
        return Err(AppError::invalid_argument("errors:settings.bundleTooLarge"));
    }

    let raw_json = fs::read_to_string(&path)
        .map_err(|err| AppError::new(ErrorCode::StorageError).with_source(err))?;
    let (_, preview) = parse_and_validate_import_bundle(&raw_json)?;
    let file_name = path.file_name().map(|n| n.to_string_lossy().to_string());

    Ok(ImportFilePickResultDto {
        picked: true,
        file_name,
        raw_json: Some(raw_json),
        preview: Some(preview),
    })
}

#[tauri::command]
pub fn settings_apply_import_bundle(
    app: AppHandle,
    window: WebviewWindow,
    raw_json: String,
    mode: ImportApplyMode,
    categories: Option<Vec<String>>,
) -> AppResult<SettingsStateDto> {
    if raw_json.len() as u64 > MAX_IMPORT_BUNDLE_BYTES {
        return Err(AppError::invalid_argument("errors:settings.bundleTooLarge"));
    }

    let (imported, _) = parse_and_validate_import_bundle(&raw_json)?;
    let config_dir = resolve_managed_storage_dir(&app, StorageDirKind::Config)?;
    let previous = load_settings(&config_dir);

    let mut next = match mode {
        ImportApplyMode::Replace => {
            let mut replaced = imported.clone();
            // Always preserve physical window bounds of this host
            replaced.window_placement.main_bounds = previous.window_placement.main_bounds;
            replaced.window_placement.utility_bounds =
                previous.window_placement.utility_bounds.clone();
            replaced
        }
        ImportApplyMode::Merge => {
            let mut merged = previous.clone();
            let selected = categories.unwrap_or_default();
            let apply_all = selected.is_empty();
            let wants = |name: &str| apply_all || selected.iter().any(|c| c == name);

            if wants("general") {
                merged.general = imported.general;
                merged.general.last_visited_route = previous.general.last_visited_route.clone();
            }
            if wants("appearance") {
                merged.theme_mode = imported.theme_mode;
                merged.density_mode = imported.density_mode;
                merged.appearance = imported.appearance;
            }
            if wants("locale") || wants("localeFormat") {
                merged.language_mode = imported.language_mode;
                merged.formatting_locale = imported.formatting_locale;
                merged.locale_format = imported.locale_format;
            }
            if wants("effects") {
                merged.effects = imported.effects;
            }
            if wants("window") || wants("layout") {
                merged.layout = imported.layout;
                merged.window_placement.native_backdrop = imported.window_placement.native_backdrop;
                merged.window_placement.main_always_on_top =
                    imported.window_placement.main_always_on_top;
            }
            if wants("accessibility") {
                merged.accessibility = imported.accessibility;
            }
            if wants("developer") {
                merged.developer = imported.developer;
            }
            if wants("modules") {
                for (k, v) in imported.module_settings {
                    merged.module_settings.insert(k, v);
                }
            }
            merged
        }
    };
    next.schema_version = crate::storage::settings::CURRENT_SETTINGS_SCHEMA_VERSION;

    if let Err(err) = save_settings(&config_dir, &next) {
        let _ = save_settings(&config_dir, &previous);
        return Err(err);
    }

    let origin = Some(window.label().to_string());
    match sync_all_runtime_managers(&app, &next, origin.clone()) {
        Ok(dto) => Ok(dto),
        Err(err) => {
            let _ = save_settings(&config_dir, &previous);
            let _ = sync_all_runtime_managers(&app, &previous, origin);
            Err(err)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn updates_and_sanitizes_settings_manager_domains() {
        let mgr = SettingsManagerState::initialize(None);
        let init = mgr.snapshot(None);
        assert!(init.is_ok());

        let updated = mgr.update_appearance(
            UpdateAppearanceSettingsRequest {
                accent_color: Some("#2563eb".to_string()),
                ui_font_preset: Some("segoe".to_string()),
                ui_font_scale: Some(112),
                mono_font_preset: Some("jetbrains".to_string()),
                editor_font_size: Some(30),
            },
            None,
        );
        assert!(updated.is_ok());
        if let Ok((dto, changed)) = updated {
            assert!(changed);
            assert_eq!(dto.appearance.accent_color, "#2563EB");
            assert_eq!(dto.appearance.ui_font_scale, 110);
            assert_eq!(dto.appearance.editor_font_size, 20);
        }

        let mod_res = mgr.update_module_config(
            "api",
            serde_json::json!({ "timeoutMs": 3000, "apiKey": "must-strip" }),
            None,
        );
        assert!(mod_res.is_ok());
        if let Ok((dto, _)) = mod_res {
            let api_obj = dto.module_settings.get("api");
            assert!(api_obj.is_some());
            assert!(api_obj.and_then(|v| v.get("apiKey")).is_none());
            assert_eq!(
                api_obj
                    .and_then(|v| v.get("timeoutMs"))
                    .and_then(|v| v.as_u64()),
                Some(3000)
            );
        }
    }
}
