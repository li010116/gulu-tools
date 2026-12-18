use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::platform::windows::frp_credentials::protect_service_directory;
use crate::platform::windows::services::{WindowsServiceStartType, WindowsServiceState};

const SERVICE_PREFIX: &str = "DesktopToolsFrp_";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpServiceManifest {
    pub service_id: String,
    pub service_name: String,
    pub display_name: String,
    pub profile_id: String,
    pub profile_name: String,
    pub frpc_version: String,
    pub binary_sha256: String,
    pub start_type: String,
    pub account_name: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpServiceStatusDto {
    pub service_id: String,
    pub service_name: String,
    pub installed: bool,
    pub state: WindowsServiceState,
    pub start_type: WindowsServiceStartType,
    pub pid: Option<u32>,
    pub account_name: Option<String>,
    pub binary_path: Option<String>,
    pub service_dir: String,
    pub last_error: Option<String>,
    pub access_denied: bool,
}

pub fn validate_service_id(id: &str) -> AppResult<()> {
    let ok = !id.is_empty()
        && id.len() <= 48
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    if !ok {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.invalidServiceId"));
    }
    Ok(())
}

pub fn service_name_for_id(service_id: &str) -> String {
    format!("{SERVICE_PREFIX}{service_id}")
}

pub fn program_data_service_root() -> PathBuf {
    let base = std::env::var_os("ProgramData")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"));
    base.join("DesktopTools").join("frp-services")
}

pub fn service_dir_for_id(service_id: &str) -> PathBuf {
    program_data_service_root().join(service_id)
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn query_frp_service_status(service_id: &str) -> AppResult<FrpServiceStatusDto> {
    validate_service_id(service_id)?;
    let svc_name = service_name_for_id(service_id);
    let svc_dir = service_dir_for_id(service_id);

    #[cfg(target_os = "windows")]
    {
        use windows_service::service::{
            ServiceAccess, ServiceStartType as WsStartType, ServiceState as WsState,
        };
        use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};

        let manager =
            match ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT) {
                Ok(m) => m,
                Err(_) => {
                    return Ok(FrpServiceStatusDto {
                        service_id: service_id.to_string(),
                        service_name: svc_name,
                        installed: false,
                        state: WindowsServiceState::Unknown,
                        start_type: WindowsServiceStartType::Unavailable,
                        pid: None,
                        account_name: None,
                        binary_path: None,
                        service_dir: svc_dir.to_string_lossy().into_owned(),
                        last_error: Some("frp:errors.scmConnectFailed".to_string()),
                        access_denied: true,
                    });
                }
            };

        let service = match manager.open_service(
            &svc_name,
            ServiceAccess::QUERY_STATUS | ServiceAccess::QUERY_CONFIG,
        ) {
            Ok(s) => s,
            Err(windows_service::Error::Winapi(err)) if err.raw_os_error() == Some(1060) => {
                // ERROR_SERVICE_DOES_NOT_EXIST
                return Ok(FrpServiceStatusDto {
                    service_id: service_id.to_string(),
                    service_name: svc_name,
                    installed: false,
                    state: WindowsServiceState::Stopped,
                    start_type: WindowsServiceStartType::Unavailable,
                    pid: None,
                    account_name: None,
                    binary_path: None,
                    service_dir: svc_dir.to_string_lossy().into_owned(),
                    last_error: None,
                    access_denied: false,
                });
            }
            Err(windows_service::Error::Winapi(err)) if err.raw_os_error() == Some(5) => {
                return Ok(FrpServiceStatusDto {
                    service_id: service_id.to_string(),
                    service_name: svc_name,
                    installed: true,
                    state: WindowsServiceState::Unknown,
                    start_type: WindowsServiceStartType::Unavailable,
                    pid: None,
                    account_name: None,
                    binary_path: None,
                    service_dir: svc_dir.to_string_lossy().into_owned(),
                    last_error: Some("errors:codes.PERMISSION_DENIED".to_string()),
                    access_denied: true,
                });
            }
            Err(e) => {
                return Ok(FrpServiceStatusDto {
                    service_id: service_id.to_string(),
                    service_name: svc_name,
                    installed: false,
                    state: WindowsServiceState::Unknown,
                    start_type: WindowsServiceStartType::Unavailable,
                    pid: None,
                    account_name: None,
                    binary_path: None,
                    service_dir: svc_dir.to_string_lossy().into_owned(),
                    last_error: Some(e.to_string()),
                    access_denied: false,
                });
            }
        };

        let status = service.query_status().ok();
        let config = service.query_config().ok();

        let mapped_state = match status.as_ref().map(|s| s.current_state) {
            Some(WsState::Running) => WindowsServiceState::Running,
            Some(WsState::Stopped) => WindowsServiceState::Stopped,
            Some(WsState::StartPending) => WindowsServiceState::StartPending,
            Some(WsState::StopPending) => WindowsServiceState::StopPending,
            Some(WsState::Paused) => WindowsServiceState::Paused,
            Some(WsState::PausePending) => WindowsServiceState::PausePending,
            Some(WsState::ContinuePending) => WindowsServiceState::ContinuePending,
            None => WindowsServiceState::Unknown,
        };
        let mapped_start = match config.as_ref().map(|c| c.start_type) {
            Some(WsStartType::AutoStart) => WindowsServiceStartType::Automatic,
            Some(WsStartType::OnDemand) => WindowsServiceStartType::Manual,
            Some(WsStartType::Disabled) => WindowsServiceStartType::Disabled,
            Some(WsStartType::BootStart) => WindowsServiceStartType::Boot,
            Some(WsStartType::SystemStart) => WindowsServiceStartType::System,
            None => WindowsServiceStartType::Unavailable,
        };

        Ok(FrpServiceStatusDto {
            service_id: service_id.to_string(),
            service_name: svc_name,
            installed: true,
            state: mapped_state,
            start_type: mapped_start,
            pid: status.and_then(|s| s.process_id),
            account_name: config
                .as_ref()
                .and_then(|c| c.account_name.as_ref())
                .map(|s| s.to_string_lossy().into_owned()),
            binary_path: config
                .as_ref()
                .map(|c| c.executable_path.to_string_lossy().into_owned()),
            service_dir: svc_dir.to_string_lossy().into_owned(),
            last_error: None,
            access_denied: false,
        })
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(FrpServiceStatusDto {
            service_id: service_id.to_string(),
            service_name: svc_name,
            installed: false,
            state: WindowsServiceState::Unknown,
            start_type: WindowsServiceStartType::Unavailable,
            pid: None,
            account_name: None,
            binary_path: None,
            service_dir: svc_dir.to_string_lossy().into_owned(),
            last_error: None,
            access_denied: false,
        })
    }
}

