use tauri::{AppHandle, State};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::settings::SettingsManagerState;

use super::dto::{
    PortDiagnosticsReportDto, PortLookupResultDto, PortReleaseRequest, PortReleaseResultDto,
    ProcessActionResultDto, ProcessControlRequest, ProcessDetailsDto, ProcessExportRequest,
    ProcessExportResultDto, ProcessOperationLogDto, ProcessSnapshotDto, ProcessTreeNodeDto,
    ServiceControlResultDto, WindowsServiceDetailsDto,
};
use super::service::ProcessModuleState;

fn read_retention_days(settings: &State<'_, SettingsManagerState>) -> u32 {
    settings
        .snapshot(None)
        .ok()
        .and_then(|snap| {
            snap.module_settings
                .get("process")
                .and_then(|v| v.get("historyRetentionDays"))
                .and_then(|v| v.as_u64())
        })
        .map(|d| (d as u32).clamp(1, 365))
        .unwrap_or(14)
}

#[tauri::command]
pub async fn process_get_snapshot(
    state: State<'_, ProcessModuleState>,
) -> AppResult<ProcessSnapshotDto> {
    Ok(state.get_snapshot())
}

#[tauri::command]
pub async fn process_get_tree(
    state: State<'_, ProcessModuleState>,
) -> AppResult<Vec<ProcessTreeNodeDto>> {
    Ok(state.get_tree())
}

#[tauri::command]
pub async fn process_get_details(
    pid: u32,
    state: State<'_, ProcessModuleState>,
) -> AppResult<ProcessDetailsDto> {
    Ok(state.get_details(pid))
}

#[tauri::command]
pub async fn process_get_icon(
    exe_path: String,
    state: State<'_, ProcessModuleState>,
) -> AppResult<Option<String>> {
    if exe_path.trim().is_empty() || exe_path.len() > 1024 {
        return Ok(None);
    }
    Ok(state.get_icon(&exe_path))
}

#[tauri::command]
pub async fn process_open_file_location(
    exe_path: String,
    state: State<'_, ProcessModuleState>,
) -> AppResult<()> {
    if exe_path.trim().is_empty() || exe_path.len() > 1024 {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("process:errors.invalidPath"));
    }
    state.open_location(&exe_path)
}

#[tauri::command]
pub async fn process_request_close(
    app: AppHandle,
    request: ProcessControlRequest,
    state: State<'_, ProcessModuleState>,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<ProcessActionResultDto> {
    Ok(state.request_close(&app, &request, read_retention_days(&settings)))
}

#[tauri::command]
pub async fn process_terminate(
    app: AppHandle,
    request: ProcessControlRequest,
    state: State<'_, ProcessModuleState>,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<ProcessActionResultDto> {
    Ok(state.terminate_single(&app, &request, read_retention_days(&settings)))
}

#[tauri::command]
pub async fn process_terminate_tree(
    app: AppHandle,
    request: ProcessControlRequest,
    state: State<'_, ProcessModuleState>,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<ProcessActionResultDto> {
    Ok(state.terminate_tree(&app, &request, read_retention_days(&settings)))
}

#[tauri::command]
pub async fn port_lookup(
    query: String,
    state: State<'_, ProcessModuleState>,
) -> AppResult<PortLookupResultDto> {
    if query.len() > 256 {
        return Err(
            AppError::new(ErrorCode::InvalidArgument).with_message_key("process:errors.emptyQuery")
        );
    }
    state.lookup_ports(&query)
}

#[tauri::command]
pub async fn port_diagnose(
    port: u16,
    state: State<'_, ProcessModuleState>,
) -> AppResult<PortDiagnosticsReportDto> {
    Ok(state.diagnose_port(port))
}

#[tauri::command]
pub async fn port_release(
    app: AppHandle,
    request: PortReleaseRequest,
    state: State<'_, ProcessModuleState>,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<PortReleaseResultDto> {
    Ok(state.release_port(&app, &request, read_retention_days(&settings)))
}

#[tauri::command]
pub async fn service_get_details(
    service_name: String,
    state: State<'_, ProcessModuleState>,
) -> AppResult<WindowsServiceDetailsDto> {
    if service_name.trim().is_empty() || service_name.len() > 256 {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("process:errors.serviceNotFound"));
    }
    state.get_service_details(&service_name)
}

#[tauri::command]
pub async fn service_start(
    app: AppHandle,
    service_name: String,
    state: State<'_, ProcessModuleState>,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<ServiceControlResultDto> {
    if service_name.trim().is_empty() || service_name.len() > 256 {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("process:errors.serviceNotFound"));
    }
    Ok(state.control_service(&app, &service_name, true, read_retention_days(&settings)))
}

#[tauri::command]
pub async fn service_stop(
    app: AppHandle,
    service_name: String,
    state: State<'_, ProcessModuleState>,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<ServiceControlResultDto> {
    if service_name.trim().is_empty() || service_name.len() > 256 {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("process:errors.serviceNotFound"));
    }
    Ok(state.control_service(&app, &service_name, false, read_retention_days(&settings)))
}

#[tauri::command]
pub async fn process_list_operations(
    app: AppHandle,
    state: State<'_, ProcessModuleState>,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<Vec<ProcessOperationLogDto>> {
    Ok(state.list_operations(&app, read_retention_days(&settings)))
}

#[tauri::command]
pub async fn process_clear_operations(
    app: AppHandle,
    state: State<'_, ProcessModuleState>,
) -> AppResult<()> {
    state.clear_operations(&app);
    Ok(())
}

#[tauri::command]
pub async fn process_export_data(
    app: AppHandle,
    request: ProcessExportRequest,
    state: State<'_, ProcessModuleState>,
    settings: State<'_, SettingsManagerState>,
) -> AppResult<ProcessExportResultDto> {
    state.export_snapshot(&app, &request, read_retention_days(&settings))
}
