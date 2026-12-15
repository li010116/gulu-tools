use std::collections::HashMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FieldAvailability {
    Available,
    Unavailable,
    PermissionDenied,
    Sampling,
    Exited,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProcessAccessLevel {
    FullQuery,
    Limited,
    ProtectedOrDenied,
    SystemPseudo,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SignatureStatus {
    Verified,
    Unsigned,
    Untrusted,
    Unavailable,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawProcessRecord {
    pub pid: u32,
    pub parent_pid: u32,
    pub thread_count: u32,
    pub name: String,
    pub exe_path: Option<String>,
    pub exe_path_status: FieldAvailability,
    pub creation_time_100ns: Option<u64>,
    pub kernel_time_100ns: Option<u64>,
    pub user_time_100ns: Option<u64>,
    pub working_set_bytes: Option<u64>,
    pub private_bytes: Option<u64>,
    pub handle_count: Option<u32>,
    pub io_read_bytes: Option<u64>,
    pub io_write_bytes: Option<u64>,
    pub session_id: Option<u32>,
    pub arch: Option<String>,
    pub user_name: Option<String>,
    pub user_status: FieldAvailability,
    pub access_level: ProcessAccessLevel,
    pub is_protected: bool,
    pub requires_elevation: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawProcessDetails {
    pub pid: u32,
    pub exists: bool,
    pub creation_time_100ns: Option<u64>,
    pub exe_path: Option<String>,
    pub command_line: Option<String>,
    pub command_line_status: FieldAvailability,
    pub file_version: Option<String>,
    pub file_description: Option<String>,
    pub product_name: Option<String>,
    pub company_name: Option<String>,
    pub signature_status: SignatureStatus,
    pub window_count: usize,
    pub is_elevated: Option<bool>,
}

#[derive(Debug, Clone, Copy)]
pub struct SystemTimeSample {
    pub total_idle_100ns: u64,
    pub total_kernel_100ns: u64,
    pub total_user_100ns: u64,
    pub logical_processors: u32,
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::*;
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::ptr;

    use windows_sys::Win32::Foundation::{
        CloseHandle, GetLastError, ERROR_ACCESS_DENIED, ERROR_INSUFFICIENT_BUFFER, FALSE, FILETIME,
        HANDLE, INVALID_HANDLE_VALUE, LPARAM, MAX_PATH, TRUE,
    };
    use windows_sys::Win32::Security::WinTrust::{
        WinVerifyTrust, WINTRUST_ACTION_GENERIC_VERIFY_V2, WINTRUST_DATA, WINTRUST_FILE_INFO,
        WTD_CHOICE_FILE, WTD_REVOKE_NONE, WTD_STATEACTION_CLOSE, WTD_STATEACTION_VERIFY,
        WTD_UI_NONE,
    };
    use windows_sys::Win32::Security::{
        GetTokenInformation, LookupAccountSidW, TokenElevation, TokenUser, SID_NAME_USE,
        TOKEN_ELEVATION, TOKEN_QUERY, TOKEN_USER,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
    };
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::ProcessStatus::{
        K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX,
    };
    use windows_sys::Win32::System::SystemInformation::{GetSystemInfo, SYSTEM_INFO};
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcessId, GetProcessHandleCount, GetProcessIoCounters, GetProcessTimes,
        GetSystemTimes, IsWow64Process2, OpenProcess, OpenProcessToken, QueryFullProcessImageNameW,
        TerminateProcess, IO_COUNTERS, PROCESS_QUERY_INFORMATION,
        PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE,
    };
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowThreadProcessId, IsWindowVisible, PostMessageW, SW_SHOWNORMAL,
        WM_CLOSE,
    };

    const IMAGE_FILE_MACHINE_AMD64: u16 = 0x8664;
    const IMAGE_FILE_MACHINE_I386: u16 = 0x014c;
    const IMAGE_FILE_MACHINE_ARM64: u16 = 0xAA64;
    const PROCESS_COMMAND_LINE_INFORMATION: u32 = 60;

    #[repr(C)]
    struct UnicodeString {
        length: u16,
        maximum_length: u16,
        buffer: *const u16,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn ProcessIdToSessionId(dw_process_id: u32, p_session_id: *mut u32) -> i32;
    }

    #[link(name = "ntdll")]
    extern "system" {
        fn NtQueryInformationProcess(
            process_handle: HANDLE,
            process_information_class: u32,
            process_information: *mut core::ffi::c_void,
            process_information_length: u32,
            return_length: *mut u32,
        ) -> i32;
    }

    struct HandleGuard(HANDLE);

    impl HandleGuard {
        fn is_valid(&self) -> bool {
            !self.0.is_null() && self.0 != INVALID_HANDLE_VALUE
        }
    }

    impl Drop for HandleGuard {
        fn drop(&mut self) {
            if self.is_valid() {
                // SAFETY: `self.0` was returned by a Win32 handle-creating API and is owned solely by this guard.
                unsafe {
                    CloseHandle(self.0);
                }
            }
        }
    }

    fn filetime_to_u64(ft: FILETIME) -> u64 {
        ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
    }

    fn utf16_z_to_string(slice: &[u16]) -> String {
        let len = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
        OsString::from_wide(&slice[..len])
            .to_string_lossy()
            .into_owned()
    }

    fn to_wide_null(value: &str) -> Vec<u16> {
        std::ffi::OsStr::new(value)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    pub fn system_cpu_sample() -> Option<SystemTimeSample> {
        let mut idle = FILETIME {
            dwLowDateTime: 0,
            dwHighDateTime: 0,
        };
        let mut kernel = FILETIME {
            dwLowDateTime: 0,
            dwHighDateTime: 0,
        };
        let mut user = FILETIME {
            dwLowDateTime: 0,
            dwHighDateTime: 0,
        };
        // SAFETY: Valid stack pointers to FILETIME structures.
        let ok = unsafe { GetSystemTimes(&mut idle, &mut kernel, &mut user) };
        if ok == 0 {
            return None;
        }
        // SAFETY: Zeroed SYSTEM_INFO filled by GetSystemInfo.
        let mut sys_info: SYSTEM_INFO = unsafe { std::mem::zeroed() };
        // SAFETY: Valid mutable pointer to SYSTEM_INFO.
        unsafe {
            GetSystemInfo(&mut sys_info);
        }
        Some(SystemTimeSample {
            total_idle_100ns: filetime_to_u64(idle),
            total_kernel_100ns: filetime_to_u64(kernel),
            total_user_100ns: filetime_to_u64(user),
            logical_processors: sys_info.dwNumberOfProcessors.max(1),
        })
    }

    fn query_process_image_path(handle: HANDLE) -> Option<String> {
        let mut buf = vec![0u16; 1024];
        let mut size = buf.len() as u32;
        // SAFETY: Valid handle, buffer pointer, and mutable size.
        let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut size) };
        if ok != 0 && size > 0 {
            Some(
                OsString::from_wide(&buf[..size as usize])
                    .to_string_lossy()
                    .into_owned(),
            )
        } else {
            None
        }
    }

    fn query_process_arch(handle: HANDLE) -> Option<String> {
        let mut process_machine: u16 = 0;
        let mut native_machine: u16 = 0;
        // SAFETY: Valid process handle and stack pointers.
        let ok = unsafe { IsWow64Process2(handle, &mut process_machine, &mut native_machine) };
        if ok == 0 {
            return None;
        }
        let effective = if process_machine == 0 {
            native_machine
        } else {
            process_machine
        };
        match effective {
            IMAGE_FILE_MACHINE_AMD64 => Some("x64".to_string()),
            IMAGE_FILE_MACHINE_I386 => Some("x86".to_string()),
            IMAGE_FILE_MACHINE_ARM64 => Some("arm64".to_string()),
            _ => None,
        }
    }

    fn query_process_user(handle: HANDLE) -> (Option<String>, FieldAvailability) {
        let mut token: HANDLE = ptr::null_mut();
        // SAFETY: Valid process handle and stack HANDLE output.
        if unsafe { OpenProcessToken(handle, TOKEN_QUERY, &mut token) } == 0 {
            // SAFETY: Read last error immediately after Win32 failure.
            let err = unsafe { GetLastError() };
            return if err == ERROR_ACCESS_DENIED {
                (None, FieldAvailability::PermissionDenied)
            } else {
                (None, FieldAvailability::Unavailable)
            };
        }
        let _token_guard = HandleGuard(token);

        let mut needed: u32 = 0;
        // SAFETY: Sizing call with null buffer.
        unsafe {
            GetTokenInformation(token, TokenUser, ptr::null_mut(), 0, &mut needed);
        }
        if needed == 0 {
            return (None, FieldAvailability::Unavailable);
        }

        let mut buf = vec![0u8; needed as usize];
        // SAFETY: Properly sized buffer for TOKEN_USER.
        if unsafe {
            GetTokenInformation(
                token,
                TokenUser,
                buf.as_mut_ptr().cast(),
                needed,
                &mut needed,
            )
        } == 0
        {
            return (None, FieldAvailability::Unavailable);
        }

        // SAFETY: Buffer starts with a valid TOKEN_USER populated by GetTokenInformation.
        let token_user = unsafe { &*(buf.as_ptr().cast::<TOKEN_USER>()) };
        let sid = token_user.User.Sid;

        let mut name_len: u32 = 128;
        let mut domain_len: u32 = 128;
        let mut name_buf = vec![0u16; name_len as usize];
        let mut domain_buf = vec![0u16; domain_len as usize];
        let mut use_kind: SID_NAME_USE = 0;

        // SAFETY: Valid SID pointer and stack buffers.
        let ok = unsafe {
            LookupAccountSidW(
                ptr::null(),
                sid,
                name_buf.as_mut_ptr(),
                &mut name_len,
                domain_buf.as_mut_ptr(),
                &mut domain_len,
                &mut use_kind,
            )
        };
        if ok == 0 {
            return (None, FieldAvailability::Unavailable);
        }

        let user = OsString::from_wide(&name_buf[..name_len as usize])
            .to_string_lossy()
            .into_owned();
        let domain = OsString::from_wide(&domain_buf[..domain_len as usize])
            .to_string_lossy()
            .into_owned();
        let formatted = if domain.is_empty() {
            user
        } else {
            format!("{domain}\\{user}")
        };
        (Some(formatted), FieldAvailability::Available)
    }

    fn query_token_elevation(handle: HANDLE) -> Option<bool> {
        let mut token: HANDLE = ptr::null_mut();
        // SAFETY: Valid handle and output token pointer.
        if unsafe { OpenProcessToken(handle, TOKEN_QUERY, &mut token) } == 0 {
            return None;
        }
        let _token_guard = HandleGuard(token);

        let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut needed: u32 = 0;
        // SAFETY: Stack TOKEN_ELEVATION and exact byte size.
        let ok = unsafe {
            GetTokenInformation(
                token,
                TokenElevation,
                (&mut elevation as *mut TOKEN_ELEVATION).cast(),
                std::mem::size_of::<TOKEN_ELEVATION>() as u32,
                &mut needed,
            )
        };
        if ok == 0 {
            None
        } else {
            Some(elevation.TokenIsElevated != 0)
        }
    }

    fn query_process_command_line(handle: HANDLE) -> (Option<String>, FieldAvailability) {
        let mut needed: u32 = 0;
        // SAFETY: Initial sizing call with NtQueryInformationProcess(ProcessCommandLineInformation).
        let _ = unsafe {
            NtQueryInformationProcess(
                handle,
                PROCESS_COMMAND_LINE_INFORMATION,
                ptr::null_mut(),
                0,
                &mut needed,
            )
        };
        if needed < std::mem::size_of::<UnicodeString>() as u32 || needed > 65_536 {
            return (None, FieldAvailability::Unavailable);
        }

        let mut buf = vec![0u8; needed as usize];
        let mut ret_len: u32 = 0;
        // SAFETY: Valid buffer sized according to NtQueryInformationProcess return_length.
        let status = unsafe {
            NtQueryInformationProcess(
                handle,
                PROCESS_COMMAND_LINE_INFORMATION,
                buf.as_mut_ptr().cast(),
                needed,
                &mut ret_len,
            )
        };
        if status < 0 {
            return (None, FieldAvailability::PermissionDenied);
        }

        // SAFETY: `buf` begins with UNICODE_STRING pointing into the trailing UTF-16 payload in `buf`.
        let ustr = unsafe { &*(buf.as_ptr().cast::<UnicodeString>()) };
        if ustr.buffer.is_null() || ustr.length == 0 {
            return (None, FieldAvailability::Unavailable);
        }
        let wchar_count = (ustr.length / 2) as usize;
        // Verify pointer stays inside `buf`.
        let start = buf.as_ptr() as usize;
        let end = start + buf.len();
        let ptr_addr = ustr.buffer as usize;
        if ptr_addr < start || ptr_addr + (wchar_count * 2) > end {
            return (None, FieldAvailability::Unavailable);
        }
        // SAFETY: Bounds inside `buf` checked immediately above.
        let slice = unsafe { std::slice::from_raw_parts(ustr.buffer, wchar_count) };
        let cmd = OsString::from_wide(slice).to_string_lossy().into_owned();
        if cmd.trim().is_empty() {
            (None, FieldAvailability::Unavailable)
        } else {
            (Some(cmd), FieldAvailability::Available)
        }
    }

    fn query_file_version_strings(
        path: &str,
    ) -> (
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
    ) {
        let wide_path = to_wide_null(path);
        let mut dummy: u32 = 0;
        // SAFETY: NUL-terminated UTF-16 path.
        let size = unsafe { GetFileVersionInfoSizeW(wide_path.as_ptr(), &mut dummy) };
        if size == 0 || size > 4 * 1024 * 1024 {
            return (None, None, None, None);
        }
        let mut data = vec![0u8; size as usize];
        // SAFETY: Allocated buffer of exact `size`.
        if unsafe { GetFileVersionInfoW(wide_path.as_ptr(), 0, size, data.as_mut_ptr().cast()) }
            == 0
        {
            return (None, None, None, None);
        }

        #[repr(C)]
        struct LangAndCodePage {
            language: u16,
            code_page: u16,
        }

        let trans_key = to_wide_null("\\VarFileInfo\\Translation");
        let mut trans_ptr: *mut core::ffi::c_void = ptr::null_mut();
        let mut trans_len: u32 = 0;
        // SAFETY: Valid buffer populated by GetFileVersionInfoW.
        let has_trans = unsafe {
            VerQueryValueW(
                data.as_ptr().cast(),
                trans_key.as_ptr(),
                &mut trans_ptr,
                &mut trans_len,
            )
        };

        let (lang, cp) = if has_trans != 0
            && !trans_ptr.is_null()
            && trans_len as usize >= std::mem::size_of::<LangAndCodePage>()
        {
            // SAFETY: Length verified >= size_of::<LangAndCodePage>().
            let entry = unsafe { &*(trans_ptr.cast::<LangAndCodePage>()) };
            (entry.language, entry.code_page)
        } else {
            (0x0409, 0x04B0)
        };

        let read_field = |field: &str| -> Option<String> {
            let sub = to_wide_null(&format!("\\StringFileInfo\\{lang:04x}{cp:04x}\\{field}"));
            let mut val_ptr: *mut core::ffi::c_void = ptr::null_mut();
            let mut val_len: u32 = 0;
            // SAFETY: Valid version data buffer and NUL-terminated query path.
            let ok = unsafe {
                VerQueryValueW(
                    data.as_ptr().cast(),
                    sub.as_ptr(),
                    &mut val_ptr,
                    &mut val_len,
                )
            };
            if ok == 0 || val_ptr.is_null() || val_len == 0 {
                return None;
            }
            // SAFETY: `val_ptr` points to `val_len` UTF-16 code units inside `data`.
            let slice =
                unsafe { std::slice::from_raw_parts(val_ptr.cast::<u16>(), val_len as usize) };
            let text = utf16_z_to_string(slice).trim().to_string();
            if text.is_empty() {
                None
            } else {
                Some(text)
            }
        };

        (
            read_field("FileVersion"),
            read_field("FileDescription"),
            read_field("ProductName"),
            read_field("CompanyName"),
        )
    }

    fn verify_authenticode_signature(path: &str) -> SignatureStatus {
        if !Path::new(path).exists() {
            return SignatureStatus::Unavailable;
        }
        let wide = to_wide_null(path);
        let mut file_info = WINTRUST_FILE_INFO {
            cbStruct: std::mem::size_of::<WINTRUST_FILE_INFO>() as u32,
            pcwszFilePath: wide.as_ptr(),
            hFile: ptr::null_mut(),
            pgKnownSubject: ptr::null_mut(),
        };

        // SAFETY: Zeroed WINTRUST_DATA populated with valid WINTRUST_FILE_INFO pointer.
        let mut trust_data: WINTRUST_DATA = unsafe { std::mem::zeroed() };
        trust_data.cbStruct = std::mem::size_of::<WINTRUST_DATA>() as u32;
        trust_data.dwUIChoice = WTD_UI_NONE;
        trust_data.fdwRevocationChecks = WTD_REVOKE_NONE;
        trust_data.dwUnionChoice = WTD_CHOICE_FILE;
        trust_data.Anonymous.pFile = &mut file_info;
        trust_data.dwStateAction = WTD_STATEACTION_VERIFY;

        let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
        // SAFETY: Standard WinVerifyTrust verify + close sequence.
        let status = unsafe {
            WinVerifyTrust(
                INVALID_HANDLE_VALUE,
                &mut action,
                (&mut trust_data as *mut WINTRUST_DATA).cast(),
            )
        };
        trust_data.dwStateAction = WTD_STATEACTION_CLOSE;
        // SAFETY: Releases WinVerifyTrust state handle.
        unsafe {
            WinVerifyTrust(
                INVALID_HANDLE_VALUE,
                &mut action,
                (&mut trust_data as *mut WINTRUST_DATA).cast(),
            );
        }

        const TRUST_E_NOSIGNATURE: i32 = 0x800B_0100_u32 as i32;
        const TRUST_E_EXPLICIT_DISTRUST: i32 = 0x800B_0111_u32 as i32;
        const CRYPT_E_SECURITY_SETTINGS: i32 = 0x8009_2026_u32 as i32;
        match status {
            0 => SignatureStatus::Verified,
            TRUST_E_NOSIGNATURE => SignatureStatus::Unsigned,
            TRUST_E_EXPLICIT_DISTRUST | CRYPT_E_SECURITY_SETTINGS => SignatureStatus::Untrusted,
            _ => SignatureStatus::Untrusted,
        }
    }

    pub fn enumerate_processes(
        user_cache: &mut HashMap<(u32, u64), String>,
    ) -> Vec<RawProcessRecord> {
        // SAFETY: Creates Toolhelp32 process snapshot.
        let snap = HandleGuard(unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) });
        if !snap.is_valid() {
            return Vec::new();
        }

        // SAFETY: Zeroed PROCESSENTRY32W with exact dwSize.
        let mut entry: PROCESSENTRY32W = unsafe { std::mem::zeroed() };
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

        // SAFETY: First enumeration entry.
        if unsafe { Process32FirstW(snap.0, &mut entry) } == 0 {
            return Vec::new();
        }

        let mut out = Vec::with_capacity(256);
        loop {
            let pid = entry.th32ProcessID;
            let parent_pid = entry.th32ParentProcessID;
            let thread_count = entry.cntThreads;
            let name = utf16_z_to_string(&entry.szExeFile);

            if pid == 0 || pid == 4 {
                out.push(RawProcessRecord {
                    pid,
                    parent_pid,
                    thread_count,
                    name: if pid == 0 {
                        "System Idle Process".to_string()
                    } else if name.is_empty() {
                        "System".to_string()
                    } else {
                        name
                    },
                    exe_path: None,
                    exe_path_status: FieldAvailability::Unavailable,
                    creation_time_100ns: Some(0),
                    kernel_time_100ns: None,
                    user_time_100ns: None,
                    working_set_bytes: None,
                    private_bytes: None,
                    handle_count: None,
                    io_read_bytes: None,
                    io_write_bytes: None,
                    session_id: Some(0),
                    arch: None,
                    user_name: Some("NT AUTHORITY\\SYSTEM".to_string()),
                    user_status: FieldAvailability::Available,
                    access_level: ProcessAccessLevel::SystemPseudo,
                    is_protected: true,
                    requires_elevation: true,
                });
            } else {
                let mut session_id_val: u32 = 0;
                // SAFETY: Valid PID and stack u32 pointer.
                let session_id = if unsafe { ProcessIdToSessionId(pid, &mut session_id_val) } != 0 {
                    Some(session_id_val)
                } else {
                    None
                };

                // Try `PROCESS_QUERY_LIMITED_INFORMATION` first (works on most user and non-PPL processes).
                // SAFETY: Read-only OpenProcess for metrics.
                let limited = HandleGuard(unsafe {
                    OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid)
                });

                if !limited.is_valid() {
                    out.push(RawProcessRecord {
                        pid,
                        parent_pid,
                        thread_count,
                        name,
                        exe_path: None,
                        exe_path_status: FieldAvailability::PermissionDenied,
                        creation_time_100ns: None,
                        kernel_time_100ns: None,
                        user_time_100ns: None,
                        working_set_bytes: None,
                        private_bytes: None,
                        handle_count: None,
                        io_read_bytes: None,
                        io_write_bytes: None,
                        session_id,
                        arch: None,
                        user_name: None,
                        user_status: FieldAvailability::PermissionDenied,
                        access_level: ProcessAccessLevel::ProtectedOrDenied,
                        is_protected: true,
                        requires_elevation: true,
                    });
                } else {
                    let exe_path = query_process_image_path(limited.0);
                    let exe_path_status = if exe_path.is_some() {
                        FieldAvailability::Available
                    } else {
                        FieldAvailability::Unavailable
                    };

                    let mut create_ft = FILETIME {
                        dwLowDateTime: 0,
                        dwHighDateTime: 0,
                    };
                    let mut exit_ft = create_ft;
                    let mut kernel_ft = create_ft;
                    let mut user_ft = create_ft;
                    // SAFETY: Valid limited query handle and stack FILETIME pointers.
                    let times_ok = unsafe {
                        GetProcessTimes(
                            limited.0,
                            &mut create_ft,
                            &mut exit_ft,
                            &mut kernel_ft,
                            &mut user_ft,
                        )
                    };
                    let (creation_time_100ns, kernel_time_100ns, user_time_100ns) = if times_ok != 0
                    {
                        (
                            Some(filetime_to_u64(create_ft)),
                            Some(filetime_to_u64(kernel_ft)),
                            Some(filetime_to_u64(user_ft)),
                        )
                    } else {
                        (None, None, None)
                    };

                    // SAFETY: Zeroed counters with exact struct size.
                    let mut mem_counters: PROCESS_MEMORY_COUNTERS_EX =
                        unsafe { std::mem::zeroed() };
                    mem_counters.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
                    // SAFETY: Valid handle and PROCESS_MEMORY_COUNTERS_EX buffer.
                    let mem_ok = unsafe {
                        K32GetProcessMemoryInfo(
                            limited.0,
                            (&mut mem_counters as *mut PROCESS_MEMORY_COUNTERS_EX).cast(),
                            mem_counters.cb,
                        )
                    };
                    let (working_set_bytes, private_bytes) = if mem_ok != 0 {
                        (
                            Some(mem_counters.WorkingSetSize as u64),
                            Some(mem_counters.PrivateUsage as u64),
                        )
                    } else {
                        (None, None)
                    };

                    let mut handles_val: u32 = 0;
                    // SAFETY: Valid handle and stack u32 pointer.
                    let handle_count =
                        if unsafe { GetProcessHandleCount(limited.0, &mut handles_val) } != 0 {
                            Some(handles_val)
                        } else {
                            None
                        };

                    // SAFETY: Zeroed IO_COUNTERS filled by GetProcessIoCounters.
                    let mut io_counters: IO_COUNTERS = unsafe { std::mem::zeroed() };
                    // SAFETY: Valid handle and stack IO_COUNTERS.
                    let io_ok = unsafe { GetProcessIoCounters(limited.0, &mut io_counters) };
                    let (io_read_bytes, io_write_bytes) = if io_ok != 0 {
                        (
                            Some(io_counters.ReadTransferCount),
                            Some(io_counters.WriteTransferCount),
                        )
                    } else {
                        (None, None)
                    };

                    let arch = query_process_arch(limited.0);
                    let cache_key = creation_time_100ns.map(|ct| (pid, ct));
                    let (user_name, user_status) = if let Some(key) = cache_key {
                        if let Some(cached) = user_cache.get(&key) {
                            (Some(cached.clone()), FieldAvailability::Available)
                        } else {
                            let queried = query_process_user(limited.0);
                            if let Some(ref u) = queried.0 {
                                if user_cache.len() > 2048 {
                                    user_cache.clear();
                                }
                                user_cache.insert(key, u.clone());
                            }
                            queried
                        }
                    } else {
                        query_process_user(limited.0)
                    };

                    // Check if elevated token or higher access is available cleanly without opening VM_READ.
                    let full_query =
                        HandleGuard(unsafe { OpenProcess(PROCESS_QUERY_INFORMATION, FALSE, pid) });
                    let access_level = if full_query.is_valid() {
                        ProcessAccessLevel::FullQuery
                    } else {
                        ProcessAccessLevel::Limited
                    };

                    out.push(RawProcessRecord {
                        pid,
                        parent_pid,
                        thread_count,
                        name,
                        exe_path,
                        exe_path_status,
                        creation_time_100ns,
                        kernel_time_100ns,
                        user_time_100ns,
                        working_set_bytes,
                        private_bytes,
                        handle_count,
                        io_read_bytes,
                        io_write_bytes,
                        session_id,
                        arch,
                        user_name,
                        user_status,
                        access_level,
                        is_protected: false,
                        requires_elevation: !full_query.is_valid(),
                    });
                }
            }

            // SAFETY: Advance Toolhelp32 enumeration.
            if unsafe { Process32NextW(snap.0, &mut entry) } == 0 {
                break;
            }
        }
        out
    }

    struct EnumWindowsData {
        target_pid: u32,
        hwnds: Vec<windows_sys::Win32::Foundation::HWND>,
    }

    unsafe extern "system" fn collect_pid_windows_cb(
        hwnd: windows_sys::Win32::Foundation::HWND,
        lparam: LPARAM,
    ) -> i32 {
        // SAFETY: `lparam` points to `EnumWindowsData` living on caller stack for duration of `EnumWindows`.
        let data = unsafe { &mut *(lparam as *mut EnumWindowsData) };
        let mut window_pid: u32 = 0;
        // SAFETY: Valid HWND passed by EnumWindows.
        unsafe {
            GetWindowThreadProcessId(hwnd, &mut window_pid);
        }
        if window_pid == data.target_pid && unsafe { IsWindowVisible(hwnd) } != 0 {
            data.hwnds.push(hwnd);
        }
        TRUE
    }

    pub fn collect_process_details(pid: u32) -> RawProcessDetails {
        if pid == 0 || pid == 4 {
            return RawProcessDetails {
                pid,
                exists: true,
                creation_time_100ns: Some(0),
                exe_path: None,
                command_line: None,
                command_line_status: FieldAvailability::PermissionDenied,
                file_version: None,
                file_description: None,
                product_name: None,
                company_name: None,
                signature_status: SignatureStatus::Unavailable,
                window_count: 0,
                is_elevated: Some(true),
            };
        }

        // SAFETY: Limited read-only OpenProcess.
        let handle =
            HandleGuard(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid) });
        if !handle.is_valid() {
            // Check whether PID still exists in snapshot.
            let mut dummy_cache = HashMap::new();
            let exists = enumerate_processes(&mut dummy_cache)
                .into_iter()
                .any(|p| p.pid == pid);
            return RawProcessDetails {
                pid,
                exists,
                creation_time_100ns: None,
                exe_path: None,
                command_line: None,
                command_line_status: if exists {
                    FieldAvailability::PermissionDenied
                } else {
                    FieldAvailability::Exited
                },
                file_version: None,
                file_description: None,
                product_name: None,
                company_name: None,
                signature_status: SignatureStatus::Unavailable,
                window_count: 0,
                is_elevated: None,
            };
        }

        let mut create_ft = FILETIME {
            dwLowDateTime: 0,
            dwHighDateTime: 0,
        };
        let mut exit_ft = create_ft;
        let mut kernel_ft = create_ft;
        let mut user_ft = create_ft;
        // SAFETY: Valid handle and stack FILETIME pointers.
        let creation_time_100ns = if unsafe {
            GetProcessTimes(
                handle.0,
                &mut create_ft,
                &mut exit_ft,
                &mut kernel_ft,
                &mut user_ft,
            )
        } != 0
        {
            Some(filetime_to_u64(create_ft))
        } else {
            None
        };

        let exe_path = query_process_image_path(handle.0);
        let (command_line, command_line_status) = query_process_command_line(handle.0);
        let (file_version, file_description, product_name, company_name) = match &exe_path {
            Some(path) => query_file_version_strings(path),
            None => (None, None, None, None),
        };
        let signature_status = match &exe_path {
            Some(path) => verify_authenticode_signature(path),
            None => SignatureStatus::Unavailable,
        };
        let is_elevated = query_token_elevation(handle.0);

        let mut win_data = EnumWindowsData {
            target_pid: pid,
            hwnds: Vec::new(),
        };
        // SAFETY: Synchronous EnumWindows over stack-allocated `EnumWindowsData`.
        unsafe {
            EnumWindows(
                Some(collect_pid_windows_cb),
                (&mut win_data as *mut EnumWindowsData) as LPARAM,
            );
        }

        RawProcessDetails {
            pid,
            exists: true,
            creation_time_100ns,
            exe_path,
            command_line,
            command_line_status,
            file_version,
            file_description,
            product_name,
            company_name,
            signature_status,
            window_count: win_data.hwnds.len(),
            is_elevated,
        }
    }

    pub enum WinControlOutcome {
        Signaled { windows_signaled: usize },
        Terminated,
        NotFound,
        IdentityMismatch,
        PermissionDenied,
        NoCloseWindow,
        Failed(String),
    }

    fn verify_handle_identity(handle: HANDLE, expected_creation_time: Option<u64>) -> bool {
        let Some(expected) = expected_creation_time else {
            return true;
        };
        let mut create_ft = FILETIME {
            dwLowDateTime: 0,
            dwHighDateTime: 0,
        };
        let mut exit_ft = create_ft;
        let mut kernel_ft = create_ft;
        let mut user_ft = create_ft;
        // SAFETY: Valid handle and stack FILETIME pointers.
        if unsafe {
            GetProcessTimes(
                handle,
                &mut create_ft,
                &mut exit_ft,
                &mut kernel_ft,
                &mut user_ft,
            )
        } == 0
        {
            return false;
        }
        filetime_to_u64(create_ft) == expected
    }

    pub fn request_graceful_close(
        pid: u32,
        expected_creation_time: Option<u64>,
    ) -> WinControlOutcome {
        // SAFETY: Open process for identity verification before enumerating/signaling windows.
        let query =
            HandleGuard(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid) });
        if !query.is_valid() {
            // SAFETY: Read GetLastError immediately after failure.
            let err = unsafe { GetLastError() };
            return if err == ERROR_ACCESS_DENIED {
                WinControlOutcome::PermissionDenied
            } else {
                WinControlOutcome::NotFound
            };
        }
        if !verify_handle_identity(query.0, expected_creation_time) {
            return WinControlOutcome::IdentityMismatch;
        }

        let mut win_data = EnumWindowsData {
            target_pid: pid,
            hwnds: Vec::new(),
        };
        // SAFETY: Synchronous EnumWindows over stack-allocated `EnumWindowsData`.
        unsafe {
            EnumWindows(
                Some(collect_pid_windows_cb),
                (&mut win_data as *mut EnumWindowsData) as LPARAM,
            );
        }
        if win_data.hwnds.is_empty() {
            return WinControlOutcome::NoCloseWindow;
        }

        let mut signaled = 0usize;
        for hwnd in win_data.hwnds {
            // SAFETY: `hwnd` was collected for the verified PID during EnumWindows.
            if unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0) } != 0 {
                signaled += 1;
            }
        }
        if signaled == 0 {
            WinControlOutcome::NoCloseWindow
        } else {
            WinControlOutcome::Signaled {
                windows_signaled: signaled,
            }
        }
    }

    pub fn terminate_verified_process(
        pid: u32,
        expected_creation_time: Option<u64>,
    ) -> WinControlOutcome {
        // SAFETY: Open with PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION for atomic identity check.
        let handle = HandleGuard(unsafe {
            OpenProcess(
                PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION,
                FALSE,
                pid,
            )
        });
        if !handle.is_valid() {
            // SAFETY: Read GetLastError immediately after failure.
            let err = unsafe { GetLastError() };
            return if err == ERROR_ACCESS_DENIED {
                WinControlOutcome::PermissionDenied
            } else {
                WinControlOutcome::NotFound
            };
        }
        if !verify_handle_identity(handle.0, expected_creation_time) {
            return WinControlOutcome::IdentityMismatch;
        }
        // SAFETY: Target PID + creation timestamp verified on the open process handle.
        if unsafe { TerminateProcess(handle.0, 1) } == 0 {
            // SAFETY: Read GetLastError immediately after failure.
            let err = unsafe { GetLastError() };
            if err == ERROR_ACCESS_DENIED {
                WinControlOutcome::PermissionDenied
            } else {
                WinControlOutcome::Failed(format!("Win32 error {err}"))
            }
        } else {
            WinControlOutcome::Terminated
        }
    }

    pub fn current_pid() -> u32 {
        // SAFETY: GetCurrentProcessId is always safe.
        unsafe { GetCurrentProcessId() }
    }

    pub fn is_self_elevated() -> bool {
        let pid = current_pid();
        // SAFETY: Query own process token elevation.
        let handle =
            HandleGuard(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid) });
        if !handle.is_valid() {
            return false;
        }
        query_token_elevation(handle.0).unwrap_or(false)
    }

    pub fn open_file_location(path_str: &str) -> Result<(), String> {
        let path = Path::new(path_str);
        if !path.is_absolute() || !path.exists() {
            return Err("Executable file path does not exist.".to_string());
        }
        let canonical = path.canonicalize().map_err(|e| e.to_string())?;
        let display_path = canonical.to_string_lossy();
        let cleaned = display_path
            .strip_prefix("\\\\?\\")
            .unwrap_or(&display_path);
        let verb = to_wide_null("open");
        let file = to_wide_null("explorer.exe");
        let args = to_wide_null(&format!("/select,\"{cleaned}\""));

        // SAFETY: Invokes Windows Explorer directly with canonical `/select,"<path>"` argument.
        let res = unsafe {
            ShellExecuteW(
                ptr::null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                args.as_ptr(),
                ptr::null(),
                SW_SHOWNORMAL,
            )
        };
        if (res as isize) <= 32 {
            Err("Windows Explorer failed to reveal the file location.".to_string())
        } else {
            Ok(())
        }
    }

    #[allow(dead_code)]
    const _CHECK_BUF: u32 = ERROR_INSUFFICIENT_BUFFER + MAX_PATH;
}