/// Runs an elevated helper (`--frp-service-ctl ...`) via Windows UAC (`ShellExecuteExW` with `runas`).
/// Never invokes `cmd.exe` or PowerShell.
pub fn run_elevated_service_ctl(args: &[String]) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_CANCELLED};
        use windows_sys::Win32::System::Threading::{
            GetExitCodeProcess, WaitForSingleObject, INFINITE,
        };
        use windows_sys::Win32::UI::Shell::{
            ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

        let exe = std::env::current_exe().map_err(|e| AppError::internal().with_source(e))?;
        let verb_w: Vec<u16> = OsStr::new("runas")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let file_w: Vec<u16> = exe
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let joined_args = args
            .iter()
            .map(|a| {
                if a.contains(' ') || a.contains('"') {
                    format!("\"{}\"", a.replace('"', "\\\""))
                } else {
                    a.clone()
                }
            })
            .collect::<Vec<_>>()
            .join(" ");
        let params_w: Vec<u16> = OsStr::new(&joined_args)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
        info.cbSize = u32::try_from(std::mem::size_of::<SHELLEXECUTEINFOW>()).unwrap_or(112);
        info.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC;
        info.lpVerb = verb_w.as_ptr();
        info.lpFile = file_w.as_ptr();
        info.lpParameters = params_w.as_ptr();
        info.nShow = SW_HIDE;

        // Safety: all strings stay alive for the synchronous `ShellExecuteExW` call.
        let ok = unsafe { ShellExecuteExW(&mut info) };
        if ok == 0 {
            // Safety: retrieves thread-local Win32 error code immediately after `ShellExecuteExW`.
            let err = unsafe { GetLastError() };
            if err == ERROR_CANCELLED {
                return Err(
                    AppError::new(ErrorCode::Cancelled).with_message_key("frp:errors.uacCancelled")
                );
            }
            return Err(AppError::new(ErrorCode::PermissionDenied)
                .with_message_key("frp:errors.elevationFailed"));
        }

        if info.hProcess.is_null() {
            return Err(AppError::internal());
        }

        // Safety: `info.hProcess` is a valid process handle owned by us until `CloseHandle`.
        unsafe {
            WaitForSingleObject(info.hProcess, INFINITE);
        }
        let mut exit_code: u32 = 1;
        // Safety: `info.hProcess` is still open.
        unsafe {
            GetExitCodeProcess(info.hProcess, &mut exit_code);
            CloseHandle(info.hProcess);
        }

        if exit_code != 0 {
            return Err(AppError::new(ErrorCode::InternalError)
                .with_message_key("frp:errors.serviceControlFailed")
                .with_params(serde_json::json!({ "exitCode": exit_code })));
        }
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = args;
        Err(AppError::new(ErrorCode::NotSupported))
    }
}

