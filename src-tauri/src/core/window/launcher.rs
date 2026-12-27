use super::*;
use crate::platform::windows::display::{foreground_monitor_origin, intersecting_monitor};
use tauri::{PhysicalPosition, PhysicalSize};

impl WindowManagerState {
    pub(crate) fn reset_launcher_placement(&self) -> AppResult<()> {
        let mut guard = self.inner.lock().map_err(|_| AppError::internal())?;
        if let Some(dir) = &guard.config_dir {
            update_settings(dir, |s| {
                s.window_placement.utility_bounds.remove("launcher");
            })?;
        }
        guard.placement.utility_bounds.remove("launcher");
        Ok(())
    }
}

fn placement(
    monitors: &[MonitorInfoDto],
    mode: &str,
    cursor: Option<(i32, i32)>,
    foreground: Option<(i32, i32)>,
    saved: Option<WindowLogicalBounds>,
    frame: (i32, i32),
) -> Option<(WindowLogicalBounds, f64)> {
    let remembered = saved
        .filter(|_| mode == "saved")
        .and_then(|bounds| intersecting_monitor(bounds, monitors));
    let active = foreground
        .filter(|_| mode == "current")
        .and_then(|origin| monitors.iter().find(|m| (m.x, m.y) == origin));
    let cursor_monitor = cursor.and_then(|(x, y)| {
        monitors.iter().find(|m| {
            (0..i64::from(m.width)).contains(&(i64::from(x) - i64::from(m.x)))
                && (0..i64::from(m.height)).contains(&(i64::from(y) - i64::from(m.y)))
        })
    });
    let target = remembered
        .or(active)
        .or(cursor_monitor)
        .or_else(|| monitors.iter().find(|m| m.is_primary))
        .or_else(|| monitors.first())?;
    let (width, height) = WindowKind::Launcher.default_size();
    let mut requested = saved.unwrap_or(WindowLogicalBounds {
        x: 0,
        y: 0,
        width,
        height,
    });
    // The saved point is the outer frame origin. Work-area constraints and
    // centering apply to the visible client rectangle, excluding resize margins.
    requested.x = requested.x.saturating_add(frame.0);
    requested.y = requested.y.saturating_add(frame.1);
    let (min_w, min_h) = WindowKind::Launcher.min_size();
    // Only clamp against the chosen work area. A different monitor's scale
    // can otherwise inflate the intersection of a centered window.
    let mut bounds =
        clamp_bounds_to_monitors(requested, std::slice::from_ref(target), min_w, min_h);
    let scale = if target.scale_factor.is_finite() && target.scale_factor > 0.25 {
        target.scale_factor
    } else {
        1.0
    };
    if remembered.is_none() {
        let offset = |work: u32, size: u32| {
            work.saturating_sub((f64::from(size) * scale).round() as u32) / 2
        };
        bounds.x = target
            .work_x
            .saturating_add(offset(target.work_width, bounds.width) as i32);
        bounds.y = target
            .work_y
            .saturating_add(offset(target.work_height, bounds.height) as i32);
    }
    bounds.x = bounds.x.saturating_sub(frame.0);
    bounds.y = bounds.y.saturating_sub(frame.1);
    Some((bounds, scale))
}

