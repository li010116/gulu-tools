pub mod native_chrome;

use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::EVENT_LANGUAGE_CHANGED;
use crate::core::locale::native_chrome::NativeChromeLabels;
use crate::core::logging::{log_event, LogLevel};
use crate::core::theme::{
    apply_native_theme_to_window, ThemeManagerState, THEME_PREVIEW_WINDOW_LABEL,
};
use crate::platform::windows::locale::detect_windows_user_locale;
use crate::storage::settings::{load_settings, update_settings, AppSettings, LanguageMode};

pub const LOCALE_PREVIEW_WINDOW_LABEL: &str = "locale-sync-preview";
pub const FALLBACK_LOCALE_TAG: &str = "en-US";

/// Officially supported resolved UI locales in the initial release.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum SupportedLocale {
    #[serde(rename = "zh-CN")]
    ZhCn,
    #[serde(rename = "zh-TW")]
    ZhTw,
    #[default]
    #[serde(rename = "en-US")]
    EnUs,
}

impl SupportedLocale {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ZhCn => "zh-CN",
            Self::ZhTw => "zh-TW",
            Self::EnUs => "en-US",
        }
    }
}

/// Resolves any BCP-47 locale tag into a supported UI locale, falling back to `en-US`.
pub fn resolve_locale_tag(raw_tag: &str) -> SupportedLocale {
    let normalized = raw_tag.trim().to_ascii_lowercase().replace('_', "-");
    if normalized.is_empty() {
        return SupportedLocale::EnUs;
    }

    if normalized.starts_with("zh") {
        if normalized.contains("-tw")
            || normalized.contains("-hk")
            || normalized.contains("-mo")
            || normalized.contains("-hant")
        {
            return SupportedLocale::ZhTw;
        }
        return SupportedLocale::ZhCn;
    }

    if normalized.starts_with("en") {
        return SupportedLocale::EnUs;
    }

    SupportedLocale::EnUs
}

pub fn resolve_effective_locale(mode: LanguageMode, system_locale: &str) -> SupportedLocale {
    match mode {
        LanguageMode::ZhCn => SupportedLocale::ZhCn,
        LanguageMode::ZhTw => SupportedLocale::ZhTw,
        LanguageMode::EnUs => SupportedLocale::EnUs,
        LanguageMode::System => resolve_locale_tag(system_locale),
    }
}

pub fn sanitize_locale_tag(raw: Option<&str>) -> Option<String> {
    let trimmed = raw?.trim();
    if trimmed.is_empty() || trimmed.len() > 35 {
        return None;
    }
    if trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        Some(trimmed.replace('_', "-"))
    } else {
        None
    }
}

/// Cross-window authoritative locale snapshot synchronized between Rust and all webviews.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocaleStateDto {
    pub mode: LanguageMode,
    pub system_locale: String,
    pub resolved_locale: SupportedLocale,
    pub formatting_locale: String,
    pub revision: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_window: Option<String>,
}

#[derive(Debug)]
struct LocaleInner {
    mode: LanguageMode,
    system_locale: String,
    formatting_locale_override: Option<String>,
    revision: u64,
    config_dir: Option<PathBuf>,
}

/// Single authoritative source of truth for application language across all windows.
#[derive(Debug)]
pub struct LocaleManagerState {
    inner: Mutex<LocaleInner>,
}

impl LocaleManagerState {
    pub fn initialize(config_dir: Option<PathBuf>, detected_system_locale: Option<String>) -> Self {
        let settings = config_dir.as_deref().map(load_settings).unwrap_or_default();

        let system_locale = sanitize_locale_tag(detected_system_locale.as_deref())
            .unwrap_or_else(|| FALLBACK_LOCALE_TAG.to_string());

        Self {
            inner: Mutex::new(LocaleInner {
                mode: settings.language_mode,
                system_locale,
                formatting_locale_override: sanitize_locale_tag(
                    settings.formatting_locale.as_deref(),
                ),
                revision: 1,
                config_dir,
            }),
        }
    }

