use serde::{Deserialize, Serialize};
use tauri::{Monitor, WebviewWindow};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfoDto {
    pub id: String,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub work_x: i32,
    pub work_y: i32,
    pub work_width: u32,
    pub work_height: u32,
    pub scale_factor: f64,
    pub is_primary: bool,
    pub is_current: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowLogicalBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// The launcher may be hidden on a different screen. Use the display of the
/// window the user was working in, without inspecting its title or contents.
pub fn foreground_monitor_origin() -> Option<(i32, i32)> {
    use windows_sys::Win32::{
        Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL},
        UI::WindowsAndMessaging::GetForegroundWindow,
    };
    // SAFETY: only borrowed Win32 handles are queried. The active window may
    // disappear between calls, in which case the OS reports no monitor.
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }
        let display = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONULL);
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if display.is_null() || GetMonitorInfoW(display, &mut info) == 0 {
            return None;
        }
        Some((info.rcMonitor.left, info.rcMonitor.top))
    }
}

pub fn collect_monitor_infos(window: &WebviewWindow) -> Vec<MonitorInfoDto> {
    let primary_pos = window
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| *m.position());
    let current_pos = window
        .current_monitor()
        .ok()
        .flatten()
        .map(|m| *m.position());

    let monitors = window.available_monitors().unwrap_or_default();
    monitors
        .into_iter()
        .enumerate()
        .map(|(index, monitor)| monitor_to_dto(&monitor, index, primary_pos, current_pos))
        .collect()
}

fn monitor_to_dto(
    monitor: &Monitor,
    index: usize,
    primary_pos: Option<tauri::PhysicalPosition<i32>>,
    current_pos: Option<tauri::PhysicalPosition<i32>>,
) -> MonitorInfoDto {
    let pos = *monitor.position();
    let size = *monitor.size();
    let work = *monitor.work_area();
    let raw_name = monitor
        .name()
        .map(String::as_str)
        .unwrap_or("Display")
        .trim();
    let display_name = if raw_name.is_empty() {
        format!("Display {}", index + 1)
    } else {
        raw_name.to_string()
    };

    MonitorInfoDto {
        id: format!("monitor-{}-{}-{}", index, pos.x, pos.y),
        name: display_name,
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        work_x: work.position.x,
        work_y: work.position.y,
        work_width: work.size.width,
        work_height: work.size.height,
        scale_factor: monitor.scale_factor(),
        is_primary: primary_pos.is_some_and(|p| p == pos),
        is_current: current_pos.is_some_and(|c| c == pos),
    }
}

/// Clamps saved/requested window bounds (`x, y` in physical screen coordinates, `width, height` in logical px)
/// against live monitor work areas so windows never restore off-screen, behind taskbars, or undersized.
pub fn clamp_bounds_to_monitors(
    requested: WindowLogicalBounds,
    monitors: &[MonitorInfoDto],
    min_logical_width: u32,
    min_logical_height: u32,
) -> WindowLogicalBounds {
    // Compact overlays supply their own minimum dimensions in logical pixels.
    let safe_min_w = min_logical_width.max(1);
    let safe_min_h = min_logical_height.max(1);

    let Some(target_monitor) = intersecting_monitor(requested, monitors)
        .or_else(|| monitors.iter().find(|m| m.is_primary))
        .or_else(|| monitors.first())
    else {
        return WindowLogicalBounds {
            x: requested.x.max(0),
            y: requested.y.max(0),
            width: requested.width.max(safe_min_w),
            height: requested.height.max(safe_min_h),
        };
    };

    let scale = if target_monitor.scale_factor.is_finite() && target_monitor.scale_factor > 0.25 {
        target_monitor.scale_factor
    } else {
        1.0
    };

    let max_logical_w =
        ((f64::from(target_monitor.work_width) / scale).floor() as u32).max(safe_min_w);
    let max_logical_h =
        ((f64::from(target_monitor.work_height) / scale).floor() as u32).max(safe_min_h);

    let clamped_w = requested.width.clamp(safe_min_w, max_logical_w);
    let clamped_h = requested.height.clamp(safe_min_h, max_logical_h);

    let physical_w = (f64::from(clamped_w) * scale).round() as i32;
    let physical_h = (f64::from(clamped_h) * scale).round() as i32;

    let min_x = target_monitor.work_x;
    let min_y = target_monitor.work_y;
    let max_x = target_monitor.work_x.saturating_add(
        (target_monitor.work_width as i32)
            .saturating_sub(physical_w)
            .max(0),
    );
    let max_y = target_monitor.work_y.saturating_add(
        (target_monitor.work_height as i32)
            .saturating_sub(physical_h)
            .max(0),
    );

    WindowLogicalBounds {
        x: requested.x.clamp(min_x, max_x),
        y: requested.y.clamp(min_y, max_y),
        width: clamped_w,
        height: clamped_h,
    }
}

