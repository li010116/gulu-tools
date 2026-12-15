use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::{
    EVENT_LAYOUT_CHANGED, EVENT_WINDOW_CLOSED, EVENT_WINDOW_CREATED, EVENT_WINDOW_FOCUSED,
    EVENT_WINDOW_STATE_CHANGED,
};
use crate::core::locale::LocaleManagerState;
use crate::core::logging::{log_event, LogLevel};
use crate::core::theme::{apply_native_theme_to_window, ThemeManagerState};
use crate::platform::windows::display::{
    clamp_bounds_to_monitors, collect_monitor_infos, MonitorInfoDto, WindowLogicalBounds,
};
use crate::platform::windows::material::{
    apply_native_window_backdrop, query_native_material_support, NativeMaterialSupportDto,
    NativeWindowBackdrop,
};
use crate::platform::windows::window::{
    apply_clamped_window_bounds, current_monitor_id, read_window_logical_bounds,
};
use crate::storage::settings::{
    load_settings, update_settings, AppLayoutPreferences, AppSettings, WindowPlacementSettings,
};

pub const MAIN_WINDOW_LABEL: &str = "main";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WindowKind {
    Main,
    #[default]
    Utility,
    Launcher,
    Clipboard,
    CaptureOverlay,
    RecordingControl,
    FloatingMonitor,
    Preview,
    Developer,
}

impl WindowKind {
    pub const fn is_single_instance(self) -> bool {
        matches!(
            self,
            Self::Main
                | Self::Launcher
                | Self::Clipboard
                | Self::CaptureOverlay
                | Self::RecordingControl
                | Self::FloatingMonitor
        )
    }

    pub const fn persists_bounds(self) -> bool {
        matches!(
            self,
            Self::Main | Self::Utility | Self::Preview | Self::Developer | Self::FloatingMonitor
        )
    }

    pub const fn default_size(self) -> (u32, u32) {
        match self {
            Self::Main => (1280, 800),
            Self::Utility => (920, 640),
            Self::Launcher => (680, 440),
            Self::Clipboard => (480, 620),
            Self::CaptureOverlay => (960, 640),
            Self::RecordingControl => (420, 120),
            Self::FloatingMonitor => (320, 148),
            Self::Preview => (760, 560),
            Self::Developer => (960, 680),
        }
    }