/// Checks early process CLI arguments for `--frp-service` (SCM dispatcher) or `--frp-service-ctl`
/// (elevated UAC helper). Returns `Some(exit_code)` when handled so GUI startup does not run.
pub fn maybe_handle_frp_service_cli() -> Option<i32> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--frp-service") {
        let service_id = args
            .iter()
            .find_map(|a| a.strip_prefix("--service-id="))
            .unwrap_or("")
            .to_string();
        if validate_service_id(&service_id).is_err() {
            return Some(2);
        }
        return Some(run_scm_service_host(&service_id));
    }

    if let Some(pos) = args.iter().position(|a| a == "--frp-service-ctl") {
        let action = args.get(pos + 1).map(String::as_str).unwrap_or("");
        let service_id = args
            .iter()
            .find_map(|a| a.strip_prefix("--service-id="))
            .unwrap_or("");
        let staging_dir = args
            .iter()
            .find_map(|a| a.strip_prefix("--staging-dir="))
            .map(PathBuf::from);
        let start_type = args
            .iter()
            .find_map(|a| a.strip_prefix("--start-type="))
            .unwrap_or("auto");
        let expected_sha256 = args
            .iter()
            .find_map(|a| a.strip_prefix("--expected-sha256="))
            .unwrap_or("");

        let res = execute_elevated_ctl_action(
            action,
            service_id,
            staging_dir.as_deref(),
            start_type,
            expected_sha256,
        );
        return Some(if res.is_ok() { 0 } else { 1 });
    }

    None
}