pub(crate) fn intersecting_monitor(
    requested: WindowLogicalBounds,
    monitors: &[MonitorInfoDto],
) -> Option<&MonitorInfoDto> {
    if monitors.is_empty() {
        return None;
    }

    // Pick monitor with largest intersection area against requested approximate rect
    let mut best: Option<(&MonitorInfoDto, i64)> = None;
    for monitor in monitors {
        let scale = if monitor.scale_factor.is_finite() && monitor.scale_factor > 0.25 {
            monitor.scale_factor
        } else {
            1.0
        };
        let req_w = (f64::from(requested.width) * scale).round() as i32;
        let req_h = (f64::from(requested.height) * scale).round() as i32;

        let ix1 = requested.x.max(monitor.work_x);
        let iy1 = requested.y.max(monitor.work_y);
        let ix2 = requested
            .x
            .saturating_add(req_w)
            .min(monitor.work_x.saturating_add(monitor.work_width as i32));
        let iy2 = requested
            .y
            .saturating_add(req_h)
            .min(monitor.work_y.saturating_add(monitor.work_height as i32));

        let iw = i64::from(ix2.saturating_sub(ix1).max(0));
        let ih = i64::from(iy2.saturating_sub(iy1).max(0));
        let area = iw * ih;

        if area > 0 {
            if let Some((_, best_area)) = best {
                if area > best_area {
                    best = Some((monitor, area));
                }
            } else {
                best = Some((monitor, area));
            }
        }
    }

    best.map(|(m, _)| m)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_monitors() -> Vec<MonitorInfoDto> {
        vec![
            MonitorInfoDto {
                id: "primary".to_string(),
                name: "Primary".to_string(),
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
                work_x: 0,
                work_y: 0,
                work_width: 1920,
                work_height: 1032,
                scale_factor: 1.0,
                is_primary: true,
                is_current: true,
            },
            MonitorInfoDto {
                id: "left-hidpi".to_string(),
                name: "Left 4K".to_string(),
                x: -3840,
                y: 0,
                width: 3840,
                height: 2160,
                work_x: -3840,
                work_y: 0,
                work_width: 3840,
                work_height: 2088,
                scale_factor: 1.5,
                is_primary: false,
                is_current: false,
            },
        ]
    }

    #[test]
    fn keeps_compact_overlay_dimensions_near_hidpi_work_area_edge() {
        let bounds = clamp_bounds_to_monitors(
            WindowLogicalBounds {
                x: -1600,
                y: 2040,
                width: 240,
                height: 48,
            },
            &sample_monitors(),
            220,
            44,
        );
        assert_eq!((bounds.width, bounds.height), (240, 48));
        assert_eq!((bounds.x, bounds.y), (-1600, 2088 - 72));
    }

    #[test]
    fn preserves_negative_monitor_coordinates_when_visible() {
        let monitors = sample_monitors();
        let clamped = clamp_bounds_to_monitors(
            WindowLogicalBounds {
                x: -3200,
                y: 120,
                width: 1280,
                height: 800,
            },
            &monitors,
            800,
            600,
        );
        assert_eq!(clamped.x, -3200);
        assert_eq!(clamped.y, 120);
        assert_eq!(clamped.width, 1280);
        assert_eq!(clamped.height, 800);
    }

    #[test]
    fn falls_back_to_primary_when_saved_monitor_is_disconnected() {
        let monitors = vec![sample_monitors()[0].clone()];
        let clamped = clamp_bounds_to_monitors(
            WindowLogicalBounds {
                x: 5200,
                y: 2200,
                width: 3000,
                height: 2000,
            },
            &monitors,
            800,
            600,
        );
        assert_eq!(clamped.width, 1920);
        assert_eq!(clamped.height, 1032);
        assert_eq!(clamped.x, 0);
        assert_eq!(clamped.y, 0);
    }

    #[test]
    fn enforces_minimum_logical_dimensions() {
        let monitors = sample_monitors();
        let clamped = clamp_bounds_to_monitors(
            WindowLogicalBounds {
                x: 100,
                y: 100,
                width: 200,
                height: 150,
            },
            &monitors,
            800,
            600,
        );
        assert_eq!(clamped.width, 800);
        assert_eq!(clamped.height, 600);
    }
}