    pub const fn min_size(self) -> (u32, u32) {
        match self {
            Self::Main => (800, 600),
            Self::Launcher => (520, 320),
            Self::RecordingControl => (320, 88),
            Self::FloatingMonitor => (200, 38),
            _ => (420, 340),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowStateDto {
    pub label: String,
    pub kind: WindowKind,
    pub title: String,
    pub route: String,
    pub visible: bool,
    pub focused: bool,
    pub maximized: bool,
    pub minimized: bool,
    pub always_on_top: bool,
    pub decorations: bool,
    pub native_backdrop: NativeWindowBackdrop,
    pub bounds: WindowLogicalBounds,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub monitor_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowLifecyclePayload {
    pub label: String,
    pub kind: WindowKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub state: Option<WindowStateDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenWindowRequest {
    pub kind: WindowKind,
    #[serde(default)]
    pub label: Option<String>,
    pub route: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
    #[serde(default)]
    pub always_on_top: Option<bool>,
    #[serde(default)]
    pub decorations: Option<bool>,
    #[serde(default)]
    pub native_backdrop: Option<NativeWindowBackdrop>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetWindowBoundsRequest {
    #[serde(default)]
    pub label: Option<String>,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutStateDto {
    pub version: u32,
    pub sidebar_expanded: bool,
    pub sidebar_width: u32,
    pub inspector_open: bool,
    pub inspector_width: u32,
    pub bottom_panel_open: bool,
    pub bottom_panel_height: u32,
    pub bottom_panel_tab: String,
    pub module_layouts: HashMap<String, serde_json::Value>,
    pub revision: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_window: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateLayoutRequest {
    pub sidebar_expanded: Option<bool>,
    pub sidebar_width: Option<u32>,
    pub inspector_open: Option<bool>,
    pub inspector_width: Option<u32>,
    pub bottom_panel_open: Option<bool>,
    pub bottom_panel_height: Option<u32>,
    pub bottom_panel_tab: Option<String>,
}

#[derive(Debug, Clone)]
struct ManagedWindowRecord {
    kind: WindowKind,
    title: String,
    route: String,
    native_backdrop: NativeWindowBackdrop,
    decorations: bool,
    always_on_top: bool,
    last_bounds: WindowLogicalBounds,
}

#[derive(Debug)]
struct WindowManagerInner {
    config_dir: Option<PathBuf>,
    placement: WindowPlacementSettings,
    windows: HashMap<String, ManagedWindowRecord>,
    instance_seq: u64,
}

#[derive(Debug)]
pub struct WindowManagerState {
    inner: Mutex<WindowManagerInner>,
}

impl WindowManagerState {
    pub fn initialize(config_dir: Option<PathBuf>) -> Self {
        let settings = config_dir.as_deref().map(load_settings).unwrap_or_default();
        let mut windows = HashMap::new();
        let default_main_bounds =
            settings
                .window_placement
                .main_bounds
                .unwrap_or(WindowLogicalBounds {
                    x: 120,
                    y: 80,
                    width: 1280,
                    height: 800,
                });
        windows.insert(
            MAIN_WINDOW_LABEL.to_string(),
            ManagedWindowRecord {
                kind: WindowKind::Main,
                title: "Desktop Tools".to_string(),
                route: "/overview".to_string(),
                native_backdrop: settings.window_placement.native_backdrop,
                decorations: false,
                always_on_top: settings.window_placement.main_always_on_top,
                last_bounds: default_main_bounds,
            },
        );

        Self {
            inner: Mutex::new(WindowManagerInner {
                config_dir,
                placement: settings.window_placement,
                windows,
                instance_seq: 1,
            }),
        }
    }

    pub fn saved_main_placement(&self) -> WindowPlacementSettings {
        self.inner
            .lock()
            .map(|g| g.placement.clone())
            .unwrap_or_default()
    }

    pub fn register_external_preview_window(
        &self,
        label: &str,
        kind: WindowKind,
        route: &str,
        title: &str,
    ) {
        if let Ok(mut guard) = self.inner.lock() {
            let (w, h) = kind.default_size();
            guard.windows.insert(
                label.to_string(),
                ManagedWindowRecord {
                    kind,
                    title: title.to_string(),
                    route: route.to_string(),
                    native_backdrop: NativeWindowBackdrop::None,
                    decorations: true,
                    always_on_top: false,
                    last_bounds: WindowLogicalBounds {
                        x: 140,
                        y: 100,
                        width: w,
                        height: h,
                    },
                },
            );
        }
    }

    pub fn unregister_window(&self, label: &str) -> Option<WindowKind> {
        self.inner
            .lock()
            .ok()
            .and_then(|mut guard| guard.windows.remove(label).map(|rec| rec.kind))
    }

    pub fn record_window_bounds(&self, label: &str, bounds: WindowLogicalBounds, maximized: bool) {
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        let Some(rec) = guard.windows.get_mut(label) else {
            return;
        };
        let kind = rec.kind;
        if !maximized {
            rec.last_bounds = bounds;
        }
        if !kind.persists_bounds() {
            return;
        }

        if label == MAIN_WINDOW_LABEL {
            guard.placement.main_maximized = maximized;
            if !maximized {
                guard.placement.main_bounds = Some(bounds);
            }
        } else if !maximized {
            guard
                .placement
                .utility_bounds
                .insert(label.to_string(), bounds);
        }

        let snapshot = guard.placement.clone();
        let cfg = guard.config_dir.clone();
        drop(guard);
        if let Some(ref config_dir) = cfg {
            let _ = update_settings(config_dir, |s| {
                s.window_placement = snapshot;
            });
        }
    }

    pub fn build_state_dto(&self, window: &WebviewWindow) -> Option<WindowStateDto> {
        let label = window.label().to_string();
        let rec = {
            let guard = self.inner.lock().ok()?;
            guard.windows.get(&label)?.clone()
        };
        let bounds = read_window_logical_bounds(window).unwrap_or(rec.last_bounds);
        Some(WindowStateDto {
            label,
            kind: rec.kind,
            title: rec.title,
            route: rec.route,
            visible: window.is_visible().unwrap_or(true),
            focused: window.is_focused().unwrap_or(false),
            maximized: window.is_maximized().unwrap_or(false),
            minimized: window.is_minimized().unwrap_or(false),
            always_on_top: window.is_always_on_top().unwrap_or(rec.always_on_top),
            decorations: rec.decorations,
            native_backdrop: rec.native_backdrop,
            bounds,
            monitor_id: current_monitor_id(window),
        })
    }

    pub fn open_labels(&self) -> Vec<String> {
        self.inner
            .lock()
            .map(|g| g.windows.keys().cloned().collect())
            .unwrap_or_default()
    }

    pub fn active_native_backdrop(&self) -> NativeWindowBackdrop {
        self.inner
            .lock()
            .map(|g| g.placement.native_backdrop)
            .unwrap_or(NativeWindowBackdrop::None)
    }

    pub fn set_native_backdrop_pref(&self, label: &str, backdrop: NativeWindowBackdrop) {
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        if let Some(rec) = guard.windows.get_mut(label) {
            rec.native_backdrop = backdrop;
        }
        if label == MAIN_WINDOW_LABEL {
            guard.placement.native_backdrop = backdrop;
            let snapshot = guard.placement.clone();
            if let Some(ref config_dir) = guard.config_dir {
                let _ = update_settings(config_dir, |s| {
                    s.window_placement = snapshot;
                });
            }
        }
    }
}

#[derive(Debug)]
struct LayoutInner {
    prefs: AppLayoutPreferences,
    revision: u64,
    config_dir: Option<PathBuf>,
}

#[derive(Debug)]
pub struct LayoutManagerState {
    inner: Mutex<LayoutInner>,
}

impl LayoutManagerState {
    pub fn initialize(config_dir: Option<PathBuf>) -> Self {
        let settings = config_dir.as_deref().map(load_settings).unwrap_or_default();
        Self {
            inner: Mutex::new(LayoutInner {
                prefs: settings.layout,
                revision: 1,
                config_dir,
            }),
        }
    }

    fn build_dto(
        prefs: &AppLayoutPreferences,
        revision: u64,
        origin_window: Option<String>,
    ) -> LayoutStateDto {
        LayoutStateDto {
            version: prefs.version,
            sidebar_expanded: prefs.sidebar_expanded,
            sidebar_width: prefs.sidebar_width,
            inspector_open: prefs.inspector_open,
            inspector_width: prefs.inspector_width,
            bottom_panel_open: prefs.bottom_panel_open,
            bottom_panel_height: prefs.bottom_panel_height,
            bottom_panel_tab: prefs.bottom_panel_tab.clone(),
            module_layouts: prefs.module_layouts.clone(),
            revision,
            origin_window,
        }
    }

    pub fn snapshot(&self, origin_window: Option<String>) -> AppResult<LayoutStateDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        Ok(Self::build_dto(&guard.prefs, guard.revision, origin_window))
    }

    pub fn update(
        &self,
        patch: UpdateLayoutRequest,
        origin_window: Option<String>,
    ) -> AppResult<(LayoutStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut next = guard.prefs.clone();

        if let Some(v) = patch.sidebar_expanded {
            next.sidebar_expanded = v;
        }
        if let Some(v) = patch.sidebar_width {
            next.sidebar_width = v.clamp(180, 420);
        }
        if let Some(v) = patch.inspector_open {
            next.inspector_open = v;
        }
        if let Some(v) = patch.inspector_width {
            next.inspector_width = v.clamp(240, 560);
        }
        if let Some(v) = patch.bottom_panel_open {
            next.bottom_panel_open = v;
        }
        if let Some(v) = patch.bottom_panel_height {
            next.bottom_panel_height = v.clamp(140, 480);
        }
        if let Some(v) = patch.bottom_panel_tab {
            let trimmed = v.trim();
            if !trimmed.is_empty() {
                next.bottom_panel_tab = trimmed.to_string();
            }
        }

        let changed = guard.prefs != next;
        guard.prefs = next.clone();
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }

        if let Some(ref config_dir) = guard.config_dir {
            update_settings(config_dir, |s| {
                s.layout = next;
            })?;
        }

        Ok((
            Self::build_dto(&guard.prefs, guard.revision, origin_window),
            changed,
        ))
    }

    pub fn sync_from_settings(
        &self,
        settings: &AppSettings,
        origin_window: Option<String>,
    ) -> AppResult<(LayoutStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let changed = guard.prefs != settings.layout;
        guard.prefs = settings.layout.clone();
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }
        Ok((
            Self::build_dto(&guard.prefs, guard.revision, origin_window),
            changed,
        ))
    }

    pub fn update_module_layout(
        &self,
        module_id: &str,
        value: serde_json::Value,
        origin_window: Option<String>,
    ) -> AppResult<(LayoutStateDto, bool)> {
        if !is_valid_identifier(module_id) {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }

        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let prev = guard.prefs.module_layouts.get(module_id).cloned();
        let changed = prev.as_ref() != Some(&value);
        if changed {
            guard
                .prefs
                .module_layouts
                .insert(module_id.to_string(), value);
            guard.revision = guard.revision.saturating_add(1);
            let next = guard.prefs.clone();
            if let Some(ref config_dir) = guard.config_dir {
                update_settings(config_dir, |s| {
                    s.layout = next;
                })?;
            }
        }

        Ok((
            Self::build_dto(&guard.prefs, guard.revision, origin_window),
            changed,
        ))
    }

    pub fn reset_default(
        &self,
        origin_window: Option<String>,
    ) -> AppResult<(LayoutStateDto, bool)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let defaults = AppLayoutPreferences::default();
        let changed = guard.prefs != defaults;
        guard.prefs = defaults.clone();
        if changed {
            guard.revision = guard.revision.saturating_add(1);
        }
        if let Some(ref config_dir) = guard.config_dir {
            update_settings(config_dir, |s| {
                s.layout = defaults;
            })?;
        }
        Ok((
            Self::build_dto(&guard.prefs, guard.revision, origin_window),
            changed,
        ))
    }
}

pub fn is_valid_identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

/// Validates that an internal route is strictly a local app route (never remote HTTP/script URLs).
pub fn validate_internal_route(route: &str) -> AppResult<String> {
    let trimmed = route.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !trimmed.starts_with('/')
        || trimmed.starts_with("//")
        || lower.contains("http:")
        || lower.contains("https:")
        || lower.contains("javascript:")
        || lower.contains("data:")
        || trimmed.len() > 256
    {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    Ok(trimmed.to_string())
}

fn emit_window_state(app: &AppHandle, state: &WindowStateDto) {
    let _ = app.emit(EVENT_WINDOW_STATE_CHANGED, state);
}

#[tauri::command]
pub async fn window_open(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    theme_mgr: State<'_, ThemeManagerState>,
    locale_mgr: State<'_, LocaleManagerState>,
    request: OpenWindowRequest,
) -> AppResult<WindowStateDto> {
    if request.kind == WindowKind::Main {
        if let Some(main_win) = app.get_webview_window(MAIN_WINDOW_LABEL) {
            let _ = main_win.unminimize();
            let _ = main_win.show();
            let _ = main_win.set_focus();
            if let Some(dto) = window_mgr.build_state_dto(&main_win) {
                return Ok(dto);
            }
        }
        return Err(AppError::new(ErrorCode::NotFound));
    }

    let safe_route = validate_internal_route(&request.route)?;
    let requested_label = match request.label {
        Some(ref raw) => {
            if !is_valid_identifier(raw) || raw == MAIN_WINDOW_LABEL {
                return Err(AppError::new(ErrorCode::InvalidArgument));
            }
            raw.clone()
        }
        None => {
            let prefix = match request.kind {
                WindowKind::Launcher => "launcher",
                WindowKind::Clipboard => "clipboard",
                WindowKind::CaptureOverlay => "capture-overlay",
                WindowKind::RecordingControl => "recording-control",
                WindowKind::FloatingMonitor => "floating-monitor",
                WindowKind::Preview => "preview-win",
                WindowKind::Developer => "dev-win",
                WindowKind::Utility | WindowKind::Main => "utility-win",
            };
            if request.kind.is_single_instance() {
                prefix.to_string()
            } else {
                let seq = window_mgr
                    .inner
                    .lock()
                    .map(|mut g| {
                        g.instance_seq = g.instance_seq.saturating_add(1);
                        g.instance_seq
                    })
                    .unwrap_or(1);
                format!("{prefix}-{seq}")
            }
        }
    };

    // Single-instance reuse: focus and restore existing window instead of duplicating
    if let Some(existing) = app.get_webview_window(&requested_label) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        if let Some(dto) = window_mgr.build_state_dto(&existing) {
            return Ok(dto);
        }
    }

    let (default_w, default_h) = request.kind.default_size();
    let (min_w, min_h) = request.kind.min_size();

    let saved_bounds = window_mgr
        .inner
        .lock()
        .ok()
        .and_then(|g| g.placement.utility_bounds.get(&requested_label).copied());

    let raw_bounds = saved_bounds.unwrap_or(WindowLogicalBounds {
        x: 160,
        y: 110,
        width: request.width.unwrap_or(default_w),
        height: request.height.unwrap_or(default_h),
    });

    let monitors = collect_monitor_infos(&caller_window);
    let clamped = clamp_bounds_to_monitors(raw_bounds, &monitors, min_w, min_h);

    let title = request
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Desktop Tools")
        .to_string();
    let decorations = request.decorations.unwrap_or(false);
    let always_on_top = request.always_on_top.unwrap_or(false);
    let requested_backdrop = request
        .native_backdrop
        .unwrap_or(NativeWindowBackdrop::None);

    let route_json =
        serde_json::to_string(&safe_route).unwrap_or_else(|_| "\"/overview\"".to_string());
    let init_route_script = format!("window.__DT_INITIAL_ROUTE__ = {route_json};");
    let webview_url = WebviewUrl::App("index.html".into());
    let needs_transparent = matches!(
        request.kind,
        WindowKind::CaptureOverlay | WindowKind::RecordingControl
    );
    let mut builder = WebviewWindowBuilder::new(&app, &requested_label, webview_url)
        .initialization_script(&init_route_script)
        .title(&title)
        .inner_size(f64::from(clamped.width), f64::from(clamped.height))
        .min_inner_size(f64::from(min_w), f64::from(min_h))
        .resizable(true)
        .decorations(decorations)
        .transparent(needs_transparent)
        .always_on_top(always_on_top)
        .center();

    if request.kind == WindowKind::FloatingMonitor {
        builder = builder.skip_taskbar(true);
    }

    let theme_snap = theme_mgr.snapshot(None)?;
    if let Some(native_theme) = theme_snap.mode.to_tauri_theme() {
        builder = builder.theme(Some(native_theme));
    }

    let created = builder.build().map_err(|err| {
        log_event(
            LogLevel::Error,
            "core::window",
            &format!("Failed to create window '{requested_label}': {err}"),
        );
        AppError::new(ErrorCode::InternalError).with_source(err)
    })?;

    if saved_bounds.is_some() {
        apply_clamped_window_bounds(&created, clamped);
    }

    apply_native_theme_to_window(&created, theme_snap.mode);
    let effective_backdrop = apply_native_window_backdrop(
        &created,
        requested_backdrop,
        theme_snap.mode,
        theme_snap.system_theme,
    );

    if let Ok(locale_snap) = locale_mgr.snapshot(None) {
        crate::core::locale::apply_native_chrome_locale_to_window(
            &created,
            locale_snap.resolved_locale,
        );
    }

    if let Ok(mut guard) = window_mgr.inner.lock() {
        guard.windows.insert(
            requested_label.clone(),
            ManagedWindowRecord {
                kind: request.kind,
                title,
                route: safe_route,
                native_backdrop: effective_backdrop,
                decorations,
                always_on_top,
                last_bounds: clamped,
            },
        );
    }

    let dto = window_mgr
        .build_state_dto(&created)
        .ok_or_else(|| AppError::new(ErrorCode::InternalError))?;

    let _ = app.emit(
        EVENT_WINDOW_CREATED,
        WindowLifecyclePayload {
            label: requested_label,
            kind: request.kind,
            state: Some(dto.clone()),
        },
    );

    Ok(dto)
}

fn resolve_target_window(
    app: &AppHandle,
    caller: &WebviewWindow,
    label: Option<String>,
) -> AppResult<WebviewWindow> {
    match label {
        Some(target) => {
            if !is_valid_identifier(&target) {
                return Err(AppError::new(ErrorCode::InvalidArgument));
            }
            app.get_webview_window(&target)
                .ok_or_else(|| AppError::new(ErrorCode::NotFound))
        }
        None => Ok(caller.clone()),
    }
}

#[tauri::command]
pub fn window_close(
    app: AppHandle,
    caller_window: WebviewWindow,
    label: Option<String>,
) -> AppResult<()> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    target
        .close()
        .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))
}

#[tauri::command]
pub fn window_focus(
    app: AppHandle,
    caller_window: WebviewWindow,
    label: Option<String>,
) -> AppResult<()> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    let _ = target.unminimize();
    let _ = target.show();
    target
        .set_focus()
        .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))
}