    fn build_dto(inner: &LocaleInner, origin_window: Option<String>) -> LocaleStateDto {
        let resolved_locale = resolve_effective_locale(inner.mode, &inner.system_locale);
        let formatting_locale = inner
            .formatting_locale_override
            .clone()
            .unwrap_or_else(|| resolved_locale.as_str().to_string());

        LocaleStateDto {
            mode: inner.mode,
            system_locale: inner.system_locale.clone(),
            resolved_locale,
            formatting_locale,
            revision: inner.revision,
            origin_window,
        }
    }

    pub fn snapshot(&self, origin_window: Option<String>) -> AppResult<LocaleStateDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        Ok(Self::build_dto(&guard, origin_window))
    }

    pub fn set_mode(
        &self,
        mode: LanguageMode,
        origin_window: Option<String>,
    ) -> AppResult<(LocaleStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        let changed = guard.mode != mode;
        guard.mode = mode;
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }

        if let Some(ref config_dir) = guard.config_dir {
            update_settings(config_dir, |settings| {
                settings.language_mode = mode;
            })?;
        }

        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn update_system_locale(
        &self,
        system_locale: String,
        origin_window: Option<String>,
    ) -> AppResult<(LocaleStateDto, bool)> {
        let sanitized = sanitize_locale_tag(Some(&system_locale))
            .unwrap_or_else(|| FALLBACK_LOCALE_TAG.to_string());

        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        let changed = guard.system_locale != sanitized;
        if changed {
            guard.system_locale = sanitized;
            guard.revision = guard.revision.saturating_add(1);
        }

        Ok((Self::build_dto(&guard, origin_window), changed))
    }

    pub fn sync_from_settings(
        &self,
        settings: &AppSettings,
        origin_window: Option<String>,
    ) -> AppResult<(LocaleStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let next_override = sanitize_locale_tag(settings.formatting_locale.as_deref());
        let changed = guard.mode != settings.language_mode
            || guard.formatting_locale_override != next_override;
        guard.mode = settings.language_mode;
        guard.formatting_locale_override = next_override;
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }
        Ok((Self::build_dto(&guard, origin_window), changed))
    }
}

pub fn apply_native_chrome_locale_to_window(window: &WebviewWindow, locale: SupportedLocale) {
    let labels = NativeChromeLabels::for_locale(locale);
    let title = match window.label() {
        crate::core::window::MAIN_WINDOW_LABEL => labels.main_window_title,
        THEME_PREVIEW_WINDOW_LABEL => labels.theme_preview_window_title,
        LOCALE_PREVIEW_WINDOW_LABEL => labels.locale_preview_window_title,
        _ => return,
    };

    if let Err(err) = window.set_title(title) {
        log_event(
            LogLevel::Warn,
            "core::locale",
            &format!(
                "Failed to update native title on window '{}': {err}",
                window.label()
            ),
        );
    }
}

pub fn apply_native_chrome_locale_to_all_windows(app: &AppHandle, locale: SupportedLocale) {
    for window in app.webview_windows().values() {
        apply_native_chrome_locale_to_window(window, locale);
    }
}

pub fn broadcast_locale_state(app: &AppHandle, dto: &LocaleStateDto) {
    crate::core::tray::refresh_tray_menu(app);
    if let Err(err) = app.emit(EVENT_LANGUAGE_CHANGED, dto) {
        log_event(
            LogLevel::Warn,
            "core::locale",
            &format!("Failed to broadcast language update event: {err}"),
        );
    }
}

#[tauri::command]
pub fn locale_get_state(state: State<'_, LocaleManagerState>) -> AppResult<LocaleStateDto> {
    state.snapshot(None)
}

#[tauri::command]
pub fn locale_set_mode(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, LocaleManagerState>,
    mode: LanguageMode,
) -> AppResult<LocaleStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.set_mode(mode, origin)?;

    apply_native_chrome_locale_to_all_windows(&app, dto.resolved_locale);

    if changed {
        broadcast_locale_state(&app, &dto);
    }

    Ok(dto)
}

#[tauri::command]
pub fn locale_sync_system_locale(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, LocaleManagerState>,
    fallback_locale: Option<String>,
) -> AppResult<LocaleStateDto> {
    let detected = detect_windows_user_locale()
        .or_else(|| sanitize_locale_tag(fallback_locale.as_deref()))
        .unwrap_or_else(|| FALLBACK_LOCALE_TAG.to_string());

    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update_system_locale(detected, origin)?;

    if changed {
        apply_native_chrome_locale_to_all_windows(&app, dto.resolved_locale);
        broadcast_locale_state(&app, &dto);
    }

    Ok(dto)
}

