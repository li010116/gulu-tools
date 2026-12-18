use tauri::{LogicalSize, PhysicalPosition, WebviewWindow};

use crate::platform::windows::display::{collect_monitor_infos, WindowLogicalBounds};

#[cfg(windows)]
mod floating_frame;

#[cfg(windows)]
pub use floating_frame::install_floating_frame;

#[cfg(not(windows))]
pub fn install_floating_frame(
    _window: &WebviewWindow,
    _on_interaction: impl Fn(bool) + Send + 'static,
) {
}

pub fn apply_clamped_window_bounds(window: &WebviewWindow, bounds: WindowLogicalBounds) {
    let _ = window.set_size(LogicalSize::new(
        f64::from(bounds.width),
        f64::from(bounds.height),
    ));
    let _ = window.set_position(PhysicalPosition::new(bounds.x, bounds.y));
}

pub fn read_window_logical_bounds(window: &WebviewWindow) -> Option<WindowLogicalBounds> {
    let pos = window.outer_position().ok()?;
    let inner_size = window.inner_size().ok()?;
    let scale = window
        .scale_factor()
        .ok()
        .filter(|s| s.is_finite() && *s > 0.25)
        .unwrap_or(1.0);

    // Ignore Windows iconic minimized coordinates (-32000, -32000)
    if pos.x <= -30000 || pos.y <= -30000 || inner_size.width == 0 || inner_size.height == 0 {
        return None;
    }

    let logical_w = (f64::from(inner_size.width) / scale).round() as u32;
    let logical_h = (f64::from(inner_size.height) / scale).round() as u32;

    Some(WindowLogicalBounds {
        x: pos.x,
        y: pos.y,
        width: logical_w,
        height: logical_h,
    })
}

pub fn current_monitor_id(window: &WebviewWindow) -> Option<String> {
    collect_monitor_infos(window)
        .into_iter()
        .find(|m| m.is_current)
        .map(|m| m.id)
}