#[tauri::command]
pub fn window_show(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    label: Option<String>,
) -> AppResult<()> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    target
        .show()
        .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))?;
    if let Some(dto) = window_mgr.build_state_dto(&target) {
        emit_window_state(&app, &dto);
    }
    Ok(())
}

#[tauri::command]
pub fn window_hide(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    label: Option<String>,
) -> AppResult<()> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    target
        .hide()
        .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))?;
    if let Some(dto) = window_mgr.build_state_dto(&target) {
        emit_window_state(&app, &dto);
    }
    Ok(())
}

#[tauri::command]
pub fn window_minimize(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    label: Option<String>,
) -> AppResult<()> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    target
        .minimize()
        .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))?;
    if let Some(dto) = window_mgr.build_state_dto(&target) {
        emit_window_state(&app, &dto);
    }
    Ok(())
}

#[tauri::command]
pub fn window_toggle_maximize(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    label: Option<String>,
) -> AppResult<WindowStateDto> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    let is_max = target.is_maximized().unwrap_or(false);
    if is_max {
        target
            .unmaximize()
            .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))?;
    } else {
        target
            .maximize()
            .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))?;
    }
    let dto = window_mgr
        .build_state_dto(&target)
        .ok_or_else(|| AppError::new(ErrorCode::InternalError))?;
    emit_window_state(&app, &dto);
    Ok(dto)
}

