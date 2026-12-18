use serde::{Deserialize, Serialize};
use tauri::{window::Effect, window::EffectsBuilder, WebviewWindow};

use crate::core::logging::{log_event, LogLevel};
use crate::core::theme::ResolvedTheme;
use crate::storage::settings::ThemeMode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum NativeWindowBackdrop {
    #[default]
    None,
    Mica,
    MicaAlt,
    Acrylic,
    Blur,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeMaterialSupportDto {
    pub os_label: String,
    pub windows_build: u32,
    pub mica_supported: bool,
    pub mica_alt_supported: bool,
    pub acrylic_supported: bool,
    pub blur_supported: bool,
    pub active_backdrop: NativeWindowBackdrop,
}

#[cfg(target_os = "windows")]
pub fn detect_windows_build_number() -> u32 {
    #[repr(C)]
    struct OsVersionInfoExW {
        dw_os_version_info_size: u32,
        dw_major_version: u32,
        dw_minor_version: u32,
        dw_build_number: u32,
        dw_platform_id: u32,
        sz_csd_version: [u16; 128],
        w_service_pack_major: u16,
        w_service_pack_minor: u16,
        w_suite_mask: u16,
        w_product_type: u8,
        w_reserved: u8,
    }

    #[link(name = "ntdll")]
    extern "system" {
        fn RtlGetVersion(lp_version_information: *mut OsVersionInfoExW) -> i32;
    }

    let mut info = OsVersionInfoExW {
        dw_os_version_info_size: std::mem::size_of::<OsVersionInfoExW>() as u32,
        dw_major_version: 0,
        dw_minor_version: 0,
        dw_build_number: 0,
        dw_platform_id: 0,
        sz_csd_version: [0u16; 128],
        w_service_pack_major: 0,
        w_service_pack_minor: 0,
        w_suite_mask: 0,
        w_product_type: 0,
        w_reserved: 0,
    };

    // SAFETY: `info` is zero-initialized with valid `dw_os_version_info_size` matching `OSVERSIONINFOEXW`.
    let status = unsafe { RtlGetVersion(&mut info) };
    if status == 0 {
        info.dw_build_number
    } else {
        0
    }
}

#[cfg(not(target_os = "windows"))]
pub fn detect_windows_build_number() -> u32 {
    0
}

#[cfg(target_os = "windows")]
fn desktop_transparency_enabled() -> bool {
    use windows_sys::core::w;
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};

    let mut enabled: u32 = 1;
    let mut size = std::mem::size_of::<u32>() as u32;
    // SAFETY: w! supplies NUL-terminated names and RegGetValueW can write at most four bytes.
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
            w!("EnableTransparency"),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            (&mut enabled as *mut u32).cast(),
            &mut size,
        )
    };
    status != 0 || enabled != 0
}

#[cfg(not(target_os = "windows"))]
fn desktop_transparency_enabled() -> bool {
    false
}

pub fn query_native_material_support(
    active_backdrop: NativeWindowBackdrop,
) -> NativeMaterialSupportDto {
    let build = detect_windows_build_number();
    let supports_desktop_blur = build >= 17763 && desktop_transparency_enabled();
    #[cfg(target_os = "windows")]
    let os_label = if build >= 22000 {
        format!("Windows 11 (Build {build})")
    } else if build > 0 {
        format!("Windows 10 (Build {build})")
    } else {
        "Windows".to_string()
    };
    #[cfg(not(target_os = "windows"))]
    let os_label = std::env::consts::OS.to_string();

    NativeMaterialSupportDto {
        os_label,
        windows_build: build,
        mica_supported: build >= 22000,
        mica_alt_supported: build >= 22621,
        acrylic_supported: supports_desktop_blur,
        blur_supported: supports_desktop_blur,
        active_backdrop,
    }
}

/// Applies the requested Windows DWM backdrop effect when supported, or safely clears effects to opaque.
pub fn apply_native_window_backdrop(
    window: &WebviewWindow,
    backdrop: NativeWindowBackdrop,
    theme_mode: ThemeMode,
    system_theme: ResolvedTheme,
) -> NativeWindowBackdrop {
    let support = query_native_material_support(backdrop);
    let resolved_theme = match theme_mode {
        ThemeMode::Light => ResolvedTheme::Light,
        ThemeMode::Dark => ResolvedTheme::Dark,
        ThemeMode::System => system_theme,
    };
    let is_dark = resolved_theme == ResolvedTheme::Dark;

    let effective = match backdrop {
        NativeWindowBackdrop::None => NativeWindowBackdrop::None,
        NativeWindowBackdrop::Mica if support.mica_supported => NativeWindowBackdrop::Mica,
        NativeWindowBackdrop::MicaAlt if support.mica_alt_supported => {
            NativeWindowBackdrop::MicaAlt
        }
        NativeWindowBackdrop::MicaAlt if support.mica_supported => NativeWindowBackdrop::Mica,
        NativeWindowBackdrop::Acrylic if support.acrylic_supported => NativeWindowBackdrop::Acrylic,
        NativeWindowBackdrop::Blur if support.blur_supported => NativeWindowBackdrop::Blur,
        _ => NativeWindowBackdrop::None,
    };

    // The floating monitor is a custom 24px rounded-pill transparent overlay. Windows DWM
    // SetWindowCompositionAttribute / SystemBackdrop blurs always fill the full rectangular HWND
    // (or fixed 8px Win11 corners) and spill outside pill corners, so keep native backdrop off
    // and let WebView2 per-pixel alpha render crisp anti-aliased pill edges.
    if window.label() == "floating-monitor" {
        let _ = window.set_effects(None);
        return NativeWindowBackdrop::None;
    }

    let result = match effective {
        NativeWindowBackdrop::None => window.set_effects(None),
        NativeWindowBackdrop::Mica => window.set_effects(
            EffectsBuilder::new()
                .effect(if is_dark {
                    Effect::MicaDark
                } else {
                    Effect::MicaLight
                })
                .build(),
        ),
        NativeWindowBackdrop::MicaAlt => window.set_effects(
            EffectsBuilder::new()
                .effect(if is_dark {
                    Effect::TabbedDark
                } else {
                    Effect::TabbedLight
                })
                .build(),
        ),
        NativeWindowBackdrop::Acrylic => {
            window.set_effects(EffectsBuilder::new().effect(Effect::Acrylic).build())
        }
        NativeWindowBackdrop::Blur => {
            let _ = window.set_effects(None);
            window.set_effects(EffectsBuilder::new().effect(Effect::Blur).build())
        }
    };

    if let Err(err) = result {
        log_event(
            LogLevel::Warn,
            "platform::windows::material",
            &format!(
                "Failed to apply native window backdrop {:?} on '{}', falling back to opaque: {err}",
                effective,
                window.label()
            ),
        );
        let _ = window.set_effects(None);
        return NativeWindowBackdrop::None;
    }

    effective
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_consistent_native_backdrop_capabilities() {
        let support = query_native_material_support(NativeWindowBackdrop::None);
        assert!(!support.os_label.is_empty());
        if support.mica_alt_supported {
            assert!(support.mica_supported);
        }
        assert_eq!(support.acrylic_supported, support.blur_supported);
    }
}
