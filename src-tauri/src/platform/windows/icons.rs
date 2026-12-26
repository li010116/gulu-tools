use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

const MAX_ICON_CACHE_ENTRIES: usize = 256;

#[derive(Debug, Default)]
pub struct ProcessIconCache {
    entries: HashMap<String, Option<String>>,
    order: VecDeque<String>,
}

impl ProcessIconCache {
    pub fn get_or_extract(&mut self, exe_path: &str) -> Option<String> {
        let key = exe_path.trim().to_ascii_lowercase();
        if key.is_empty() {
            return None;
        }
        if let Some(cached) = self.entries.get(&key) {
            return cached.clone();
        }
        let extracted = extract_icon_data_url_uncached(exe_path);
        if self.order.len() >= MAX_ICON_CACHE_ENTRIES {
            if let Some(oldest) = self.order.pop_front() {
                self.entries.remove(&oldest);
            }
        }
        self.order.push_back(key.clone());
        self.entries.insert(key, extracted.clone());
        extracted
    }
}

#[derive(Debug, Default)]
pub struct ProcessIconCacheState(Mutex<ProcessIconCache>);

impl ProcessIconCacheState {
    pub fn resolve_icon(&self, exe_path: &str) -> Option<String> {
        let mut guard = self.0.lock().ok()?;
        guard.get_or_extract(exe_path)
    }

    pub fn clear(&self) {
        if let Ok(mut guard) = self.0.lock() {
            guard.entries.clear();
            guard.order.clear();
        }
    }
}

#[cfg(target_os = "windows")]
fn extract_icon_data_url_uncached(exe_path: &str) -> Option<String> {
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine as _;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use std::ptr;
    use windows_sys::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HDC, HGDIOBJ,
    };
    use windows_sys::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
    use windows_sys::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO};

    let packaged = exe_path.starts_with("shell:AppsFolder\\");
    if !packaged && !Path::new(exe_path).exists() {
        return None;
    }

    struct IconGuard(HICON);
    impl Drop for IconGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                // SAFETY: `self.0` came from SHGetFileInfoW(SHGFI_ICON).
                unsafe {
                    DestroyIcon(self.0);
                }
            }
        }
    }

    struct GdiObjGuard(HGDIOBJ);
    impl Drop for GdiObjGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                // SAFETY: `self.0` is an owned HBITMAP returned by GetIconInfo.
                unsafe {
                    DeleteObject(self.0);
                }
            }
        }
    }

    struct DcGuard(HDC);
    impl Drop for DcGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                // SAFETY: `self.0` came from CreateCompatibleDC.
                unsafe {
                    DeleteDC(self.0);
                }
            }
        }
    }

    let wide: Vec<u16> = std::ffi::OsStr::new(exe_path)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    // SAFETY: Zeroed SHFILEINFOW filled by SHGetFileInfoW.
    let mut shfi: SHFILEINFOW = unsafe { std::mem::zeroed() };
    // SAFETY: NUL-terminated path and valid SHFILEINFOW size.
    let res = unsafe {
        use windows_sys::Win32::{
            System::Com::{
                CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED,
            },
            UI::Shell::{SHParseDisplayName, SHGFI_PIDL},
        };
        let mut item = ptr::null_mut();
        let initialized =
            packaged && CoInitializeEx(ptr::null(), COINIT_APARTMENTTHREADED as u32) >= 0;
        if packaged {
            SHParseDisplayName(
                wide.as_ptr(),
                ptr::null_mut(),
                &mut item,
                0,
                ptr::null_mut(),
            );
        }
        let result = SHGetFileInfoW(
            if item.is_null() {
                wide.as_ptr()
            } else {
                item.cast()
            },
            0,
            &mut shfi,
            std::mem::size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON | if item.is_null() { 0 } else { SHGFI_PIDL },
        );
        if !item.is_null() {
            CoTaskMemFree(item.cast())
        }
        if initialized {
            CoUninitialize()
        }
        result
    };
    if res == 0 || shfi.hIcon.is_null() {
        return None;
    }
    let icon = IconGuard(shfi.hIcon);

    // SAFETY: Zeroed ICONINFO filled by GetIconInfo.
    let mut icon_info: ICONINFO = unsafe { std::mem::zeroed() };
    // SAFETY: Valid HICON and stack ICONINFO.
    if unsafe { GetIconInfo(icon.0, &mut icon_info) } == 0 {
        return None;
    }
    let color_bmp = GdiObjGuard(icon_info.hbmColor.cast());
    let _mask_bmp = GdiObjGuard(icon_info.hbmMask.cast());

    if color_bmp.0.is_null() {
        return None;
    }

    // SAFETY: Zeroed BITMAP filled by GetObjectW.
    let mut bmp: BITMAP = unsafe { std::mem::zeroed() };
    // SAFETY: Valid HBITMAP and size.
    if unsafe {
        GetObjectW(
            color_bmp.0,
            std::mem::size_of::<BITMAP>() as i32,
            (&mut bmp as *mut BITMAP).cast(),
        )
    } == 0
    {
        return None;
    }

    let width = bmp.bmWidth.clamp(1, 128) as u32;
    let height = bmp.bmHeight.clamp(1, 128) as u32;

    // SAFETY: Screen-compatible memory DC owned by DcGuard.
    let hdc = DcGuard(unsafe { CreateCompatibleDC(ptr::null_mut()) });
    if hdc.0.is_null() {
        return None;
    }

    let mut bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width as i32,
            biHeight: -(height as i32), // Top-down DIB
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            biSizeImage: 0,
            biXPelsPerMeter: 0,
            biYPelsPerMeter: 0,
            biClrUsed: 0,
            biClrImportant: 0,
        },
        bmiColors: [unsafe { std::mem::zeroed() }],
    };

    let mut bgra = vec![0u8; (width * height * 4) as usize];
    // SAFETY: Valid HDC, HBITMAP, top-down 32bpp BITMAPINFO, and exact pixel buffer size.
    let scanlines = unsafe {
        GetDIBits(
            hdc.0,
            color_bmp.0,
            0,
            height,
            bgra.as_mut_ptr().cast(),
            &mut bmi,
            DIB_RGB_COLORS,
        )
    };
    if scanlines == 0 {
        return None;
    }

    let mut has_non_zero_alpha = false;
    for chunk in bgra.chunks_exact_mut(4) {
        chunk.swap(0, 2); // BGRA -> RGBA
        if chunk[3] != 0 {
            has_non_zero_alpha = true;
        }
    }
    if !has_non_zero_alpha {
        for chunk in bgra.chunks_exact_mut(4) {
            if chunk[0] != 0 || chunk[1] != 0 || chunk[2] != 0 {
                chunk[3] = 255;
            }
        }
    }

    let mut png_bytes: Vec<u8> = Vec::with_capacity(2048);
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(&bgra).ok()?;
    }

    Some(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(png_bytes)
    ))
}

#[cfg(not(target_os = "windows"))]
fn extract_icon_data_url_uncached(_exe_path: &str) -> Option<String> {
    None
}