#[tauri::command]
pub fn window_set_always_on_top(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    label: Option<String>,
    always_on_top: bool,
) -> AppResult<WindowStateDto> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    let target_label = target.label().to_string();
    target
        .set_always_on_top(always_on_top)
        .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))?;

    if let Ok(mut guard) = window_mgr.inner.lock() {
        if let Some(rec) = guard.windows.get_mut(&target_label) {
            rec.always_on_top = always_on_top;
        }
        if target_label == MAIN_WINDOW_LABEL {
            guard.placement.main_always_on_top = always_on_top;
            let snapshot = guard.placement.clone();
            if let Some(ref config_dir) = guard.config_dir {
                let _ = update_settings(config_dir, |s| {
                    s.window_placement = snapshot;
                });
            }
        }
    }

    let dto = window_mgr
        .build_state_dto(&target)
        .ok_or_else(|| AppError::new(ErrorCode::InternalError))?;
    emit_window_state(&app, &dto);
    Ok(dto)
}

#[tauri::command]
pub fn window_set_ignore_cursor_events(
    app: AppHandle,
    caller_window: WebviewWindow,
    label: Option<String>,
    ignore: bool,
) -> AppResult<bool> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    target
        .set_ignore_cursor_events(ignore)
        .map_err(|err| AppError::new(ErrorCode::InternalError).with_source(err))?;
    Ok(ignore)
}

