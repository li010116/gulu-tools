use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::EVENT_THEME_CHANGED;
use crate::core::logging::{log_event, LogLevel};
use crate::platform::windows::theme::detect_windows_system_theme;
use crate::storage::settings::{load_settings, update_settings, AppSettings, ThemeMode};

pub const THEME_PREVIEW_WINDOW_LABEL: &str = "theme-sync-preview";

/// Actual resolved visual polarity applied to webviews and native window chrome.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ResolvedTheme {
    #[default]
    Light,
    Dark,
}

impl From<tauri::Theme> for ResolvedTheme {
    fn from(value: tauri::Theme) -> Self {
        match value {
            tauri::Theme::Dark => Self::Dark,
            _ => Self::Light,
        }
    }
}

pub fn resolve_effective_theme(mode: ThemeMode, system_theme: ResolvedTheme) -> ResolvedTheme {
    match mode {
        ThemeMode::Light => ResolvedTheme::Light,
        ThemeMode::Dark => ResolvedTheme::Dark,
        ThemeMode::System => system_theme,
    }
}

/// Cross-window theme snapshot synchronized between Rust backend and all webviews.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeStateDto {
    pub mode: ThemeMode,
    pub system_theme: ResolvedTheme,
    pub resolved_theme: ResolvedTheme,
    pub revision: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_window: Option<String>,
}

#[derive(Debug)]
struct ThemeInner {
    mode: ThemeMode,
    system_theme: ResolvedTheme,
    revision: u64,
    config_dir: Option<PathBuf>,
}

/// Single source of truth for application theme state across all native windows.
#[derive(Debug)]
pub struct ThemeManagerState {
    inner: Mutex<ThemeInner>,
}

impl ThemeManagerState {
    pub fn initialize(config_dir: Option<PathBuf>, initial_system: ResolvedTheme) -> Self {
        let settings = config_dir.as_deref().map(load_settings).unwrap_or_default();

        Self {
            inner: Mutex::new(ThemeInner {
                mode: settings.theme_mode,
                system_theme: initial_system,
                revision: 1,
                config_dir,
            }),
        }
    }

    pub fn snapshot(&self, origin_window: Option<String>) -> AppResult<ThemeStateDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        Ok(ThemeStateDto {
            mode: guard.mode,
            system_theme: guard.system_theme,
            resolved_theme: resolve_effective_theme(guard.mode, guard.system_theme),
            revision: guard.revision,
            origin_window,
        })
    }

    pub fn set_mode(
        &self,
        mode: ThemeMode,
        origin_window: Option<String>,
    ) -> AppResult<(ThemeStateDto, bool)> {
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
                settings.theme_mode = mode;
            })?;
        }

        let dto = ThemeStateDto {
            mode: guard.mode,
            system_theme: guard.system_theme,
            resolved_theme: resolve_effective_theme(guard.mode, guard.system_theme),
            revision: guard.revision,
            origin_window,
        };

        Ok((dto, changed))
    }

    pub fn update_system_theme(
        &self,
        system_theme: ResolvedTheme,
        origin_window: Option<String>,
    ) -> AppResult<(ThemeStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        let changed = guard.system_theme != system_theme;
        if changed {
            guard.system_theme = system_theme;
            guard.revision = guard.revision.saturating_add(1);
        }

        let dto = ThemeStateDto {
            mode: guard.mode,
            system_theme: guard.system_theme,
            resolved_theme: resolve_effective_theme(guard.mode, guard.system_theme),
            revision: guard.revision,
            origin_window,
        };

        Ok((dto, changed))
    }

    pub fn sync_from_settings(
        &self,
        settings: &AppSettings,
        origin_window: Option<String>,
    ) -> AppResult<(ThemeStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let changed = guard.mode != settings.theme_mode;
        guard.mode = settings.theme_mode;
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }
        Ok((
            ThemeStateDto {
                mode: guard.mode,
                system_theme: guard.system_theme,
                resolved_theme: resolve_effective_theme(guard.mode, guard.system_theme),
                revision: guard.revision,
                origin_window,
            },
            changed,
        ))
    }

    /// Handles OS-driven window theme events only when user mode is `System`,
    /// preventing programmatic Light/Dark overrides from overwriting `system_theme`.
    pub fn handle_window_theme_event(
        &self,
        observed: ResolvedTheme,
    ) -> AppResult<Option<ThemeStateDto>> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        if guard.mode != ThemeMode::System || guard.system_theme == observed {
            return Ok(None);
        }

        guard.system_theme = observed;
        guard.revision = guard.revision.saturating_add(1);

        Ok(Some(ThemeStateDto {
            mode: guard.mode,
            system_theme: guard.system_theme,
            resolved_theme: observed,
            revision: guard.revision,
            origin_window: None,
        }))
    }
}

