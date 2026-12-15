use std::path::{Path, PathBuf};

#[cfg(not(target_os = "windows"))]
use crate::core::error::ErrorCode;
use crate::core::error::{AppError, AppResult};

#[cfg(target_os = "windows")]
mod win_impl {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::path::PathBuf;
    use std::ptr;

    #[repr(C)]
    struct OpenFileNameW {
        l_struct_size: u32,
        hwnd_owner: isize,
        h_instance: isize,
        lpstr_filter: *const u16,
        lpstr_custom_filter: *mut u16,
        n_max_custom_filter: u32,
        n_filter_index: u32,
        lpstr_file: *mut u16,
        n_max_file: u32,
        lpstr_file_title: *mut u16,
        n_max_file_title: u32,
        lpstr_initial_dir: *const u16,
        lpstr_title: *const u16,
        flags: u32,
        n_file_offset: u16,
        n_file_extension: u16,
        lpstr_def_ext: *const u16,
        l_cust_data: isize,
        lpfn_hook: isize,
        lp_template_name: *const u16,
        pv_reserved: *mut core::ffi::c_void,
        dw_reserved: u32,
        flags_ex: u32,
    }

    const OFN_OVERWRITEPROMPT: u32 = 0x0000_0002;
    const OFN_NOCHANGEDIR: u32 = 0x0000_0008;
    const OFN_PATHMUSTEXIST: u32 = 0x0000_0800;
    const OFN_FILEMUSTEXIST: u32 = 0x0000_1000;
    const OFN_EXPLORER: u32 = 0x0008_0000;

    #[link(name = "comdlg32")]
    extern "system" {
        fn GetOpenFileNameW(ofn: *mut OpenFileNameW) -> i32;
        fn GetSaveFileNameW(ofn: *mut OpenFileNameW) -> i32;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn make_filter_wide(filter_label: &str, ext: &str) -> Vec<u16> {
        let pattern = format!("{filter_label}\0*.{ext}\0");
        let mut buf: Vec<u16> = pattern.encode_utf16().collect();
        buf.push(0);
        buf
    }

    pub fn pick_file(
        save_mode: bool,
        title: &str,
        default_name: &str,
        filter_label: &str,
        ext: &str,
    ) -> Option<PathBuf> {
        let mut file_buf = vec![0u16; 4096];
        if save_mode && !default_name.is_empty() {
            let encoded: Vec<u16> = std::ffi::OsStr::new(default_name).encode_wide().collect();
            let copy_len = encoded.len().min(file_buf.len() - 1);
            file_buf[..copy_len].copy_from_slice(&encoded[..copy_len]);
        }

        let filter = make_filter_wide(filter_label, ext);
        let title_w = to_wide_null(title);
        let def_ext = to_wide_null(ext);

        let mut ofn = OpenFileNameW {
            l_struct_size: u32::try_from(std::mem::size_of::<OpenFileNameW>()).unwrap_or(152),
            hwnd_owner: 0,
            h_instance: 0,
            lpstr_filter: filter.as_ptr(),
            lpstr_custom_filter: ptr::null_mut(),
            n_max_custom_filter: 0,
            n_filter_index: 1,
            lpstr_file: file_buf.as_mut_ptr(),
            n_max_file: u32::try_from(file_buf.len()).unwrap_or(4096),
            lpstr_file_title: ptr::null_mut(),
            n_max_file_title: 0,
            lpstr_initial_dir: ptr::null(),
            lpstr_title: title_w.as_ptr(),
            flags: if save_mode {
                OFN_EXPLORER | OFN_NOCHANGEDIR | OFN_PATHMUSTEXIST | OFN_OVERWRITEPROMPT
            } else {
                OFN_EXPLORER | OFN_NOCHANGEDIR | OFN_PATHMUSTEXIST | OFN_FILEMUSTEXIST
            },
            n_file_offset: 0,
            n_file_extension: 0,
            lpstr_def_ext: def_ext.as_ptr(),
            l_cust_data: 0,
            lpfn_hook: 0,
            lp_template_name: ptr::null(),
            pv_reserved: ptr::null_mut(),
            dw_reserved: 0,
            flags_ex: 0,
        };

        // Safety: all pointers point to live stack-owned buffers for the duration of the Win32 call.
        let ok = unsafe {
            if save_mode {
                GetSaveFileNameW(&mut ofn)
            } else {
                GetOpenFileNameW(&mut ofn)
            }
        };

        if ok == 0 {
            return None;
        }

        let nul_pos = file_buf
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(file_buf.len());
        if nul_pos == 0 {
            return None;
        }

        let os = OsString::from_wide(&file_buf[..nul_pos]);
        Some(PathBuf::from(os))
    }
}

pub fn pick_save_file_dialog(
    title: &str,
    default_name: &str,
    filter_label: &str,
    ext: &str,
) -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        win_impl::pick_file(true, title, default_name, filter_label, ext)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (title, default_name, filter_label, ext);
        None
    }
}

pub fn pick_save_json_dialog(title: &str, default_name: &str) -> Option<PathBuf> {
    pick_save_file_dialog(title, default_name, "JSON (*.json)", "json")
}

pub fn pick_open_json_dialog(title: &str) -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        win_impl::pick_file(false, title, "", "JSON (*.json)", "json")
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = title;
        None
    }
}

/// Opens an application-owned directory in Windows Explorer without ever accepting arbitrary paths from UI.
pub fn open_directory_in_explorer(dir: &Path) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(dir)
            .spawn()
            .map_err(|err| AppError::internal().with_source(err))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = dir;
        Err(AppError::new(ErrorCode::PlatformUnsupported))
    }
}
