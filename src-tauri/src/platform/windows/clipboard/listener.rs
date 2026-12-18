#[cfg(target_os = "windows")]
mod imp {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::null_mut;
    use std::sync::atomic::{AtomicIsize, Ordering};
    use std::sync::mpsc::Sender;
    use std::sync::Arc;
    use std::thread::{self, JoinHandle};

    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::DataExchange::{
        AddClipboardFormatListener, GetClipboardSequenceNumber, RemoveClipboardFormatListener,
    };
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::System::RemoteDesktop::{
        WTSRegisterSessionNotification, WTSUnRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetMessageW,
        GetWindowLongPtrW, PostMessageW, PostQuitMessage, RegisterClassExW, SetWindowLongPtrW,
        TranslateMessage, UnregisterClassW, GWLP_USERDATA, HWND_MESSAGE, MSG, WM_APP,
        WM_CLIPBOARDUPDATE, WM_DESTROY, WM_NCDESTROY, WM_POWERBROADCAST, WM_WTSSESSION_CHANGE,
        WNDCLASSEXW,
    };

    use crate::platform::windows::clipboard::types::ClipboardListenerSignal;

    const WM_APP_STOP_LISTENER: u32 = WM_APP + 42;
    const PBT_APMSUSPEND_CODE: u32 = 4;
    const PBT_APMRESUMESUSPEND_CODE: u32 = 7;
    const PBT_APMRESUMEAUTOMATIC_CODE: u32 = 18;
    const WTS_SESSION_LOCK_CODE: u32 = 0x7;
    const WTS_SESSION_UNLOCK_CODE: u32 = 0x8;

    struct ListenerContext {
        sender: Sender<ClipboardListenerSignal>,
    }

    #[derive(Debug)]
    pub struct NativeClipboardListener {
        hwnd_raw: Arc<AtomicIsize>,
        thread_handle: Option<JoinHandle<()>>,
    }

    impl NativeClipboardListener {
        pub fn start(sender: Sender<ClipboardListenerSignal>) -> Self {
            let hwnd_raw = Arc::new(AtomicIsize::new(0));
            let hwnd_slot = Arc::clone(&hwnd_raw);

            let thread_handle = thread::Builder::new()
                .name("clipboard-win32-listener".to_string())
                .spawn(move || {
                    run_message_loop(hwnd_slot, sender);
                })
                .ok();

            Self {
                hwnd_raw,
                thread_handle,
            }
        }

        pub fn stop(&mut self) {
            let raw = self.hwnd_raw.swap(0, Ordering::SeqCst);
            if raw != 0 {
                // SAFETY: Posting custom stop message to our message-only listener HWND.
                unsafe {
                    PostMessageW(raw as HWND, WM_APP_STOP_LISTENER, 0, 0);
                }
            }
            if let Some(handle) = self.thread_handle.take() {
                let _ = handle.join();
            }
        }
    }

    impl Drop for NativeClipboardListener {
        fn drop(&mut self) {
            self.stop();
        }
    }

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        let ctx_ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const ListenerContext;

