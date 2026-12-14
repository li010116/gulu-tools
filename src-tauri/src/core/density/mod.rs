use std::path::PathBuf;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State, WebviewWindow};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::EVENT_DENSITY_CHANGED;
use crate::core::logging::{log_event, LogLevel};
use crate::storage::settings::{load_settings, update_settings, AppSettings, DensityMode};

/// Cross-window authoritative density snapshot synchronized between Rust and all webviews.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DensityStateDto {
    pub mode: DensityMode,
    pub revision: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_window: Option<String>,
}

#[derive(Debug)]
struct DensityInner {
    mode: DensityMode,
    revision: u64,
    config_dir: Option<PathBuf>,
}

/// Single authoritative source of truth for application interface density across all windows.
#[derive(Debug)]
pub struct DensityManagerState {
    inner: Mutex<DensityInner>,
}

impl DensityManagerState {
    pub fn initialize(config_dir: Option<PathBuf>) -> Self {
        let settings = config_dir.as_deref().map(load_settings).unwrap_or_default();

        Self {
            inner: Mutex::new(DensityInner {
                mode: settings.density_mode,
                revision: 1,
                config_dir,
            }),
        }
    }

    pub fn snapshot(&self, origin_window: Option<String>) -> AppResult<DensityStateDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        Ok(DensityStateDto {
            mode: guard.mode,
            revision: guard.revision,
            origin_window,
        })
    }

    pub fn set_mode(
        &self,
        mode: DensityMode,
        origin_window: Option<String>,
    ) -> AppResult<(DensityStateDto, bool)> {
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
                settings.density_mode = mode;
            })?;
        }

        let dto = DensityStateDto {
            mode: guard.mode,
            revision: guard.revision,
            origin_window,
        };

        Ok((dto, changed))
    }

    pub fn reset_default(
        &self,
        origin_window: Option<String>,
    ) -> AppResult<(DensityStateDto, bool)> {
        self.set_mode(DensityMode::default(), origin_window)
    }

    pub fn sync_from_settings(
        &self,
        settings: &AppSettings,
        origin_window: Option<String>,
    ) -> AppResult<(DensityStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let changed = guard.mode != settings.density_mode;
        guard.mode = settings.density_mode;
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }
        Ok((
            DensityStateDto {
                mode: guard.mode,
                revision: guard.revision,
                origin_window,
            },
            changed,
        ))
    }
}

pub fn broadcast_density_state(app: &AppHandle, dto: &DensityStateDto) {
    if let Err(err) = app.emit(EVENT_DENSITY_CHANGED, dto) {
        log_event(
            LogLevel::Warn,
            "core::density",
            &format!("Failed to broadcast density update event: {err}"),
        );
    }
}

#[tauri::command]
pub fn density_get_state(state: State<'_, DensityManagerState>) -> AppResult<DensityStateDto> {
    state.snapshot(None)
}

#[tauri::command]
pub fn density_set_mode(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, DensityManagerState>,
    mode: DensityMode,
) -> AppResult<DensityStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.set_mode(mode, origin)?;

    if changed {
        broadcast_density_state(&app, &dto);
    }

    Ok(dto)
}

#[tauri::command]
pub fn density_reset_default(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, DensityManagerState>,
) -> AppResult<DensityStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.reset_default(origin)?;

    if changed {
        broadcast_density_state(&app, &dto);
    }

    Ok(dto)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initializes_with_standard_default_and_increments_revision_monotonically() {
        let mgr = DensityManagerState::initialize(None);

        let init_snap = mgr.snapshot(None);
        assert!(init_snap.is_ok());
        if let Ok(state) = init_snap {
            assert_eq!(state.mode, DensityMode::Standard);
            assert_eq!(state.revision, 1);
        }

        let compact = mgr.set_mode(DensityMode::Compact, Some("main".to_string()));
        assert!(compact.is_ok());
        if let Ok((dto, changed)) = compact {
            assert!(changed);
            assert_eq!(dto.mode, DensityMode::Compact);
            assert_eq!(dto.revision, 2);
            assert_eq!(dto.origin_window.as_deref(), Some("main"));
        }

        let same = mgr.set_mode(DensityMode::Compact, Some("main".to_string()));
        assert!(same.is_ok());
        if let Ok((dto, changed)) = same {
            assert!(!changed);
            assert_eq!(dto.revision, 2);
        }

        let reset = mgr.reset_default(Some("theme-sync-preview".to_string()));
        assert!(reset.is_ok());
        if let Ok((dto, changed)) = reset {
            assert!(changed);
            assert_eq!(dto.mode, DensityMode::Standard);
            assert_eq!(dto.revision, 3);
        }
    }
}