fn execute_elevated_ctl_action(
    action: &str,
    service_id: &str,
    staging_dir: Option<&Path>,
    start_type: &str,
    expected_sha256: &str,
) -> AppResult<()> {
    validate_service_id(service_id)?;

    #[cfg(target_os = "windows")]
    {
        use sha2::{Digest, Sha256};
        use windows_service::service::{
            ServiceAccess, ServiceErrorControl, ServiceInfo, ServiceStartType, ServiceType,
        };
        use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};

        let svc_name = service_name_for_id(service_id);
        let svc_dir = service_dir_for_id(service_id);

        match action {
            "install" => {
                let staging =
                    staging_dir.ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
                let staged_bin = staging.join("frpc.exe");
                let staged_cfg = staging.join("frpc.toml");
                let staged_manifest = staging.join("manifest.json");
                if !staged_bin.is_file() || !staged_cfg.is_file() || !staged_manifest.is_file() {
                    return Err(AppError::new(ErrorCode::NotFound));
                }

                // Verify staged frpc.exe SHA256 against expected hash supplied by parent.
                let bin_bytes =
                    std::fs::read(&staged_bin).map_err(|e| AppError::internal().with_source(e))?;
                let mut hasher = Sha256::new();
                hasher.update(&bin_bytes);
                let actual_hash = format!("{:x}", hasher.finalize());
                if !expected_sha256.is_empty()
                    && actual_hash != expected_sha256.to_ascii_lowercase()
                {
                    return Err(AppError::new(ErrorCode::InvalidArgument)
                        .with_message_key("frp:errors.hashMismatch"));
                }

                let manifest_str = std::fs::read_to_string(&staged_manifest)
                    .map_err(|e| AppError::internal().with_source(e))?;
                let manifest: FrpServiceManifest = serde_json::from_str(&manifest_str)
                    .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;

                let logs_dir = svc_dir.join("logs");
                std::fs::create_dir_all(&logs_dir)
                    .map_err(|e| AppError::internal().with_source(e))?;

                std::fs::copy(&staged_bin, svc_dir.join("frpc.exe"))
                    .map_err(|e| AppError::internal().with_source(e))?;
                std::fs::copy(&staged_cfg, svc_dir.join("frpc.toml"))
                    .map_err(|e| AppError::internal().with_source(e))?;
                std::fs::copy(&staged_manifest, svc_dir.join("manifest.json"))
                    .map_err(|e| AppError::internal().with_source(e))?;

                // Lock down service directory against low-privilege modification while allowing
                // `NT AUTHORITY\LocalService` read/execute on configs and write on `logs`.
                protect_service_directory(&svc_dir, false)?;
                protect_service_directory(&logs_dir, true)?;

                let current_exe =
                    std::env::current_exe().map_err(|e| AppError::internal().with_source(e))?;
                let ws_start = match start_type {
                    "manual" | "demand" => ServiceStartType::OnDemand,
                    "disabled" => ServiceStartType::Disabled,
                    _ => ServiceStartType::AutoStart,
                };

                let manager = ServiceManager::local_computer(
                    None::<&str>,
                    ServiceManagerAccess::CONNECT | ServiceManagerAccess::CREATE_SERVICE,
                )
                .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;

                let service_info = ServiceInfo {
                    name: OsString::from(&svc_name),
                    display_name: OsString::from(&manifest.display_name),
                    service_type: ServiceType::OWN_PROCESS,
                    start_type: ws_start,
                    error_control: ServiceErrorControl::Normal,
                    executable_path: current_exe,
                    launch_arguments: vec![
                        OsString::from("--frp-service"),
                        OsString::from(format!("--service-id={service_id}")),
                    ],
                    dependencies: vec![],
                    account_name: Some(OsString::from(r"NT AUTHORITY\LocalService")),
                    account_password: None,
                };

                // Replace existing definition if already present, otherwise create.
                let service = match manager.open_service(
                    &svc_name,
                    ServiceAccess::CHANGE_CONFIG | ServiceAccess::START,
                ) {
                    Ok(existing) => {
                        existing.change_config(&service_info).map_err(|e| {
                            AppError::new(ErrorCode::PermissionDenied).with_source(e)
                        })?;
                        existing
                    }
                    Err(_) => manager
                        .create_service(
                            &service_info,
                            ServiceAccess::CHANGE_CONFIG | ServiceAccess::START,
                        )
                        .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?,
                };

                let _ = service.set_description(format!(
                    "Desktop Tools managed FRPC profile '{}' ({})",
                    manifest.profile_name, manifest.profile_id
                ));
                Ok(())
            }
            "start" => {
                let manager =
                    ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)
                        .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;
                let service = manager
                    .open_service(&svc_name, ServiceAccess::START)
                    .map_err(|e| AppError::new(ErrorCode::NotFound).with_source(e))?;
                service
                    .start(&[OsString::new()][0..0])
                    .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))?;
                Ok(())
            }
            "stop" => {
                let manager =
                    ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)
                        .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;
                let service = manager
                    .open_service(&svc_name, ServiceAccess::STOP)
                    .map_err(|e| AppError::new(ErrorCode::NotFound).with_source(e))?;
                let _ = service.stop();
                Ok(())
            }
            "restart" => {
                let manager =
                    ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)
                        .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;
                let service = manager
                    .open_service(
                        &svc_name,
                        ServiceAccess::STOP | ServiceAccess::START | ServiceAccess::QUERY_STATUS,
                    )
                    .map_err(|e| AppError::new(ErrorCode::NotFound).with_source(e))?;
                let _ = service.stop();
                for _ in 0..25 {
                    if let Ok(st) = service.query_status() {
                        if st.current_state == windows_service::service::ServiceState::Stopped {
                            break;
                        }
                    }
                    std::thread::sleep(Duration::from_millis(200));
                }
                service
                    .start(&[OsString::new()][0..0])
                    .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))?;
                Ok(())
            }
            "set-start-type" => {
                let manager =
                    ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)
                        .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;
                let service = manager
                    .open_service(
                        &svc_name,
                        ServiceAccess::QUERY_CONFIG | ServiceAccess::CHANGE_CONFIG,
                    )
                    .map_err(|e| AppError::new(ErrorCode::NotFound).with_source(e))?;
                let cfg = service
                    .query_config()
                    .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))?;
                let ws_start = match start_type {
                    "manual" | "demand" => ServiceStartType::OnDemand,
                    "disabled" => ServiceStartType::Disabled,
                    _ => ServiceStartType::AutoStart,
                };
                let next_info = ServiceInfo {
                    name: OsString::from(&svc_name),
                    display_name: cfg.display_name,
                    service_type: cfg.service_type,
                    start_type: ws_start,
                    error_control: cfg.error_control,
                    executable_path: cfg.executable_path,
                    launch_arguments: vec![],
                    dependencies: cfg.dependencies,
                    account_name: cfg.account_name,
                    account_password: None,
                };
                service
                    .change_config(&next_info)
                    .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;
                Ok(())
            }
            "uninstall" => {
                let manager =
                    ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)
                        .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;
                if let Ok(service) = manager.open_service(
                    &svc_name,
                    ServiceAccess::STOP | ServiceAccess::DELETE | ServiceAccess::QUERY_STATUS,
                ) {
                    let _ = service.stop();
                    for _ in 0..20 {
                        if let Ok(st) = service.query_status() {
                            if st.current_state == windows_service::service::ServiceState::Stopped {
                                break;
                            }
                        }
                        std::thread::sleep(Duration::from_millis(200));
                    }
                    let _ = service.delete();
                }
                if svc_dir.exists() {
                    let _ = std::fs::remove_dir_all(&svc_dir);
                }
                Ok(())
            }
            _ => Err(AppError::new(ErrorCode::InvalidArgument)),
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (action, staging_dir, start_type, expected_sha256);
        Err(AppError::new(ErrorCode::NotSupported))
    }
}