pub fn apply_native_theme_to_window(window: &WebviewWindow, mode: ThemeMode) {
    // Frameless floating overlays have no native Win32 titlebar; calling set_theme invokes
    // DefWindowProcW(WM_NCACTIVATE) to repaint caption chrome, which can bleed into the overlay.
    if window.label() == "floating-monitor" {
        return;
    }
    if let Err(err) = window.set_theme(mode.to_tauri_theme()) {
        log_event(
            LogLevel::Warn,
            "core::theme",
            &format!(
                "Failed to sync native theme on window '{}': {err}",
                window.label()
            ),
        );
    }
}

pub fn apply_native_theme_to_all_windows(app: &AppHandle, mode: ThemeMode) {
    for window in app.webview_windows().values() {
        apply_native_theme_to_window(window, mode);
    }
}

pub fn broadcast_theme_state(app: &AppHandle, dto: &ThemeStateDto) {
    if let Err(err) = app.emit(EVENT_THEME_CHANGED, dto) {
        log_event(
            LogLevel::Warn,
            "core::theme",
            &format!("Failed to broadcast theme update event: {err}"),
        );
    }
}

#[tauri::command]
pub fn theme_get_state(
    app: AppHandle,
    state: State<'_, ThemeManagerState>,
) -> AppResult<ThemeStateDto> {
    if let Some(live_os) = detect_windows_system_theme() {
        let (dto, changed) = state.update_system_theme(live_os, None)?;
        if changed {
            if dto.mode == ThemeMode::System {
                if let Some(window_mgr) = app.try_state::<crate::core::window::WindowManagerState>()
                {
                    let active_backdrop = window_mgr.active_native_backdrop();
                    if let Some(main_win) =
                        app.get_webview_window(crate::core::window::MAIN_WINDOW_LABEL)
                    {
                        crate::platform::windows::material::apply_native_window_backdrop(
                            &main_win,
                            active_backdrop,
                            dto.mode,
                            dto.system_theme,
                        );
                    }
                }
            }
            broadcast_theme_state(&app, &dto);
        }
        return Ok(dto);
    }
    state.snapshot(None)
}

#[tauri::command]
pub fn theme_set_mode(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ThemeManagerState>,
    mode: ThemeMode,
) -> AppResult<ThemeStateDto> {
    let origin = Some(window.label().to_string());
    let os_changed = if let Some(live_os) = detect_windows_system_theme() {
        state.update_system_theme(live_os, origin.clone())?.1
    } else {
        false
    };
    let (dto, mode_changed) = state.set_mode(mode, origin)?;

    apply_native_theme_to_all_windows(&app, mode);

    if let Some(window_mgr) = app.try_state::<crate::core::window::WindowManagerState>() {
        let active_backdrop = window_mgr.active_native_backdrop();
        if let Some(main_win) = app.get_webview_window(crate::core::window::MAIN_WINDOW_LABEL) {
            crate::platform::windows::material::apply_native_window_backdrop(
                &main_win,
                active_backdrop,
                mode,
                dto.system_theme,
            );
        }
    }

    if mode_changed || os_changed {
        broadcast_theme_state(&app, &dto);
    }

    Ok(dto)
}

#[tauri::command]
pub fn theme_sync_system_theme(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ThemeManagerState>,
    system_theme: ResolvedTheme,
) -> AppResult<ThemeStateDto> {
    let origin = Some(window.label().to_string());
    let effective_system = detect_windows_system_theme().unwrap_or(system_theme);
    let (dto, changed) = state.update_system_theme(effective_system, origin)?;

    if changed {
        if let Some(window_mgr) = app.try_state::<crate::core::window::WindowManagerState>() {
            let active_backdrop = window_mgr.active_native_backdrop();
            if let Some(main_win) = app.get_webview_window(crate::core::window::MAIN_WINDOW_LABEL) {
                crate::platform::windows::material::apply_native_window_backdrop(
                    &main_win,
                    active_backdrop,
                    dto.mode,
                    dto.system_theme,
                );
            }
        }
        broadcast_theme_state(&app, &dto);
    }

    Ok(dto)
}