#[tauri::command]
pub fn window_set_bounds(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    request: SetWindowBoundsRequest,
) -> AppResult<WindowStateDto> {
    let target = resolve_target_window(&app, &caller_window, request.label)?;
    let target_label = target.label().to_string();
    let kind = window_mgr
        .inner
        .lock()
        .ok()
        .and_then(|g| g.windows.get(&target_label).map(|r| r.kind))
        .unwrap_or(WindowKind::Utility);
    let (min_w, min_h) = kind.min_size();
    let monitors = collect_monitor_infos(&target);
    let clamped = clamp_bounds_to_monitors(
        WindowLogicalBounds {
            x: request.x,
            y: request.y,
            width: request.width,
            height: request.height,
        },
        &monitors,
        min_w,
        min_h,
    );

    if target.is_maximized().unwrap_or(false) {
        let _ = target.unmaximize();
    }
    apply_clamped_window_bounds(&target, clamped);
    window_mgr.record_window_bounds(&target_label, clamped, false);

    let dto = window_mgr
        .build_state_dto(&target)
        .ok_or_else(|| AppError::new(ErrorCode::InternalError))?;
    emit_window_state(&app, &dto);
    Ok(dto)
}

#[tauri::command]
pub fn window_get_state(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    label: Option<String>,
) -> AppResult<WindowStateDto> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    window_mgr
        .build_state_dto(&target)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound))
}