#[cfg(target_os = "windows")]
fn run_scm_service_host(service_id: &str) -> i32 {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;
    use windows_service::service::{
        ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus,
        ServiceType,
    };
    use windows_service::service_control_handler::{self, ServiceControlHandlerResult};
    use windows_service::service_dispatcher;

    static ACTIVE_SERVICE_ID: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
    if let Ok(mut g) = ACTIVE_SERVICE_ID.lock() {
        *g = Some(service_id.to_string());
    }

    extern "system" fn scm_entry(_args: u32, _raw_args: *mut *mut u16) {
        let svc_id = ACTIVE_SERVICE_ID
            .lock()
            .ok()
            .and_then(|g| g.clone())
            .unwrap_or_default();
        if validate_service_id(&svc_id).is_err() {
            return;
        }
        let svc_name = service_name_for_id(&svc_id);
        let svc_dir = service_dir_for_id(&svc_id);
        let stop_flag = Arc::new(AtomicBool::new(false));
        let stop_clone = Arc::clone(&stop_flag);

        let status_handle =
            match service_control_handler::register(&svc_name, move |control| match control {
                ServiceControl::Stop | ServiceControl::Shutdown => {
                    stop_clone.store(true, Ordering::SeqCst);
                    ServiceControlHandlerResult::NoError
                }
                ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
                _ => ServiceControlHandlerResult::NotImplemented,
            }) {
                Ok(h) => h,
                Err(_) => return,
            };

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: ServiceState::StartPending,
            controls_accepted: ServiceControlAccept::empty(),
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 1,
            wait_hint: Duration::from_secs(5),
            process_id: None,
        });

        let bin_path = svc_dir.join("frpc.exe");
        let cfg_path = svc_dir.join("frpc.toml");
        if !bin_path.is_file() || !cfg_path.is_file() {
            let _ = status_handle.set_service_status(ServiceStatus {
                service_type: ServiceType::OWN_PROCESS,
                current_state: ServiceState::Stopped,
                controls_accepted: ServiceControlAccept::empty(),
                exit_code: ServiceExitCode::ServiceSpecific(2),
                checkpoint: 0,
                wait_hint: Duration::default(),
                process_id: None,
            });
            return;
        }

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: ServiceState::Running,
            controls_accepted: ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN,
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });

        // Supervise FRPC child process inside protected service folder until SCM stop.
        while !stop_flag.load(Ordering::SeqCst) {
            let mut cmd = std::process::Command::new(&bin_path);
            cmd.arg("-c").arg(&cfg_path).current_dir(&svc_dir);

            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
            }

            if let Ok(mut child) = cmd.spawn() {
                let mut wait_ms = 0u64;
                while !stop_flag.load(Ordering::SeqCst) {
                    match child.try_wait() {
                        Ok(Some(_)) => break,
                        Ok(None) => {
                            std::thread::sleep(Duration::from_millis(250));
                            wait_ms = wait_ms.saturating_add(250);
                        }
                        Err(_) => break,
                    }
                }
                if stop_flag.load(Ordering::SeqCst) {
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
                let backoff = if wait_ms > 30_000 { 2 } else { 5 };
                for _ in 0..(backoff * 4) {
                    if stop_flag.load(Ordering::SeqCst) {
                        break;
                    }
                    std::thread::sleep(Duration::from_millis(250));
                }
            } else {
                for _ in 0..20 {
                    if stop_flag.load(Ordering::SeqCst) {
                        break;
                    }
                    std::thread::sleep(Duration::from_millis(250));
                }
            }
        }

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: ServiceState::Stopped,
            controls_accepted: ServiceControlAccept::empty(),
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });
    }

    let svc_name = service_name_for_id(service_id);
    if service_dispatcher::start(&svc_name, scm_entry).is_ok() {
        0
    } else {
        1
    }
}

#[cfg(not(target_os = "windows"))]
fn run_scm_service_host(_service_id: &str) -> i32 {
    1
}

pub fn new_service_manifest(
    service_id: &str,
    profile_id: &str,
    profile_name: &str,
    frpc_version: &str,
    binary_sha256: &str,
    start_type: &str,
) -> FrpServiceManifest {
    FrpServiceManifest {
        service_id: service_id.to_string(),
        service_name: service_name_for_id(service_id),
        display_name: format!("Desktop Tools FRP ({profile_name})"),
        profile_id: profile_id.to_string(),
        profile_name: profile_name.to_string(),
        frpc_version: frpc_version.to_string(),
        binary_sha256: binary_sha256.to_string(),
        start_type: start_type.to_string(),
        account_name: r"NT AUTHORITY\LocalService".to_string(),
        created_at_ms: now_ms(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_service_identifiers_strictly() {
        assert!(validate_service_id("prod_nas-01").is_ok());
        assert!(validate_service_id("").is_err());
        assert!(validate_service_id("..\\bad").is_err());
        assert!(validate_service_id("bad;cmd").is_err());
    }
}