#[tauri::command]
pub fn theme_open_preview_window(
    app: AppHandle,
    state: State<'_, ThemeManagerState>,
) -> AppResult<()> {
    let snapshot = state.snapshot(None)?;

    if let Some(existing) = app.get_webview_window(THEME_PREVIEW_WINDOW_LABEL) {
        apply_native_theme_to_window(&existing, snapshot.mode);
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(());
    }

    let mut builder = WebviewWindowBuilder::new(
        &app,
        THEME_PREVIEW_WINDOW_LABEL,
        WebviewUrl::App("index.html#/theme-window".into()),
    )
    .title("Desktop Tools — Theme Sync Preview")
    .inner_size(560.0, 520.0)
    .min_inner_size(420.0, 380.0)
    .resizable(true)
    .center();

    if let Some(native_theme) = snapshot.mode.to_tauri_theme() {
        builder = builder.theme(Some(native_theme));
    }

    let window = builder.build().map_err(|err| {
        AppError::new(ErrorCode::InternalError)
            .with_retryable(true)
            .with_source(err)
    })?;

    apply_native_theme_to_window(&window, snapshot.mode);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_system_mode_when_system_theme_changes() {
        let mgr = ThemeManagerState::initialize(None, ResolvedTheme::Light);

        let before = mgr.snapshot(None);
        assert!(before.is_ok());
        if let Ok(state) = before {
            assert_eq!(state.mode, ThemeMode::System);
            assert_eq!(state.resolved_theme, ResolvedTheme::Light);
            assert_eq!(state.revision, 1);
        }

        let updated = mgr.handle_window_theme_event(ResolvedTheme::Dark);
        assert!(updated.is_ok());
        if let Ok(Some(state)) = updated {
            assert_eq!(state.mode, ThemeMode::System);
            assert_eq!(state.system_theme, ResolvedTheme::Dark);
            assert_eq!(state.resolved_theme, ResolvedTheme::Dark);
            assert_eq!(state.revision, 2);
        }
    }

    #[test]
    fn does_not_overwrite_manual_mode_on_os_theme_event() {
        let mgr = ThemeManagerState::initialize(None, ResolvedTheme::Light);
        let set_res = mgr.set_mode(ThemeMode::Dark, Some("main".to_string()));
        assert!(set_res.is_ok());

        let event_res = mgr.handle_window_theme_event(ResolvedTheme::Light);
        assert!(event_res.is_ok());
        assert!(matches!(event_res, Ok(None)));

        let snap = mgr.snapshot(None);
        assert!(snap.is_ok());
        if let Ok(state) = snap {
            assert_eq!(state.mode, ThemeMode::Dark);
            assert_eq!(state.resolved_theme, ResolvedTheme::Dark);
        }
    }

    #[test]
    fn increments_revision_monotonically_on_changes() {
        let mgr = ThemeManagerState::initialize(None, ResolvedTheme::Light);

        let first = mgr.set_mode(ThemeMode::Dark, Some("main".to_string()));
        assert!(first.is_ok());
        let rev1 = first.map(|(dto, changed)| (dto.revision, changed));
        assert_eq!(rev1.ok(), Some((2, true)));

        let same = mgr.set_mode(ThemeMode::Dark, Some("main".to_string()));
        assert!(same.is_ok());
        let rev_same = same.map(|(dto, changed)| (dto.revision, changed));
        assert_eq!(rev_same.ok(), Some((2, false)));

        let second = mgr.set_mode(ThemeMode::Light, Some("theme-sync-preview".to_string()));
        assert!(second.is_ok());
        let rev2 = second.map(|(dto, changed)| (dto.revision, changed));
        assert_eq!(rev2.ok(), Some((3, true)));
    }

    #[test]
    fn switching_from_manual_dark_back_to_system_uses_live_os_theme() {
        let mgr = ThemeManagerState::initialize(None, ResolvedTheme::Light);
        let _ = mgr.set_mode(ThemeMode::Dark, Some("main".to_string()));
        let _ = mgr.update_system_theme(ResolvedTheme::Light, None);

        let back = mgr.set_mode(ThemeMode::System, Some("main".to_string()));
        assert!(back.is_ok());
        if let Ok((dto, changed)) = back {
            assert!(changed);
            assert_eq!(dto.mode, ThemeMode::System);
            assert_eq!(dto.system_theme, ResolvedTheme::Light);
            assert_eq!(dto.resolved_theme, ResolvedTheme::Light);
        }
    }
}