        match msg {
            WM_CLIPBOARDUPDATE => {
                if !ctx_ptr.is_null() {
                    let seq = GetClipboardSequenceNumber();
                    let _ = (*ctx_ptr)
                        .sender
                        .send(ClipboardListenerSignal::ClipboardUpdated {
                            sequence_number: seq,
                        });
                }
                0
            }
            WM_POWERBROADCAST => {
                if !ctx_ptr.is_null() {
                    match wparam as u32 {
                        PBT_APMSUSPEND_CODE => {
                            let _ = (*ctx_ptr)
                                .sender
                                .send(ClipboardListenerSignal::PowerSuspend);
                        }
                        PBT_APMRESUMEAUTOMATIC_CODE | PBT_APMRESUMESUSPEND_CODE => {
                            let _ = (*ctx_ptr).sender.send(ClipboardListenerSignal::PowerResume);
                        }
                        _ => {}
                    }
                }
                1
            }
            WM_WTSSESSION_CHANGE => {
                if !ctx_ptr.is_null() {
                    match wparam as u32 {
                        WTS_SESSION_LOCK_CODE => {
                            let _ = (*ctx_ptr)
                                .sender
                                .send(ClipboardListenerSignal::SessionLocked);
                        }
                        WTS_SESSION_UNLOCK_CODE => {
                            let _ = (*ctx_ptr)
                                .sender
                                .send(ClipboardListenerSignal::SessionUnlocked);
                        }
                        _ => {}
                    }
                }
                0
            }
            WM_APP_STOP_LISTENER => {
                DestroyWindow(hwnd);
                0
            }
            WM_DESTROY => {
                RemoveClipboardFormatListener(hwnd);
                WTSUnRegisterSessionNotification(hwnd);
                PostQuitMessage(0);
                0
            }
            WM_NCDESTROY => {
                if !ctx_ptr.is_null() {
                    SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
                    drop(Box::from_raw(ctx_ptr as *mut ListenerContext));
                }
                DefWindowProcW(hwnd, msg, wparam, lparam)
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    fn run_message_loop(hwnd_slot: Arc<AtomicIsize>, sender: Sender<ClipboardListenerSignal>) {
        let unique_suffix = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let class_name = format!("DesktopToolsClipboardMsgClass_{unique_suffix}");
        let wide_class: Vec<u16> = OsStr::new(&class_name)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let wide_title: Vec<u16> = OsStr::new("DesktopToolsClipboardListener")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        // SAFETY: Gets current executable module handle.
        let hinstance = unsafe { GetModuleHandleW(null_mut()) };
        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: 0,
            lpfnWndProc: Some(wnd_proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: hinstance,
            hIcon: null_mut(),
            hCursor: null_mut(),
            hbrBackground: null_mut(),
            lpszMenuName: null_mut(),
            lpszClassName: wide_class.as_ptr(),
            hIconSm: null_mut(),
        };

        // SAFETY: Valid WNDCLASSEXW pointing to live UTF-16 class name.
        let atom = unsafe { RegisterClassExW(&wc) };
        if atom == 0 {
            let _ = sender.send(ClipboardListenerSignal::ListenerError);
            return;
        }

        // SAFETY: Creating hidden message-only window (`HWND_MESSAGE`).
        let hwnd = unsafe {
            CreateWindowExW(
                0,
                wide_class.as_ptr(),
                wide_title.as_ptr(),
                0,
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                null_mut(),
                hinstance,
                null_mut(),
            )
        };
        if hwnd.is_null() {
            // SAFETY: Clean up registered class when window creation fails.
            unsafe {
                UnregisterClassW(wide_class.as_ptr(), hinstance);
            }
            let _ = sender.send(ClipboardListenerSignal::ListenerError);
            return;
        }

        let ctx_box = Box::new(ListenerContext {
            sender: sender.clone(),
        });
        let ctx_raw = Box::into_raw(ctx_box);
        // SAFETY: Attaching owned ListenerContext pointer to our message-only HWND, freed in WM_NCDESTROY.
        unsafe {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, ctx_raw as isize);
        }

        // SAFETY: Registering clipboard format listener on our hidden HWND.
        if unsafe { AddClipboardFormatListener(hwnd) } == 0 {
            // SAFETY: Destroy window (which drops ctx_raw in WM_NCDESTROY) and unregister class.
            unsafe {
                DestroyWindow(hwnd);
                UnregisterClassW(wide_class.as_ptr(), hinstance);
            }
            let _ = sender.send(ClipboardListenerSignal::ListenerError);
            return;
        }

        // Best-effort session lock/unlock notification (non-fatal if unavailable on restricted environments).
        // SAFETY: Registers current HWND for WM_WTSSESSION_CHANGE notifications.
        unsafe {
            WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION);
        }

        hwnd_slot.store(hwnd as isize, Ordering::SeqCst);

        let mut msg: MSG = unsafe { std::mem::zeroed() };
        loop {
            // SAFETY: Blocking event-driven GetMessageW loop (zero idle CPU).
            let ret = unsafe { GetMessageW(&mut msg, null_mut(), 0, 0) };
            if ret <= 0 {
                break;
            }
            // SAFETY: Standard Win32 message dispatch.
            unsafe {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }

        hwnd_slot.store(0, Ordering::SeqCst);
        // SAFETY: Unregisters unique window class on exit.
        unsafe {
            UnregisterClassW(wide_class.as_ptr(), hinstance);
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use std::sync::mpsc::Sender;

    use crate::platform::windows::clipboard::types::ClipboardListenerSignal;

    pub struct NativeClipboardListener;

    impl NativeClipboardListener {
        pub fn start(_sender: Sender<ClipboardListenerSignal>) -> Self {
            Self
        }

        pub fn stop(&mut self) {}
    }
}

pub use imp::NativeClipboardListener;
