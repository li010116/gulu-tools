#[cfg(target_os = "windows")]
mod imp {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::{self, null_mut};
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, HGLOBAL, HWND, POINT};
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData,
        GetClipboardFormatNameW, GetClipboardOwner, GetClipboardSequenceNumber,
        IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
    };

    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalFree(hmem: HGLOBAL) -> HGLOBAL;
    }
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcessId, OpenProcess, QueryFullProcessImageNameW,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_CONTROL, VK_V,
    };
    use windows_sys::Win32::UI::Shell::{DragQueryFileW, HDROP};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetForegroundWindow, GetWindowThreadProcessId, IsWindow, SetForegroundWindow,
    };

    use crate::core::error::{AppError, AppResult, ErrorCode};
    use crate::platform::windows::clipboard::formats::{
        build_cf_html, dib_to_png, extract_plain_text_from_rtf, normalize_png_clipboard_bytes,
        parse_cf_html, png_to_dib, CF_DIBV5_ID, CF_DIB_ID, CF_HDROP_ID, CF_UNICODETEXT_ID,
        HTML_CLIPBOARD_FORMAT, INTERNAL_MARKER_FORMAT, PNG_CLIPBOARD_FORMAT, RTF_CLIPBOARD_FORMAT,
        WIN_CAN_INCLUDE_HISTORY_FORMAT, WIN_CAN_UPLOAD_CLOUD_FORMAT, WIN_EXCLUDE_MONITOR_FORMAT,
    };
    use crate::platform::windows::clipboard::types::{
        ClipboardPrivacyFlags, ClipboardWritePayload, ForegroundTargetInfo, PasteDeliveryOutcome,
        PasteOutcomeKind, RawClipboardFormatMeta, RawClipboardSnapshot, SourceAppInfo,
    };

    const RETRY_BACKOFF_MS: [u64; 8] = [5, 10, 15, 25, 40, 60, 80, 100];
    const MAX_FORMAT_BYTES: usize = 32 * 1024 * 1024;

    fn now_ms() -> i64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0)
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn register_format(name: &str) -> Option<u32> {
        let wide = to_wide_null(name);
        // SAFETY: Valid NUL-terminated UTF-16 string.
        let id = unsafe { RegisterClipboardFormatW(wide.as_ptr()) };
        if id == 0 {
            None
        } else {
            Some(id)
        }
    }

    struct ClipboardLock;

    impl ClipboardLock {
        fn open_with_retry() -> AppResult<Self> {
            for (idx, delay_ms) in RETRY_BACKOFF_MS.iter().enumerate() {
                // SAFETY: Passing null owner HWND allows opening the system clipboard for reading or writing after EmptyClipboard.
                let ok = unsafe { OpenClipboard(null_mut()) };
                if ok != 0 {
                    return Ok(Self);
                }
                if idx + 1 < RETRY_BACKOFF_MS.len() {
                    std::thread::sleep(Duration::from_millis(*delay_ms));
                }
            }
            // SAFETY: Reads thread-local Win32 error code.
            let err = unsafe { GetLastError() };
            crate::core::logging::log_event(
                crate::core::logging::LogLevel::Warn,
                "platform::windows::clipboard",
                &format!("OpenClipboard failed after retries (win32={err})"),
            );
            Err(AppError::new(ErrorCode::InternalError)
                .with_message_key("clipboard:errors.clipboardBusy")
                .with_retryable(true))
        }
    }

    impl Drop for ClipboardLock {
        fn drop(&mut self) {
            // SAFETY: Balanced with successful OpenClipboard in `open_with_retry`.
            unsafe {
                CloseClipboard();
            }
        }
    }

    fn read_global_bytes(format_id: u32) -> Option<Vec<u8>> {
        // SAFETY: Clipboard is currently open under ClipboardLock.
        let handle = unsafe { GetClipboardData(format_id) };
        if handle.is_null() {
            return None;
        }
        let hmem = handle as HGLOBAL;
        // SAFETY: GlobalSize / GlobalLock on clipboard-owned HGLOBAL while clipboard remains locked.
        let size = unsafe { GlobalSize(hmem) };
        if size == 0 || size > MAX_FORMAT_BYTES {
            return None;
        }
        // SAFETY: Locking valid non-empty HGLOBAL.
        let ptr = unsafe { GlobalLock(hmem) };
        if ptr.is_null() {
            return None;
        }
        // SAFETY: `ptr` points to at least `size` readable bytes until GlobalUnlock.
        let slice = unsafe { std::slice::from_raw_parts(ptr as *const u8, size) };
        let copied = slice.to_vec();
        // SAFETY: Unlocking matched GlobalLock.
        unsafe {
            GlobalUnlock(hmem);
        }
        Some(copied)
    }

    fn read_utf16_clipboard_text(format_id: u32) -> Option<String> {
        let bytes = read_global_bytes(format_id)?;
        if bytes.len() < 2 {
            return Some(String::new());
        }
        let mut units = Vec::with_capacity(bytes.len() / 2);
        for pair in bytes.chunks_exact(2) {
            let unit = u16::from_le_bytes([pair[0], pair[1]]);
            if unit == 0 {
                break;
            }
            units.push(unit);
        }
        Some(String::from_utf16_lossy(&units))
    }

    fn read_utf8_clipboard_text(format_id: u32) -> Option<String> {
        let bytes = read_global_bytes(format_id)?;
        let end = bytes.iter().position(|b| *b == 0).unwrap_or(bytes.len());
        Some(String::from_utf8_lossy(&bytes[..end]).to_string())
    }

    fn read_hdrop_paths() -> Vec<String> {
        // SAFETY: Clipboard is currently locked.
        let handle = unsafe { GetClipboardData(CF_HDROP_ID) };
        if handle.is_null() {
            return Vec::new();
        }
        let hdrop = handle as HDROP;
        // SAFETY: Passing u32::MAX returns file count without writing buffer.
        let count = unsafe { DragQueryFileW(hdrop, u32::MAX, null_mut(), 0) };
        let capped = count.min(2048);
        let mut paths = Vec::with_capacity(capped as usize);
        for idx in 0..capped {
            // SAFETY: Passing null buffer returns required char count (without NUL).
            let len = unsafe { DragQueryFileW(hdrop, idx, null_mut(), 0) };
            if len == 0 || len > 32767 {
                continue;
            }
            let mut buf = vec![0u16; (len as usize) + 1];
            // SAFETY: Buffer has `len + 1` writable u16 slots.
            let written = unsafe { DragQueryFileW(hdrop, idx, buf.as_mut_ptr(), len + 1) };
            if written > 0 {
                paths.push(String::from_utf16_lossy(&buf[..written as usize]));
            }
        }
        paths
    }

    fn read_dword_flag(format_id: u32) -> Option<bool> {
        let bytes = read_global_bytes(format_id)?;
        if bytes.len() >= 4 {
            let val = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
            Some(val != 0)
        } else if !bytes.is_empty() {
            Some(bytes[0] != 0)
        } else {
            None
        }
    }

    fn format_display_name(format_id: u32) -> String {
        match format_id {
            1 => "CF_TEXT".to_string(),
            2 => "CF_BITMAP".to_string(),
            7 => "CF_OEMTEXT".to_string(),
            8 => "CF_DIB".to_string(),
            13 => "CF_UNICODETEXT".to_string(),
            15 => "CF_HDROP".to_string(),
            16 => "CF_LOCALE".to_string(),
            17 => "CF_DIBV5".to_string(),
            other => {
                let mut buf = [0u16; 256];
                // SAFETY: Valid writable UTF-16 buffer of length 256.
                let len = unsafe { GetClipboardFormatNameW(other, buf.as_mut_ptr(), 256) };
                if len > 0 {
                    String::from_utf16_lossy(&buf[..len as usize])
                } else {
                    format!("CF_{other}")
                }
            }
        }
    }

    fn resolve_process_from_hwnd(hwnd: HWND) -> SourceAppInfo {
        if hwnd.is_null() {
            return SourceAppInfo::default();
        }
        let mut pid: u32 = 0;
        // SAFETY: Valid HWND checked non-null and writable pid pointer.
        unsafe {
            GetWindowThreadProcessId(hwnd, &mut pid);
        }
        if pid == 0 {
            return SourceAppInfo::default();
        }
        // SAFETY: Querying limited process metadata only (no memory/debug access).
        let proc_handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        let exe_path = if proc_handle.is_null() {
            None
        } else {
            let mut buf = vec![0u16; 1024];
            let mut size = buf.len() as u32;
            // SAFETY: Valid process handle and buffer.
            let ok =
                unsafe { QueryFullProcessImageNameW(proc_handle, 0, buf.as_mut_ptr(), &mut size) };
            // SAFETY: Closing process handle.
            unsafe {
                CloseHandle(proc_handle);
            }
            if ok != 0 && size > 0 {
                Some(String::from_utf16_lossy(&buf[..size as usize]))
            } else {
                None
            }
        };

        let process_name = exe_path
            .as_deref()
            .and_then(|p| std::path::Path::new(p).file_name())
            .and_then(|n| n.to_str())
            .map(ToString::to_string);

        SourceAppInfo {
            pid: Some(pid),
            process_name,
            exe_path,
        }
    }

    fn set_global_bytes(format_id: u32, data: &[u8]) -> AppResult<()> {
        // SAFETY: Allocating movable global memory block required by Win32 SetClipboardData.
        let hmem = unsafe { GlobalAlloc(GMEM_MOVEABLE, data.len()) };
        if hmem.is_null() {
            return Err(AppError::new(ErrorCode::InternalError)
                .with_message_key("clipboard:errors.writeClipboardFailed"));
        }
        // SAFETY: Locking newly allocated HGLOBAL.
        let ptr = unsafe { GlobalLock(hmem) };
        if ptr.is_null() {
            // SAFETY: Free unowned HGLOBAL on failure.
            unsafe {
                GlobalFree(hmem);
            }
            return Err(AppError::new(ErrorCode::InternalError)
                .with_message_key("clipboard:errors.writeClipboardFailed"));
        }
        // SAFETY: `ptr` has `data.len()` writable bytes.
        unsafe {
            ptr::copy_nonoverlapping(data.as_ptr(), ptr as *mut u8, data.len());
            GlobalUnlock(hmem);
        }
        // SAFETY: Clipboard is open and emptied; on success Windows assumes ownership of `hmem`.
        let res = unsafe { SetClipboardData(format_id, hmem as _) };
        if res.is_null() {
            // SAFETY: Ownership was NOT transferred on failure.
            unsafe {
                GlobalFree(hmem);
            }
            return Err(AppError::new(ErrorCode::InternalError)
                .with_message_key("clipboard:errors.writeClipboardFailed"));
        }
        Ok(())
    }

    pub fn current_clipboard_sequence() -> u32 {
        // SAFETY: Lock-free sequence counter query in Windows user32.
        unsafe { GetClipboardSequenceNumber() }
    }

    pub fn read_clipboard_snapshot() -> AppResult<RawClipboardSnapshot> {
        let _lock = ClipboardLock::open_with_retry()?;
        let sequence_number = current_clipboard_sequence();

        let internal_fmt = register_format(INTERNAL_MARKER_FORMAT);
        let html_fmt = register_format(HTML_CLIPBOARD_FORMAT);
        let rtf_fmt = register_format(RTF_CLIPBOARD_FORMAT);
        let png_fmt = register_format(PNG_CLIPBOARD_FORMAT);
        let exclude_fmt = register_format(WIN_EXCLUDE_MONITOR_FORMAT);
        let can_history_fmt = register_format(WIN_CAN_INCLUDE_HISTORY_FORMAT);
        let can_cloud_fmt = register_format(WIN_CAN_UPLOAD_CLOUD_FORMAT);

        let mut formats = Vec::new();
        let mut cur = 0u32;
        for _ in 0..128 {
            // SAFETY: Enumerating registered formats under open clipboard lock.
            cur = unsafe { EnumClipboardFormats(cur) };
            if cur == 0 {
                break;
            }
            formats.push(RawClipboardFormatMeta {
                format_id: cur,
                format_name: format_display_name(cur),
                byte_len: 0,
            });
        }

        // SAFETY: Querying clipboard owner / foreground HWND cleanly without reading window titles.
        let owner_hwnd = unsafe { GetClipboardOwner() };
        let fg_hwnd = unsafe { GetForegroundWindow() };
        let source_app = if !owner_hwnd.is_null() {
            resolve_process_from_hwnd(owner_hwnd)
        } else {
            resolve_process_from_hwnd(fg_hwnd)
        };

        let internal_marker = internal_fmt.and_then(read_utf8_clipboard_text);
        let exclude_from_monitor = exclude_fmt
            .map(|id| unsafe { IsClipboardFormatAvailable(id) != 0 })
            .unwrap_or(false);
        let can_include_in_history = can_history_fmt.and_then(read_dword_flag);
        let can_upload_to_cloud = can_cloud_fmt.and_then(read_dword_flag);

        // SAFETY: Checking format availability under open clipboard lock.
        let has_unicode = unsafe { IsClipboardFormatAvailable(CF_UNICODETEXT_ID) != 0 };
        let plain_text = if has_unicode {
            read_utf16_clipboard_text(CF_UNICODETEXT_ID)
        } else {
            None
        };

        let parsed_html = html_fmt.and_then(|id| {
            // SAFETY: Checking HTML Format availability under open clipboard lock.
            if unsafe { IsClipboardFormatAvailable(id) != 0 } {
                read_global_bytes(id).and_then(|b| parse_cf_html(&b))
            } else {
                None
            }
        });

        let rtf_raw = rtf_fmt.and_then(|id| {
            // SAFETY: Checking RTF availability under open clipboard lock.
            if unsafe { IsClipboardFormatAvailable(id) != 0 } {
                read_utf8_clipboard_text(id)
            } else {
                None
            }
        });
        let rtf_plain_text = rtf_raw.as_deref().map(extract_plain_text_from_rtf);

        // SAFETY: Checking HDROP availability under open clipboard lock.
        let file_paths = if unsafe { IsClipboardFormatAvailable(CF_HDROP_ID) != 0 } {
            read_hdrop_paths()
        } else {
            Vec::new()
        };

        let mut image = None;
        if let Some(id) = png_fmt {
            // SAFETY: Checking PNG clipboard format availability under open clipboard lock.
            if unsafe { IsClipboardFormatAvailable(id) != 0 } {
                if let Some(bytes) = read_global_bytes(id) {
                    image = normalize_png_clipboard_bytes(&bytes).ok();
                }
            }
        }
        if image.is_none() {
            // SAFETY: Checking CF_DIBV5 under open clipboard lock.
            if unsafe { IsClipboardFormatAvailable(CF_DIBV5_ID) != 0 } {
                if let Some(bytes) = read_global_bytes(CF_DIBV5_ID) {
                    image = dib_to_png(&bytes, "CF_DIBV5").ok();
                }
            }
        }
        if image.is_none() {
            // SAFETY: Checking CF_DIB under open clipboard lock.
            if unsafe { IsClipboardFormatAvailable(CF_DIB_ID) != 0 } {
                if let Some(bytes) = read_global_bytes(CF_DIB_ID) {
                    image = dib_to_png(&bytes, "CF_DIB").ok();
                }
            }
        }

        // Fill byte lengths for tracked core formats only (avoid forcing delayed rendering on exotic private formats).
        for fmt in &mut formats {
            if fmt.format_id == CF_UNICODETEXT_ID {
                fmt.byte_len = plain_text
                    .as_ref()
                    .map(|t| t.encode_utf16().count() * 2)
                    .unwrap_or(0);
            } else if Some(fmt.format_id) == html_fmt {
                fmt.byte_len = parsed_html
                    .as_ref()
                    .map(|h| h.raw_cf_html.len())
                    .unwrap_or(0);
            } else if Some(fmt.format_id) == rtf_fmt {
                fmt.byte_len = rtf_raw.as_ref().map(|r| r.len()).unwrap_or(0);
            } else if Some(fmt.format_id) == png_fmt
                || fmt.format_id == CF_DIB_ID
                || fmt.format_id == CF_DIBV5_ID
            {
                fmt.byte_len = image.as_ref().map(|i| i.png_bytes.len()).unwrap_or(0);
            } else if fmt.format_id == CF_HDROP_ID {
                fmt.byte_len = file_paths.iter().map(|p| p.len() * 2).sum();
            }
        }

        Ok(RawClipboardSnapshot {
            sequence_number,
            captured_at_ms: now_ms(),
            internal_marker,
            privacy_flags: ClipboardPrivacyFlags {
                exclude_from_monitor,
                can_include_in_history,
                can_upload_to_cloud,
            },
            formats,
            plain_text,
            html_fragment: parsed_html.as_ref().map(|h| h.fragment_html.clone()),
            html_raw: parsed_html.as_ref().map(|h| h.raw_cf_html.clone()),
            html_source_url: parsed_html.and_then(|h| h.source_url),
            rtf_raw,
            rtf_plain_text,
            image,
            file_paths,
            source_app,
        })
    }

    pub fn write_clipboard_payload(payload: &ClipboardWritePayload) -> AppResult<u32> {
        let _lock = ClipboardLock::open_with_retry()?;
        // SAFETY: Empties clipboard while locked before writing new formats.
        if unsafe { EmptyClipboard() } == 0 {
            return Err(AppError::new(ErrorCode::InternalError)
                .with_message_key("clipboard:errors.writeClipboardFailed"));
        }

        if let Some(ref text) = payload.plain_text {
            let wide = to_wide_null(text);
            let bytes: &[u8] = unsafe {
                // SAFETY: `wide` is a valid slice of u16; reinterpreting length * 2 bytes for GlobalAlloc copy.
                std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2)
            };
            set_global_bytes(CF_UNICODETEXT_ID, bytes)?;
        }

        if let Some(ref html) = payload.html_raw {
            if let Some(html_fmt) = register_format(HTML_CLIPBOARD_FORMAT) {
                let cf_bytes = build_cf_html(html);
                set_global_bytes(html_fmt, &cf_bytes)?;
            }
        }

        if let Some(ref rtf) = payload.rtf_raw {
            if let Some(rtf_fmt) = register_format(RTF_CLIPBOARD_FORMAT) {
                let mut bytes = rtf.as_bytes().to_vec();
                if !bytes.ends_with(&[0]) {
                    bytes.push(0);
                }
                set_global_bytes(rtf_fmt, &bytes)?;
            }
        }

        if let Some(ref png_bytes) = payload.png_bytes {
            if let Some(png_fmt) = register_format(PNG_CLIPBOARD_FORMAT) {
                set_global_bytes(png_fmt, png_bytes)?;
            }
            if let Ok(dib) = png_to_dib(png_bytes) {
                let _ = set_global_bytes(CF_DIB_ID, &dib);
            }
        }

        if !payload.file_paths.is_empty() {
            let mut hdrop_bytes = Vec::with_capacity(64);
            // DROPFILES (20 bytes): pFiles=20, pt=(0,0), fNC=0, fWide=1
            hdrop_bytes.extend_from_slice(&20u32.to_le_bytes());
            hdrop_bytes.extend_from_slice(&0i32.to_le_bytes());
            hdrop_bytes.extend_from_slice(&0i32.to_le_bytes());
            hdrop_bytes.extend_from_slice(&0u32.to_le_bytes());
            hdrop_bytes.extend_from_slice(&1u32.to_le_bytes());
            for path in &payload.file_paths {
                for unit in OsStr::new(path).encode_wide() {
                    hdrop_bytes.extend_from_slice(&unit.to_le_bytes());
                }
                hdrop_bytes.extend_from_slice(&0u16.to_le_bytes());
            }
            hdrop_bytes.extend_from_slice(&0u16.to_le_bytes());
            set_global_bytes(CF_HDROP_ID, &hdrop_bytes)?;
        }

        if let Some(marker_fmt) = register_format(INTERNAL_MARKER_FORMAT) {
            let mut marker_bytes = payload.internal_marker.as_bytes().to_vec();
            marker_bytes.push(0);
            let _ = set_global_bytes(marker_fmt, &marker_bytes);
        }

        if payload.mark_sensitive_privacy {
            if let Some(ex_fmt) = register_format(WIN_EXCLUDE_MONITOR_FORMAT) {
                let _ = set_global_bytes(ex_fmt, &[1, 0, 0, 0]);
            }
            if let Some(hist_fmt) = register_format(WIN_CAN_INCLUDE_HISTORY_FORMAT) {
                let _ = set_global_bytes(hist_fmt, &[0, 0, 0, 0]);
            }
        }

        Ok(current_clipboard_sequence())
    }

    pub fn get_cursor_physical_pos() -> Option<(i32, i32)> {
        let mut pt = POINT { x: 0, y: 0 };
        // SAFETY: Valid writable POINT struct.
        let ok = unsafe { GetCursorPos(&mut pt) };
        if ok != 0 {
            Some((pt.x, pt.y))
        } else {
            None
        }
    }

    pub fn capture_foreground_target() -> Option<ForegroundTargetInfo> {
        // SAFETY: Queries current foreground window handle cleanly.
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.is_null() {
            return None;
        }
        let info = resolve_process_from_hwnd(hwnd);
        // Never treat our own Desktop Tools process as an external paste target.
        // SAFETY: Returns calling process PID.
        let own_pid = unsafe { GetCurrentProcessId() };
        if info.pid == Some(own_pid) {
            return None;
        }
        Some(ForegroundTargetInfo {
            hwnd: hwnd as isize,
            pid: info.pid,
            process_name: info.process_name,
            exe_path: info.exe_path,
            captured_at_ms: now_ms(),
        })
    }

    pub fn restore_and_send_ctrl_v(target: Option<&ForegroundTargetInfo>) -> PasteDeliveryOutcome {
        let Some(target) = target else {
            return PasteDeliveryOutcome {
                outcome: PasteOutcomeKind::TargetUnavailableCopiedOnly,
                clipboard_written: true,
                target_restored: false,
                paste_keys_sent: false,
                restored_previous_clipboard: false,
                target_process_name: None,
                fallback_reason: Some("noPreviousForegroundTarget".to_string()),
            };
        };

        let hwnd = target.hwnd as HWND;
        // SAFETY: Validating cached HWND before attempting focus restore.
        let still_valid = unsafe { IsWindow(hwnd) };
        if hwnd.is_null() || still_valid == 0 {
            return PasteDeliveryOutcome {
                outcome: PasteOutcomeKind::TargetUnavailableCopiedOnly,
                clipboard_written: true,
                target_restored: false,
                paste_keys_sent: false,
                restored_previous_clipboard: false,
                target_process_name: target.process_name.clone(),
                fallback_reason: Some("targetWindowClosed".to_string()),
            };
        }

        // SAFETY: Best-effort foreground restoration; fails cleanly if OS/UIPI denies focus steal.
        let restored = unsafe { SetForegroundWindow(hwnd) != 0 };
        if !restored {
            return PasteDeliveryOutcome {
                outcome: PasteOutcomeKind::PermissionOrUipiBlockedCopiedOnly,
                clipboard_written: true,
                target_restored: false,
                paste_keys_sent: false,
                restored_previous_clipboard: false,
                target_process_name: target.process_name.clone(),
                fallback_reason: Some("setForegroundDenied".to_string()),
            };
        }

        // Allow target window message pump to process WM_SETFOCUS cleanly before Ctrl+V.
        std::thread::sleep(Duration::from_millis(45));

        let make_key = |vk: u16, up: bool| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        let inputs = [
            make_key(VK_CONTROL, false),
            make_key(VK_V, false),
            make_key(VK_V, true),
            make_key(VK_CONTROL, true),
        ];

        // SAFETY: Sending standard Ctrl+V keyboard sequence to the active foreground window.
        let sent = unsafe {
            SendInput(
                inputs.len() as u32,
                inputs.as_ptr(),
                std::mem::size_of::<INPUT>() as i32,
            )
        };

        if sent as usize != inputs.len() {
            return PasteDeliveryOutcome {
                outcome: PasteOutcomeKind::PermissionOrUipiBlockedCopiedOnly,
                clipboard_written: true,
                target_restored: true,
                paste_keys_sent: false,
                restored_previous_clipboard: false,
                target_process_name: target.process_name.clone(),
                fallback_reason: Some("sendInputBlockedOrElevatedTarget".to_string()),
            };
        }

        PasteDeliveryOutcome {
            outcome: PasteOutcomeKind::PastedToTarget,
            clipboard_written: true,
            target_restored: true,
            paste_keys_sent: true,
            restored_previous_clipboard: false,
            target_process_name: target.process_name.clone(),
            fallback_reason: None,
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use crate::core::error::{AppError, AppResult, ErrorCode};
    use crate::platform::windows::clipboard::types::{
        ClipboardWritePayload, ForegroundTargetInfo, PasteDeliveryOutcome, PasteOutcomeKind,
        RawClipboardSnapshot,
    };

    pub fn current_clipboard_sequence() -> u32 {
        0
    }

    pub fn read_clipboard_snapshot() -> AppResult<RawClipboardSnapshot> {
        Err(AppError::new(ErrorCode::UnsupportedPlatform))
    }

    pub fn write_clipboard_payload(_payload: &ClipboardWritePayload) -> AppResult<u32> {
        Err(AppError::new(ErrorCode::UnsupportedPlatform))
    }

    pub fn get_cursor_physical_pos() -> Option<(i32, i32)> {
        None
    }

    pub fn capture_foreground_target() -> Option<ForegroundTargetInfo> {
        None
    }

    pub fn restore_and_send_ctrl_v(_target: Option<&ForegroundTargetInfo>) -> PasteDeliveryOutcome {
        PasteDeliveryOutcome {
            outcome: PasteOutcomeKind::CopiedFallbackManualPaste,
            clipboard_written: false,
            target_restored: false,
            paste_keys_sent: false,
            restored_previous_clipboard: false,
            target_process_name: None,
            fallback_reason: Some("unsupportedPlatform".to_string()),
        }
    }
}

pub use imp::{
    capture_foreground_target, current_clipboard_sequence, get_cursor_physical_pos,
    read_clipboard_snapshot, restore_and_send_ctrl_v, write_clipboard_payload,
};
