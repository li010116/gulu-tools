use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State, WebviewWindow};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::EVENT_EFFECTS_CHANGED;
use crate::core::logging::{log_event, LogLevel};
use crate::storage::settings::{
    load_settings, update_settings, AppSettings, EffectsPreferences, MaterialQualityMode,
    MotionMode,
};

/// Cross-window authoritative motion, icon & material effects snapshot synchronized between Rust and all webviews.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectsStateDto {
    pub motion_mode: MotionMode,
    pub page_transitions: bool,
    pub data_animations: bool,
    pub animated_icons: bool,
    pub pause_non_essential_animations: bool,
    pub glass_icons: bool,
    pub low_performance_mode: bool,
    pub glass_materials: bool,
    pub shader_effects: bool,
    pub material_quality: MaterialQualityMode,
    pub dynamic_material_lighting: bool,
    pub revision: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_window: Option<String>,
}

/// Partial update payload for motion, icon & material effect preferences.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateEffectsRequest {
    pub motion_mode: Option<MotionMode>,
    pub page_transitions: Option<bool>,
    pub data_animations: Option<bool>,
    pub animated_icons: Option<bool>,
    pub pause_non_essential_animations: Option<bool>,
    pub glass_icons: Option<bool>,
    pub low_performance_mode: Option<bool>,
    pub glass_materials: Option<bool>,
    pub shader_effects: Option<bool>,
    pub material_quality: Option<MaterialQualityMode>,
    pub dynamic_material_lighting: Option<bool>,
}

#[derive(Debug)]
struct EffectsInner {
    prefs: EffectsPreferences,
    revision: u64,
    config_dir: Option<PathBuf>,
}

/// Single authoritative source of truth for icon & material degradation preferences.
#[derive(Debug)]
pub struct EffectsManagerState {
    inner: Mutex<EffectsInner>,
}

impl EffectsManagerState {
    pub fn initialize(config_dir: Option<PathBuf>) -> Self {
        let settings = config_dir.as_deref().map(load_settings).unwrap_or_default();

        Self {
            inner: Mutex::new(EffectsInner {
                prefs: settings.effects,
                revision: 1,
                config_dir,
            }),
        }
    }

    fn build_dto(
        prefs: EffectsPreferences,
        revision: u64,
        origin_window: Option<String>,
    ) -> EffectsStateDto {
        EffectsStateDto {
            motion_mode: prefs.motion_mode,
            page_transitions: prefs.page_transitions,
            data_animations: prefs.data_animations,
            animated_icons: prefs.animated_icons,
            pause_non_essential_animations: prefs.pause_non_essential_animations,
            glass_icons: prefs.glass_icons,
            low_performance_mode: prefs.low_performance_mode,
            glass_materials: prefs.glass_materials,
            shader_effects: prefs.shader_effects,
            material_quality: prefs.material_quality,
            dynamic_material_lighting: prefs.dynamic_material_lighting,
            revision,
            origin_window,
        }
    }

    pub fn snapshot(&self, origin_window: Option<String>) -> AppResult<EffectsStateDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        Ok(Self::build_dto(guard.prefs, guard.revision, origin_window))
    }

    pub fn update(
        &self,
        patch: UpdateEffectsRequest,
        origin_window: Option<String>,
    ) -> AppResult<(EffectsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        let mut next = guard.prefs;
        if let Some(v) = patch.motion_mode {
            next.motion_mode = v;
        }
        if let Some(v) = patch.page_transitions {
            next.page_transitions = v;
        }
        if let Some(v) = patch.data_animations {
            next.data_animations = v;
        }
        if let Some(v) = patch.animated_icons {
            next.animated_icons = v;
        }
        if let Some(v) = patch.pause_non_essential_animations {
            next.pause_non_essential_animations = v;
        }
        if let Some(v) = patch.glass_icons {
            next.glass_icons = v;
        }
        if let Some(v) = patch.low_performance_mode {
            next.low_performance_mode = v;
        }
        if let Some(v) = patch.glass_materials {
            next.glass_materials = v;
        }
        if let Some(v) = patch.shader_effects {
            next.shader_effects = v;
        }
        if let Some(v) = patch.material_quality {
            next.material_quality = v;
        }
        if let Some(v) = patch.dynamic_material_lighting {
            next.dynamic_material_lighting = v;
        }

        let changed = guard.prefs != next;
        guard.prefs = next;
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }

        if let Some(ref config_dir) = guard.config_dir {
            update_settings(config_dir, |settings| {
                settings.effects = next;
            })?;
        }

        Ok((
            Self::build_dto(guard.prefs, guard.revision, origin_window),
            changed,
        ))
    }

    pub fn reset_default(
        &self,
        origin_window: Option<String>,
    ) -> AppResult<(EffectsStateDto, bool)> {
        let defaults = EffectsPreferences::default();
        self.update(
            UpdateEffectsRequest {
                motion_mode: Some(defaults.motion_mode),
                page_transitions: Some(defaults.page_transitions),
                data_animations: Some(defaults.data_animations),
                animated_icons: Some(defaults.animated_icons),
                pause_non_essential_animations: Some(defaults.pause_non_essential_animations),
                glass_icons: Some(defaults.glass_icons),
                low_performance_mode: Some(defaults.low_performance_mode),
                glass_materials: Some(defaults.glass_materials),
                shader_effects: Some(defaults.shader_effects),
                material_quality: Some(defaults.material_quality),
                dynamic_material_lighting: Some(defaults.dynamic_material_lighting),
            },
            origin_window,
        )
    }

    pub fn sync_from_settings(
        &self,
        settings: &AppSettings,
        origin_window: Option<String>,
    ) -> AppResult<(EffectsStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let changed = guard.prefs != settings.effects;
        guard.prefs = settings.effects;
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }
        Ok((
            Self::build_dto(guard.prefs, guard.revision, origin_window),
            changed,
        ))
    }
}