#[tauri::command]
pub fn window_list(
    app: AppHandle,
    window_mgr: State<'_, WindowManagerState>,
) -> AppResult<Vec<WindowStateDto>> {
    let labels = window_mgr.open_labels();
    let mut list = Vec::new();
    for label in labels {
        if let Some(win) = app.get_webview_window(&label) {
            if let Some(dto) = window_mgr.build_state_dto(&win) {
                list.push(dto);
            }
        }
    }
    list.sort_by(|a, b| a.label.cmp(&b.label));
    Ok(list)
}

#[tauri::command]
pub fn window_list_monitors(caller_window: WebviewWindow) -> AppResult<Vec<MonitorInfoDto>> {
    Ok(collect_monitor_infos(&caller_window))
}

#[tauri::command]
pub fn window_get_native_material_support(
    window_mgr: State<'_, WindowManagerState>,
) -> AppResult<NativeMaterialSupportDto> {
    Ok(query_native_material_support(
        window_mgr.active_native_backdrop(),
    ))
}

#[tauri::command]
pub fn window_set_native_material(
    app: AppHandle,
    caller_window: WebviewWindow,
    window_mgr: State<'_, WindowManagerState>,
    theme_mgr: State<'_, ThemeManagerState>,
    label: Option<String>,
    backdrop: NativeWindowBackdrop,
) -> AppResult<NativeMaterialSupportDto> {
    let target = resolve_target_window(&app, &caller_window, label)?;
    let target_label = target.label().to_string();

    let theme_snap = theme_mgr.snapshot(None)?;
    let effective =
        apply_native_window_backdrop(&target, backdrop, theme_snap.mode, theme_snap.system_theme);
    window_mgr.set_native_backdrop_pref(&target_label, effective);

    if let Some(dto) = window_mgr.build_state_dto(&target) {
        emit_window_state(&app, &dto);
    }

    Ok(query_native_material_support(effective))
}