pub(super) fn position_launcher(win: &WebviewWindow, mgr: &WindowManagerState) {
    let prefs = crate::modules::launcher::prefs(win.app_handle());
    let mode = prefs["position"].as_str().unwrap_or("cursor");
    let foreground = if mode == "current" {
        foreground_monitor_origin()
    } else {
        None
    };
    let cursor = crate::platform::windows::clipboard::win32_io::get_cursor_physical_pos();
    let saved = mgr
        .inner
        .lock()
        .ok()
        .and_then(|g| g.placement.utility_bounds.get("launcher").copied());
    let monitors = collect_monitor_infos(win);
    let resolve = |frame| placement(&monitors, mode, cursor, foreground, saved, frame);
    let Some((bounds, scale)) = resolve((0, 0)) else {
        return;
    };
    // Moving a hidden window between DPIs can change its logical size. Apply
    // the target monitor's physical dimensions after the move.
    let position = PhysicalPosition::new(bounds.x, bounds.y);
    let _ = win.set_position(position);
    let _ = win.set_size(PhysicalSize::new(
        (f64::from(bounds.width) * scale).round() as u32,
        (f64::from(bounds.height) * scale).round() as u32,
    ));
    // Measure after moving: the invisible Windows resize margin depends on DPI.
    if let (Ok(inner), Ok(outer)) = (win.inner_position(), win.outer_position()) {
        let frame = (
            inner.x.saturating_sub(outer.x),
            inner.y.saturating_sub(outer.y),
        );
        if let Some((adjusted, _)) = resolve(frame) {
            if (outer.x, outer.y) != (adjusted.x, adjusted.y) {
                let _ = win.set_position(PhysicalPosition::new(adjusted.x, adjusted.y));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn monitors() -> [MonitorInfoDto; 2] {
        let primary = MonitorInfoDto {
            id: "main".into(),
            name: "main".into(),
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            work_x: 0,
            work_y: 0,
            work_width: 1920,
            work_height: 1030,
            scale_factor: 1.25,
            is_primary: true,
            is_current: true,
        };
        let left = MonitorInfoDto {
            id: "left".into(),
            name: "left".into(),
            x: -2560,
            y: -200,
            width: 2560,
            height: 1440,
            work_x: -2480,
            work_y: -200,
            work_width: 2480,
            work_height: 1440,
            scale_factor: 1.5,
            is_primary: false,
            is_current: false,
        };
        [primary, left]
    }
    #[test]
    fn current_means_foreground_not_hidden_launcher() {
        let monitors = monitors();
        let current = placement(
            &monitors,
            "current",
            Some((100, 100)),
            Some((-2560, -200)),
            None,
            (0, 0),
        );
        assert_eq!(
            current,
            Some((
                WindowLogicalBounds {
                    x: -1855,
                    y: 134,
                    width: 820,
                    height: 514
                },
                1.5
            ))
        );
        let cursor = placement(
            &monitors,
            "cursor",
            Some((0, 0)),
            Some((-2560, -200)),
            None,
            (9, 0),
        );
        assert_eq!(
            cursor,
            Some((
                WindowLogicalBounds {
                    x: 438,
                    y: 193,
                    width: 820,
                    height: 514
                },
                1.25
            ))
        );
    }
    #[test]
    fn saved_position_survives_a_different_cursor_and_falls_back_when_unplugged() {
        let monitors = monitors();
        let saved = WindowLogicalBounds {
            x: -2450,
            y: -130,
            width: 740,
            height: 430,
        };
        assert_eq!(
            placement(
                &monitors,
                "saved",
                Some((400, 300)),
                None,
                Some(saved),
                (12, 0)
            ),
            Some((saved, 1.5))
        );
        assert_eq!(
            placement(&monitors[..1], "saved", None, None, Some(saved), (0, 0)),
            Some((
                WindowLogicalBounds {
                    x: 497,
                    y: 246,
                    ..saved
                },
                1.25
            ))
        );
        assert_eq!(
            placement(&[], "saved", None, None, Some(saved), (0, 0)),
            None
        );
    }
    #[test]
    fn only_launcher_placement_is_reset() -> AppResult<()> {
        let temp = tempfile::tempdir().map_err(|_| AppError::internal())?;
        let dir = Some(temp.path().to_path_buf());
        let mgr = WindowManagerState::initialize(dir.clone());
        let bounds = WindowLogicalBounds {
            x: -2450,
            y: -130,
            width: 740,
            height: 430,
        };
        for (label, kind) in [
            ("launcher", WindowKind::Launcher),
            ("preview", WindowKind::Preview),
        ] {
            mgr.register_external_preview_window(label, kind, "/overview", "Test");
            mgr.record_window_bounds(label, bounds, false);
        }
        let restored = WindowManagerState::initialize(dir.clone());
        assert_eq!(
            restored
                .saved_main_placement()
                .utility_bounds
                .get("launcher"),
            Some(&bounds)
        );
        restored.reset_launcher_placement()?;
        let placement = WindowManagerState::initialize(dir).saved_main_placement();
        assert!(!placement.utility_bounds.contains_key("launcher"));
        assert_eq!(placement.utility_bounds.get("preview"), Some(&bounds));
        Ok(())
    }
    #[test]
    fn clips_to_work_area_before_centering() {
        let mut monitors = monitors();
        monitors[0].scale_factor = 2.0;
        monitors[0].work_y = 80;
        monitors[0].work_height = 1000;
        let saved = WindowLogicalBounds {
            x: i32::MIN,
            y: i32::MAX,
            width: 1300,
            height: 900,
        };
        let result = placement(
            &monitors,
            "saved",
            Some((111, 11)),
            None,
            Some(saved),
            (0, 0),
        );
        assert_eq!(
            result,
            Some((
                WindowLogicalBounds {
                    x: 0,
                    y: 80,
                    width: 960,
                    height: 500
                },
                2.0
            ))
        );
    }
}