#[tauri::command]
pub fn locale_get_native_labels(
    state: State<'_, LocaleManagerState>,
) -> AppResult<NativeChromeLabels> {
    let snap = state.snapshot(None)?;
    Ok(NativeChromeLabels::for_locale(snap.resolved_locale))
}

#[tauri::command]
pub fn locale_open_preview_window(
    app: AppHandle,
    locale_state: State<'_, LocaleManagerState>,
    theme_state: State<'_, ThemeManagerState>,
) -> AppResult<()> {
    let locale_snap = locale_state.snapshot(None)?;
    let theme_snap = theme_state.snapshot(None)?;
    let labels = NativeChromeLabels::for_locale(locale_snap.resolved_locale);

    if let Some(existing) = app.get_webview_window(LOCALE_PREVIEW_WINDOW_LABEL) {
        apply_native_theme_to_window(&existing, theme_snap.mode);
        apply_native_chrome_locale_to_window(&existing, locale_snap.resolved_locale);
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(());
    }

    let mut builder = WebviewWindowBuilder::new(
        &app,
        LOCALE_PREVIEW_WINDOW_LABEL,
        WebviewUrl::App("index.html#/i18n-window".into()),
    )
    .title(labels.locale_preview_window_title)
    .inner_size(600.0, 560.0)
    .min_inner_size(440.0, 400.0)
    .resizable(true)
    .center();

    if let Some(native_theme) = theme_snap.mode.to_tauri_theme() {
        builder = builder.theme(Some(native_theme));
    }

    let window = builder.build().map_err(|err| {
        AppError::new(ErrorCode::InternalError)
            .with_retryable(true)
            .with_source(err)
    })?;

    apply_native_theme_to_window(&window, theme_snap.mode);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_simplified_traditional_english_and_fallback_tags() {
        assert_eq!(resolve_locale_tag("zh-CN"), SupportedLocale::ZhCn);
        assert_eq!(resolve_locale_tag("zh-Hans-CN"), SupportedLocale::ZhCn);
        assert_eq!(resolve_locale_tag("zh-SG"), SupportedLocale::ZhCn);
        assert_eq!(resolve_locale_tag("zh-TW"), SupportedLocale::ZhTw);
        assert_eq!(resolve_locale_tag("zh-Hant-HK"), SupportedLocale::ZhTw);
        assert_eq!(resolve_locale_tag("zh-MO"), SupportedLocale::ZhTw);
        assert_eq!(resolve_locale_tag("en-US"), SupportedLocale::EnUs);
        assert_eq!(resolve_locale_tag("en-GB"), SupportedLocale::EnUs);
        assert_eq!(resolve_locale_tag("ja-JP"), SupportedLocale::EnUs);
        assert_eq!(resolve_locale_tag(""), SupportedLocale::EnUs);
    }

    #[test]
    fn preserves_system_mode_and_does_not_overwrite_manual_choice() {
        let mgr = LocaleManagerState::initialize(None, Some("zh-CN".to_string()));
        let first = mgr.update_system_locale("zh-TW".to_string(), None);
        assert!(first.is_ok());
        if let Ok((dto, changed)) = first {
            assert!(changed);
            assert_eq!(dto.mode, LanguageMode::System);
            assert_eq!(dto.resolved_locale, SupportedLocale::ZhTw);
            assert_eq!(dto.revision, 2);
        }

        let manual = mgr.set_mode(LanguageMode::EnUs, Some("main".to_string()));
        assert!(manual.is_ok());
        let os_change = mgr.update_system_locale("zh-CN".to_string(), None);
        assert!(os_change.is_ok());
        if let Ok((dto, _)) = os_change {
            assert_eq!(dto.mode, LanguageMode::EnUs);
            assert_eq!(dto.system_locale, "zh-CN");
            assert_eq!(dto.resolved_locale, SupportedLocale::EnUs);
        }
    }
}