#[cfg(not(target_os = "windows"))]
mod win_impl {
    use super::*;

    pub enum WinControlOutcome {
        Signaled { windows_signaled: usize },
        Terminated,
        NotFound,
        IdentityMismatch,
        PermissionDenied,
        NoCloseWindow,
        Failed(String),
    }

    pub fn system_cpu_sample() -> Option<SystemTimeSample> {
        None
    }

    pub fn enumerate_processes(
        _user_cache: &mut HashMap<(u32, u64), String>,
    ) -> Vec<RawProcessRecord> {
        Vec::new()
    }

    pub fn collect_process_details(pid: u32) -> RawProcessDetails {
        RawProcessDetails {
            pid,
            exists: false,
            creation_time_100ns: None,
            exe_path: None,
            command_line: None,
            command_line_status: FieldAvailability::Unavailable,
            file_version: None,
            file_description: None,
            product_name: None,
            company_name: None,
            signature_status: SignatureStatus::Unavailable,
            window_count: 0,
            is_elevated: None,
        }
    }

    pub fn request_graceful_close(
        _pid: u32,
        _expected_creation_time: Option<u64>,
    ) -> WinControlOutcome {
        WinControlOutcome::Failed("Windows only".to_string())
    }

    pub fn terminate_verified_process(
        _pid: u32,
        _expected_creation_time: Option<u64>,
    ) -> WinControlOutcome {
        WinControlOutcome::Failed("Windows only".to_string())
    }

    pub fn current_pid() -> u32 {
        std::process::id()
    }

    pub fn is_self_elevated() -> bool {
        false
    }

    pub fn open_file_location(_path_str: &str) -> Result<(), String> {
        Err("Windows only".to_string())
    }
}

pub use win_impl::*;
