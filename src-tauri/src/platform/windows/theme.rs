use crate::core::theme::ResolvedTheme;

/// Reads Windows' authoritative per-user App Theme (`AppsUseLightTheme` under
/// `HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize`).
/// Unlike `WebviewWindow::theme()` or `matchMedia`, this is never poisoned by
/// programmatic `window.set_theme(...)` overrides.
#[cfg(target_os = "windows")]
pub fn detect_windows_system_theme() -> Option<ResolvedTheme> {
    const HKEY_CURRENT_USER: isize = 0x8000_0001_u32 as i32 as isize;
    const RRF_RT_REG_DWORD: u32 = 0x0000_0010;

    #[link(name = "advapi32")]
    extern "system" {
        fn RegGetValueW(
            hkey: isize,
            lp_sub_key: *const u16,
            lp_value: *const u16,
            dw_flags: u32,
            pdw_type: *mut u32,
            pv_data: *mut u32,
            pcb_data: *mut u32,
        ) -> i32;
    }

    let subkey: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0"
        .encode_utf16()
        .collect();
    let value: Vec<u16> = "AppsUseLightTheme\0".encode_utf16().collect();
    let mut data: u32 = 1;
    let mut size: u32 = std::mem::size_of::<u32>() as u32;

    // SAFETY: `subkey` and `value` are NUL-terminated UTF-16 strings; `data` and `size` are valid stack pointers.
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            value.as_ptr(),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            &mut data,
            &mut size,
        )
    };

    if status != 0 {
        return None;
    }

    Some(if data == 0 {
        ResolvedTheme::Dark
    } else {
        ResolvedTheme::Light
    })
}

#[cfg(not(target_os = "windows"))]
pub fn detect_windows_system_theme() -> Option<ResolvedTheme> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_windows_apps_use_light_theme_without_error() {
        #[cfg(target_os = "windows")]
        {
            let detected = detect_windows_system_theme();
            assert!(detected.is_some());
        }
    }
}
