use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WindowsServiceState {
    Running,
    Stopped,
    StartPending,
    StopPending,
    Paused,
    PausePending,
    ContinuePending,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WindowsServiceStartType {
    Boot,
    System,
    Automatic,
    Manual,
    Disabled,
    Unavailable,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawWindowsServiceEntry {
    pub service_name: String,
    pub display_name: String,
    pub state: WindowsServiceState,
    pub pid: Option<u32>,
    pub service_type_label: String,
    pub can_stop: bool,
    pub can_pause_continue: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawWindowsServiceDetails {
    pub service_name: String,
    pub display_name: String,
    pub state: WindowsServiceState,
    pub pid: Option<u32>,
    pub start_type: WindowsServiceStartType,
    pub binary_path: Option<String>,
    pub account_name: Option<String>,
    pub description: Option<String>,
    pub can_control: bool,
    pub is_protected_critical: bool,
    pub access_denied: bool,
}

const CRITICAL_SYSTEM_SERVICES: &[&str] = &[
    "rpcss",
    "dcomlaunch",
    "brokerinfrastructure",
    "lsm",
    "samss",
    "windefend",
    "mpssvc",
    "bfe",
    "eventlog",
    "plugplay",
    "power",
    "profsvc",
    "trustedinstaller",
    "wuauserv",
];

pub fn is_critical_system_service(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    CRITICAL_SYSTEM_SERVICES.iter().any(|s| *s == lower)
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::*;
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::ptr;

    use windows_sys::Win32::Foundation::{GetLastError, ERROR_ACCESS_DENIED, ERROR_MORE_DATA};
    use windows_sys::Win32::System::Services::{
        CloseServiceHandle, ControlService, EnumServicesStatusExW, OpenSCManagerW, OpenServiceW,
        QueryServiceConfig2W, QueryServiceConfigW, QueryServiceStatusEx, StartServiceW,
        ENUM_SERVICE_STATUS_PROCESSW, QUERY_SERVICE_CONFIGW, SC_ENUM_PROCESS_INFO, SC_HANDLE,
        SC_MANAGER_ENUMERATE_SERVICE, SC_STATUS_PROCESS_INFO, SERVICE_ACCEPT_PAUSE_CONTINUE,
        SERVICE_ACCEPT_STOP, SERVICE_AUTO_START, SERVICE_BOOT_START, SERVICE_CONFIG_DESCRIPTION,
        SERVICE_CONTINUE_PENDING, SERVICE_CONTROL_STOP, SERVICE_DEMAND_START, SERVICE_DESCRIPTIONW,
        SERVICE_DISABLED, SERVICE_PAUSED, SERVICE_PAUSE_PENDING, SERVICE_QUERY_CONFIG,
        SERVICE_QUERY_STATUS, SERVICE_RUNNING, SERVICE_START, SERVICE_START_PENDING,
        SERVICE_STATE_ALL, SERVICE_STOP, SERVICE_STOPPED, SERVICE_STOP_PENDING,
        SERVICE_SYSTEM_START, SERVICE_WIN32, SERVICE_WIN32_OWN_PROCESS,
        SERVICE_WIN32_SHARE_PROCESS,
    };

    struct ScHandleGuard(SC_HANDLE);

    impl Drop for ScHandleGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                // SAFETY: Valid SC_HANDLE created by OpenSCManagerW or OpenServiceW.
                unsafe {
                    CloseServiceHandle(self.0);
                }
            }
        }
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    unsafe fn ptr_to_string(ptr: *const u16) -> String {
        if ptr.is_null() {
            return String::new();
        }
        let mut len = 0usize;
        // SAFETY: Win32 service strings are NUL-terminated UTF-16.
        while *ptr.add(len) != 0 && len < 4096 {
            len += 1;
        }
        // SAFETY: `len` stops at NUL terminator within 4096 code units.
        let slice = std::slice::from_raw_parts(ptr, len);
        OsString::from_wide(slice).to_string_lossy().into_owned()
    }

    fn map_service_state(raw: u32) -> WindowsServiceState {
        match raw {
            SERVICE_RUNNING => WindowsServiceState::Running,
            SERVICE_STOPPED => WindowsServiceState::Stopped,
            SERVICE_START_PENDING => WindowsServiceState::StartPending,
            SERVICE_STOP_PENDING => WindowsServiceState::StopPending,
            SERVICE_PAUSED => WindowsServiceState::Paused,
            SERVICE_PAUSE_PENDING => WindowsServiceState::PausePending,
            SERVICE_CONTINUE_PENDING => WindowsServiceState::ContinuePending,
            _ => WindowsServiceState::Unknown,
        }
    }

    fn map_start_type(raw: u32) -> WindowsServiceStartType {
        match raw {
            SERVICE_BOOT_START => WindowsServiceStartType::Boot,
            SERVICE_SYSTEM_START => WindowsServiceStartType::System,
            SERVICE_AUTO_START => WindowsServiceStartType::Automatic,
            SERVICE_DEMAND_START => WindowsServiceStartType::Manual,
            SERVICE_DISABLED => WindowsServiceStartType::Disabled,
            _ => WindowsServiceStartType::Unavailable,
        }
    }

    fn map_service_type(raw: u32) -> String {
        if raw & SERVICE_WIN32_OWN_PROCESS != 0 {
            "OwnProcess".to_string()
        } else if raw & SERVICE_WIN32_SHARE_PROCESS != 0 {
            "ShareProcess".to_string()
        } else {
            format!("0x{raw:x}")
        }
    }

    pub fn enumerate_services() -> Vec<RawWindowsServiceEntry> {
        // SAFETY: Open local SCM read-only with SC_MANAGER_ENUMERATE_SERVICE.
        let scm = ScHandleGuard(unsafe {
            OpenSCManagerW(ptr::null(), ptr::null(), SC_MANAGER_ENUMERATE_SERVICE)
        });
        if scm.0.is_null() {
            return Vec::new();
        }

        let mut bytes_needed: u32 = 0;
        let mut services_returned: u32 = 0;
        let mut resume_handle: u32 = 0;

        // SAFETY: Initial sizing call to EnumServicesStatusExW.
        let _ = unsafe {
            EnumServicesStatusExW(
                scm.0,
                SC_ENUM_PROCESS_INFO,
                SERVICE_WIN32,
                SERVICE_STATE_ALL,
                ptr::null_mut(),
                0,
                &mut bytes_needed,
                &mut services_returned,
                &mut resume_handle,
                ptr::null(),
            )
        };
        if bytes_needed == 0 || bytes_needed > 16 * 1024 * 1024 {
            return Vec::new();
        }

        let mut buf = vec![0u8; bytes_needed as usize];
        resume_handle = 0;
        // SAFETY: Buffer matches `bytes_needed` reported by SCM.
        let ok = unsafe {
            EnumServicesStatusExW(
                scm.0,
                SC_ENUM_PROCESS_INFO,
                SERVICE_WIN32,
                SERVICE_STATE_ALL,
                buf.as_mut_ptr(),
                bytes_needed,
                &mut bytes_needed,
                &mut services_returned,
                &mut resume_handle,
                ptr::null(),
            )
        };
        if ok == 0 {
            // SAFETY: Read error in case ERROR_MORE_DATA needs larger allocation; still parse returned if non-zero.
            let err = unsafe { GetLastError() };
            if err != ERROR_MORE_DATA && services_returned == 0 {
                return Vec::new();
            }
        }

        let count = services_returned as usize;
        let max_fit = buf.len() / std::mem::size_of::<ENUM_SERVICE_STATUS_PROCESSW>();
        let safe_count = count.min(max_fit);
        // SAFETY: `safe_count` bounded strictly by allocated `buf` size.
        let entries = unsafe {
            std::slice::from_raw_parts(
                buf.as_ptr().cast::<ENUM_SERVICE_STATUS_PROCESSW>(),
                safe_count,
            )
        };

        entries
            .iter()
            .map(|item| {
                // SAFETY: Strings inside `buf` are guaranteed NUL-terminated by SCM.
                let service_name = unsafe { ptr_to_string(item.lpServiceName) };
                // SAFETY: Same as above.
                let display_name = unsafe { ptr_to_string(item.lpDisplayName) };
                let pid = if item.ServiceStatusProcess.dwProcessId > 0 {
                    Some(item.ServiceStatusProcess.dwProcessId)
                } else {
                    None
                };
                let controls = item.ServiceStatusProcess.dwControlsAccepted;
                RawWindowsServiceEntry {
                    service_name,
                    display_name,
                    state: map_service_state(item.ServiceStatusProcess.dwCurrentState),
                    pid,
                    service_type_label: map_service_type(item.ServiceStatusProcess.dwServiceType),
                    can_stop: (controls & SERVICE_ACCEPT_STOP) != 0,
                    can_pause_continue: (controls & SERVICE_ACCEPT_PAUSE_CONTINUE) != 0,
                }
            })
            .collect()
    }

    pub fn query_service_details(service_name: &str) -> Option<RawWindowsServiceDetails> {
        let scm = ScHandleGuard(unsafe {
            OpenSCManagerW(ptr::null(), ptr::null(), SC_MANAGER_ENUMERATE_SERVICE)
        });
        if scm.0.is_null() {
            return None;
        }
        let wide_name = to_wide_null(service_name);
        // SAFETY: Query-only OpenServiceW.
        let svc = ScHandleGuard(unsafe {
            OpenServiceW(
                scm.0,
                wide_name.as_ptr(),
                SERVICE_QUERY_CONFIG | SERVICE_QUERY_STATUS,
            )
        });
        if svc.0.is_null() {
            // SAFETY: Check last error cleanly.
            let err = unsafe { GetLastError() };
            return Some(RawWindowsServiceDetails {
                service_name: service_name.to_string(),
                display_name: service_name.to_string(),
                state: WindowsServiceState::Unknown,
                pid: None,
                start_type: WindowsServiceStartType::Unavailable,
                binary_path: None,
                account_name: None,
                description: None,
                can_control: false,
                is_protected_critical: is_critical_system_service(service_name),
                access_denied: err == ERROR_ACCESS_DENIED,
            });
        }

        // Status
        let mut status_proc: windows_sys::Win32::System::Services::SERVICE_STATUS_PROCESS =
            // SAFETY: Zeroed struct populated by QueryServiceStatusEx.
            unsafe { std::mem::zeroed() };
        let mut needed: u32 = 0;
        // SAFETY: Valid buffer size for SERVICE_STATUS_PROCESS.
        let status_ok = unsafe {
            QueryServiceStatusEx(
                svc.0,
                SC_STATUS_PROCESS_INFO,
                (&mut status_proc
                    as *mut windows_sys::Win32::System::Services::SERVICE_STATUS_PROCESS)
                    .cast(),
                std::mem::size_of::<windows_sys::Win32::System::Services::SERVICE_STATUS_PROCESS>()
                    as u32,
                &mut needed,
            )
        };

        let (state, pid) = if status_ok != 0 {
            (
                map_service_state(status_proc.dwCurrentState),
                if status_proc.dwProcessId > 0 {
                    Some(status_proc.dwProcessId)
                } else {
                    None
                },
            )
        } else {
            (WindowsServiceState::Unknown, None)
        };

        // Config
        let mut cfg_needed: u32 = 0;
        // SAFETY: Sizing call.
        unsafe {
            QueryServiceConfigW(svc.0, ptr::null_mut(), 0, &mut cfg_needed);
        }
        let mut display_name = service_name.to_string();
        let mut start_type = WindowsServiceStartType::Unavailable;
        let mut binary_path = None;
        let mut account_name = None;

        if cfg_needed >= std::mem::size_of::<QUERY_SERVICE_CONFIGW>() as u32 && cfg_needed <= 65_536
        {
            let mut cfg_buf = vec![0u8; cfg_needed as usize];
            // SAFETY: Sized buffer passed to QueryServiceConfigW.
            if unsafe {
                QueryServiceConfigW(
                    svc.0,
                    cfg_buf.as_mut_ptr().cast(),
                    cfg_needed,
                    &mut cfg_needed,
                )
            } != 0
            {
                // SAFETY: Buffer starts with QUERY_SERVICE_CONFIGW.
                let cfg = unsafe { &*(cfg_buf.as_ptr().cast::<QUERY_SERVICE_CONFIGW>()) };
                start_type = map_start_type(cfg.dwStartType);
                // SAFETY: Strings point inside `cfg_buf`.
                let disp = unsafe { ptr_to_string(cfg.lpDisplayName) };
                if !disp.is_empty() {
                    display_name = disp;
                }
                // SAFETY: Strings point inside `cfg_buf`.
                let bin = unsafe { ptr_to_string(cfg.lpBinaryPathName) };
                if !bin.is_empty() {
                    binary_path = Some(bin);
                }
                // SAFETY: Strings point inside `cfg_buf`.
                let acc = unsafe { ptr_to_string(cfg.lpServiceStartName) };
                if !acc.is_empty() {
                    account_name = Some(acc);
                }
            }
        }

        // Description
        let mut desc_needed: u32 = 0;
        // SAFETY: Sizing call.
        unsafe {
            QueryServiceConfig2W(
                svc.0,
                SERVICE_CONFIG_DESCRIPTION,
                ptr::null_mut(),
                0,
                &mut desc_needed,
            );
        }
        let mut description = None;
        if desc_needed >= std::mem::size_of::<SERVICE_DESCRIPTIONW>() as u32
            && desc_needed <= 65_536
        {
            let mut desc_buf = vec![0u8; desc_needed as usize];
            // SAFETY: Sized buffer passed to QueryServiceConfig2W.
            if unsafe {
                QueryServiceConfig2W(
                    svc.0,
                    SERVICE_CONFIG_DESCRIPTION,
                    desc_buf.as_mut_ptr(),
                    desc_needed,
                    &mut desc_needed,
                )
            } != 0
            {
                // SAFETY: Buffer starts with SERVICE_DESCRIPTIONW.
                let desc = unsafe { &*(desc_buf.as_ptr().cast::<SERVICE_DESCRIPTIONW>()) };
                // SAFETY: String points inside `desc_buf`.
                let text = unsafe { ptr_to_string(desc.lpDescription) };
                if !text.is_empty() {
                    description = Some(text);
                }
            }
        }

        let is_critical = is_critical_system_service(service_name);
        Some(RawWindowsServiceDetails {
            service_name: service_name.to_string(),
            display_name,
            state,
            pid,
            start_type,
            binary_path,
            account_name,
            description,
            can_control: !is_critical,
            is_protected_critical: is_critical,
            access_denied: false,
        })
    }

    pub enum WinServiceControlResult {
        Succeeded(WindowsServiceState),
        PermissionDenied,
        NotFound,
        CriticalBlocked,
        Failed(String),
    }

    pub fn control_windows_service(service_name: &str, start: bool) -> WinServiceControlResult {
        if is_critical_system_service(service_name) {
            return WinServiceControlResult::CriticalBlocked;
        }
        // SAFETY: Open SCM for service lookup.
        let scm = ScHandleGuard(unsafe {
            OpenSCManagerW(ptr::null(), ptr::null(), SC_MANAGER_ENUMERATE_SERVICE)
        });
        if scm.0.is_null() {
            return WinServiceControlResult::PermissionDenied;
        }
        let access = if start {
            SERVICE_START | SERVICE_QUERY_STATUS
        } else {
            SERVICE_STOP | SERVICE_QUERY_STATUS
        };
        let wide = to_wide_null(service_name);
        // SAFETY: Opens requested service with minimum required start/stop right.
        let svc = ScHandleGuard(unsafe { OpenServiceW(scm.0, wide.as_ptr(), access) });
        if svc.0.is_null() {
            // SAFETY: Read GetLastError immediately after failure.
            let err = unsafe { GetLastError() };
            return if err == ERROR_ACCESS_DENIED {
                WinServiceControlResult::PermissionDenied
            } else {
                WinServiceControlResult::NotFound
            };
        }

        if start {
            // SAFETY: Valid SERVICE_START handle.
            if unsafe { StartServiceW(svc.0, 0, ptr::null()) } == 0 {
                let err = unsafe { GetLastError() };
                return if err == ERROR_ACCESS_DENIED {
                    WinServiceControlResult::PermissionDenied
                } else {
                    WinServiceControlResult::Failed(format!("Win32 error {err}"))
                };
            }
            WinServiceControlResult::Succeeded(WindowsServiceState::StartPending)
        } else {
            // SAFETY: Zeroed SERVICE_STATUS filled by ControlService.
            let mut status: windows_sys::Win32::System::Services::SERVICE_STATUS =
                unsafe { std::mem::zeroed() };
            // SAFETY: Valid SERVICE_STOP handle.
            if unsafe { ControlService(svc.0, SERVICE_CONTROL_STOP, &mut status) } == 0 {
                let err = unsafe { GetLastError() };
                return if err == ERROR_ACCESS_DENIED {
                    WinServiceControlResult::PermissionDenied
                } else {
                    WinServiceControlResult::Failed(format!("Win32 error {err}"))
                };
            }
            WinServiceControlResult::Succeeded(map_service_state(status.dwCurrentState))
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod win_impl {
    use super::*;

    pub enum WinServiceControlResult {
        Succeeded(WindowsServiceState),
        PermissionDenied,
        NotFound,
        CriticalBlocked,
        Failed(String),
    }

    pub fn enumerate_services() -> Vec<RawWindowsServiceEntry> {
        Vec::new()
    }

    pub fn query_service_details(_service_name: &str) -> Option<RawWindowsServiceDetails> {
        None
    }

    pub fn control_windows_service(_service_name: &str, _start: bool) -> WinServiceControlResult {
        WinServiceControlResult::Failed("Windows only".to_string())
    }
}

pub use win_impl::*;
