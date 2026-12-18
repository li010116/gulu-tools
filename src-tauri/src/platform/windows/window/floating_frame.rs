use std::ptr::null_mut;
use tauri::WebviewWindow;
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{
            GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_STYLE, STYLESTRUCT,
            SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
            WM_ENTERSIZEMOVE, WM_ERASEBKGND, WM_EXITSIZEMOVE, WM_NCACTIVATE, WM_NCDESTROY,
            WM_NCPAINT, WM_STYLECHANGING, WS_CAPTION, WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_SYSMENU,
        },
    },
};

const SUBCLASS_ID: usize = 1;
const STRIPPED_CAPTION_STYLES: u32 = WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX;

struct FloatingFrame {
    on_interaction: Box<dyn Fn(bool) + Send>,
}

fn strip_caption_styles(hwnd: HWND) {
    // SAFETY: runs on the owning window thread with a valid HWND.
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let stripped = style & !(STRIPPED_CAPTION_STYLES as isize);
        if stripped != style {
            SetWindowLongPtrW(hwnd, GWL_STYLE, stripped);
            SetWindowPos(
                hwnd,
                null_mut(),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
}

unsafe extern "system" fn frame_proc(
    hwnd: HWND,
    msg: u32,
    wp: WPARAM,
    lp: LPARAM,
    id: usize,
    data: usize,
) -> LRESULT {
    if msg == WM_NCDESTROY {
        // SAFETY: the successfully installed subclass owns this Box until WM_NCDESTROY.
        unsafe {
            RemoveWindowSubclass(hwnd, Some(frame_proc), id);
            drop(Box::from_raw(data as *mut FloatingFrame));
            return DefSubclassProc(hwnd, msg, wp, lp);
        }
    }
    // SAFETY: the context is live on the window thread until WM_NCDESTROY.
    let frame = unsafe { &*(data as *const FloatingFrame) };
    match msg {
        WM_STYLECHANGING if wp as i32 == GWL_STYLE && lp != 0 => {
            // SAFETY: lp points to a mutable STYLESTRUCT for WM_STYLECHANGING.
            unsafe {
                let styles = &mut *(lp as *mut STYLESTRUCT);
                styles.styleNew &= !STRIPPED_CAPTION_STYLES;
            }
        }
        WM_NCPAINT => return 0,
        WM_ERASEBKGND => return 1,
        WM_NCACTIVATE => {
            // Pass -1 as lParam so DefWindowProc updates active state without painting classic titlebar chrome.
            return unsafe { DefSubclassProc(hwnd, msg, wp, -1) };
        }
        WM_ENTERSIZEMOVE => (frame.on_interaction)(true),
        WM_EXITSIZEMOVE => (frame.on_interaction)(false),
        _ => {}
    }
    unsafe { DefSubclassProc(hwnd, msg, wp, lp) }
}

pub fn install_floating_frame(
    window: &WebviewWindow,
    on_interaction: impl Fn(bool) + Send + 'static,
) {
    let target = window.clone();
    let _ = window.run_on_main_thread(move || {
        let Ok(hwnd) = target.hwnd() else { return };
        let context = Box::new(FloatingFrame {
            on_interaction: Box::new(on_interaction),
        });
        let data = Box::into_raw(context);
        // SAFETY: install and style updates run on the HWND's owning thread.
        unsafe {
            if SetWindowSubclass(hwnd.0, Some(frame_proc), SUBCLASS_ID, data as usize) == 0 {
                drop(Box::from_raw(data));
            } else {
                strip_caption_styles(hwnd.0);
            }
        }
    });
}