#[tauri::command]
pub fn layout_get_state(layout_mgr: State<'_, LayoutManagerState>) -> AppResult<LayoutStateDto> {
    layout_mgr.snapshot(None)
}

#[tauri::command]
pub fn layout_update_state(
    app: AppHandle,
    window: WebviewWindow,
    layout_mgr: State<'_, LayoutManagerState>,
    patch: UpdateLayoutRequest,
) -> AppResult<LayoutStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = layout_mgr.update(patch, origin)?;
    if changed {
        let _ = app.emit(EVENT_LAYOUT_CHANGED, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn layout_update_module_state(
    app: AppHandle,
    window: WebviewWindow,
    layout_mgr: State<'_, LayoutManagerState>,
    module_id: String,
    value: serde_json::Value,
) -> AppResult<LayoutStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = layout_mgr.update_module_layout(&module_id, value, origin)?;
    if changed {
        let _ = app.emit(EVENT_LAYOUT_CHANGED, &dto);
    }
    Ok(dto)
}

#[tauri::command]
pub fn layout_reset_default(
    app: AppHandle,
    window: WebviewWindow,
    layout_mgr: State<'_, LayoutManagerState>,
) -> AppResult<LayoutStateDto> {
    let origin = Some(window.label().to_string());
    let (dto, changed) = layout_mgr.reset_default(origin)?;
    if changed {
        let _ = app.emit(EVENT_LAYOUT_CHANGED, &dto);
    }
    Ok(dto)
}

pub fn emit_window_focused(app: &AppHandle, window_mgr: &WindowManagerState, label: &str) {
    if let Some(win) = app.get_webview_window(label) {
        if let Some(dto) = window_mgr.build_state_dto(&win) {
            let _ = app.emit(
                EVENT_WINDOW_FOCUSED,
                WindowLifecyclePayload {
                    label: label.to_string(),
                    kind: dto.kind,
                    state: Some(dto),
                },
            );
        }
    }
}

pub fn emit_window_closed(app: &AppHandle, label: &str, kind: WindowKind) {
    let _ = app.emit(
        EVENT_WINDOW_CLOSED,
        WindowLifecyclePayload {
            label: label.to_string(),
            kind,
            state: None,
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_internal_routes_and_rejects_remote_urls() {
        assert!(validate_internal_route("/overview").is_ok());
        assert!(validate_internal_route("/process?port=8080").is_ok());
        assert!(validate_internal_route("https://evil.example").is_err());
        assert!(validate_internal_route("//evil.example").is_err());
        assert!(validate_internal_route("javascript:alert(1)").is_err());
    }

    #[test]
    fn isolates_module_layouts_and_clamps_global_layout() {
        let layout = LayoutManagerState::initialize(None);
        let init = layout.snapshot(None);
        assert!(init.is_ok());
        if let Ok(state) = init {
            assert!(state.sidebar_expanded);
            assert_eq!(state.sidebar_width, 236);
            assert!(!state.inspector_open);
        }

        let updated = layout.update(
            UpdateLayoutRequest {
                sidebar_expanded: Some(false),
                sidebar_width: Some(9999),
                inspector_open: Some(true),
                inspector_width: Some(10),
                bottom_panel_open: Some(true),
                bottom_panel_height: Some(260),
                bottom_panel_tab: Some("logs".to_string()),
            },
            Some("main".to_string()),
        );
        assert!(updated.is_ok());
        if let Ok((dto, changed)) = updated {
            assert!(changed);
            assert!(!dto.sidebar_expanded);
            assert_eq!(dto.sidebar_width, 420);
            assert_eq!(dto.inspector_width, 240);
            assert!(dto.bottom_panel_open);
            assert_eq!(dto.bottom_panel_tab, "logs");
        }

        let mod_update = layout.update_module_layout(
            "api",
            serde_json::json!({ "split": "60/40" }),
            Some("main".to_string()),
        );
        assert!(mod_update.is_ok());
        if let Ok((dto, changed)) = mod_update {
            assert!(changed);
            assert!(dto.module_layouts.contains_key("api"));
        }

        let reset = layout.reset_default(Some("main".to_string()));
        assert!(reset.is_ok());
        if let Ok((dto, _)) = reset {
            assert!(dto.sidebar_expanded);
            assert!(!dto.inspector_open);
            assert!(dto.module_layouts.is_empty());
        }
    }
}