pub fn broadcast_effects_state(app: &AppHandle, dto: &EffectsStateDto) {
    if let Err(err) = app.emit(EVENT_EFFECTS_CHANGED, dto) {
        log_event(
            LogLevel::Warn,
            "core::effects",
            &format!("Failed to broadcast effects update event: {err}"),
        );
    }
}

#[tauri::command]
pub fn effects_get_state(state: State<'_, EffectsManagerState>) -> AppResult<EffectsStateDto> {
    state.snapshot(None)
}

#[tauri::command]
pub fn effects_update_state(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, EffectsManagerState>,
    patch: UpdateEffectsRequest,
) -> AppResult<EffectsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.update(patch, origin)?;

    if changed {
        broadcast_effects_state(&app, &dto);
    }

    Ok(dto)
}

#[tauri::command]
pub fn effects_reset_default(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, EffectsManagerState>,
) -> AppResult<EffectsStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = state.reset_default(origin)?;

    if changed {
        broadcast_effects_state(&app, &dto);
    }

    Ok(dto)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initializes_defaults_and_increments_revision_monotonically() {
        let mgr = EffectsManagerState::initialize(None);

        let init = mgr.snapshot(None);
        assert!(init.is_ok());
        if let Ok(state) = init {
            assert_eq!(state.motion_mode, MotionMode::System);
            assert!(state.page_transitions);
            assert!(state.data_animations);
            assert!(state.animated_icons);
            assert!(state.glass_icons);
            assert!(!state.pause_non_essential_animations);
            assert!(!state.low_performance_mode);
            assert!(state.glass_materials);
            assert!(state.shader_effects);
            assert_eq!(state.material_quality, MaterialQualityMode::Auto);
            assert!(state.dynamic_material_lighting);
            assert_eq!(state.revision, 1);
        }

        let updated = mgr.update(
            UpdateEffectsRequest {
                motion_mode: Some(MotionMode::Reduced),
                page_transitions: Some(false),
                data_animations: None,
                animated_icons: Some(false),
                pause_non_essential_animations: Some(true),
                glass_icons: None,
                low_performance_mode: Some(true),
                glass_materials: Some(false),
                shader_effects: Some(false),
                material_quality: Some(MaterialQualityMode::Low),
                dynamic_material_lighting: Some(false),
            },
            Some("main".to_string()),
        );
        assert!(updated.is_ok());
        if let Ok((dto, changed)) = updated {
            assert!(changed);
            assert_eq!(dto.motion_mode, MotionMode::Reduced);
            assert!(!dto.page_transitions);
            assert!(dto.data_animations);
            assert!(!dto.animated_icons);
            assert!(dto.pause_non_essential_animations);
            assert!(dto.glass_icons);
            assert!(dto.low_performance_mode);
            assert!(!dto.glass_materials);
            assert!(!dto.shader_effects);
            assert_eq!(dto.material_quality, MaterialQualityMode::Low);
            assert!(!dto.dynamic_material_lighting);
            assert_eq!(dto.revision, 2);
        }

        let same = mgr.update(
            UpdateEffectsRequest {
                motion_mode: Some(MotionMode::Reduced),
                page_transitions: None,
                data_animations: None,
                animated_icons: Some(false),
                pause_non_essential_animations: None,
                glass_icons: None,
                low_performance_mode: None,
                glass_materials: None,
                shader_effects: None,
                material_quality: None,
                dynamic_material_lighting: None,
            },
            Some("main".to_string()),
        );
        assert!(same.is_ok());
        if let Ok((dto, changed)) = same {
            assert!(!changed);
            assert_eq!(dto.revision, 2);
        }

        let reset = mgr.reset_default(Some("main".to_string()));
        assert!(reset.is_ok());
        if let Ok((dto, changed)) = reset {
            assert!(changed);
            assert_eq!(dto.motion_mode, MotionMode::System);
            assert!(dto.page_transitions);
            assert!(dto.data_animations);
            assert!(dto.animated_icons);
            assert!(dto.glass_icons);
            assert!(!dto.pause_non_essential_animations);
            assert!(!dto.low_performance_mode);
            assert!(dto.glass_materials);
            assert!(dto.shader_effects);
            assert_eq!(dto.material_quality, MaterialQualityMode::Auto);
            assert!(dto.dynamic_material_lighting);
            assert_eq!(dto.revision, 3);
        }
    }
}
