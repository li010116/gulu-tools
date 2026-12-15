use tauri::{AppHandle, Manager, State};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::window::WindowManagerState;
use crate::platform::windows::monitor_diagnostics::{
    DnsLookupResult, PingSummaryResult, TcpCheckResult, TracerouteResult,
};
use crate::platform::windows::monitor_network::RouteEntryInfo;
use crate::storage::database::{
    AlertHistoryEventDto, HistoryDbStats, HistorySeriesResponse, QualityTargetDto, StoredAlertRule,
    TrafficSummaryResponse,
};

use super::models::{
    AlertRuleRuntimeDto, DnsLookupRequestDto, MonitorExportRequestDto, MonitorExportResultDto,
    MonitorPerformanceTelemetryDto, MonitorSampleDto, MonitorStaticInfoDto,
    MonitorSubscriptionConfigDto, NetworkRouteOverviewDto, PingRequestDto, QualityTargetStatusDto,
    TcpCheckRequestDto, TracerouteRequestDto,
};
use super::service::MonitorModuleState;

#[tauri::command]
pub fn monitor_get_static_info(
    state: State<'_, MonitorModuleState>,
) -> AppResult<MonitorStaticInfoDto> {
    state.get_static_info()
}

#[tauri::command]
pub fn monitor_get_snapshot(
    app: AppHandle,
    state: State<'_, MonitorModuleState>,
) -> AppResult<MonitorSampleDto> {
    state.collect_snapshot_now(&app)
}

#[tauri::command]
pub fn monitor_set_subscription(
    state: State<'_, MonitorModuleState>,
    config: MonitorSubscriptionConfigDto,
) -> AppResult<()> {
    state.upsert_subscription(config);
    Ok(())
}

#[tauri::command]
pub fn monitor_remove_subscription(
    state: State<'_, MonitorModuleState>,
    subscriber_id: String,
) -> AppResult<()> {
    state.remove_subscription(&subscriber_id);
    Ok(())
}

#[tauri::command]
pub fn monitor_configure_runtime(
    state: State<'_, MonitorModuleState>,
    recording_enabled: Option<bool>,
    tray_summary_enabled: Option<bool>,
    retention_days: Option<u32>,
    max_db_mb: Option<u32>,
) -> AppResult<()> {
    state.configure_runtime(
        recording_enabled,
        tray_summary_enabled,
        retention_days,
        max_db_mb,
    );
    Ok(())
}

#[tauri::command]
pub fn monitor_query_history(
    state: State<'_, MonitorModuleState>,
    range: String,
    max_points: Option<usize>,
) -> AppResult<HistorySeriesResponse> {
    state.query_history(&range, max_points.unwrap_or(360))
}

#[tauri::command]
pub fn monitor_query_traffic_summary(
    state: State<'_, MonitorModuleState>,
    days: Option<u32>,
) -> AppResult<TrafficSummaryResponse> {
    state.query_traffic_summary(days.unwrap_or(31))
}

#[tauri::command]
pub fn monitor_get_db_stats(state: State<'_, MonitorModuleState>) -> AppResult<HistoryDbStats> {
    state.db_stats()
}

#[tauri::command]
pub fn monitor_clear_history(state: State<'_, MonitorModuleState>) -> AppResult<()> {
    state.clear_history()
}

#[tauri::command]
pub fn monitor_export_report(
    app: AppHandle,
    state: State<'_, MonitorModuleState>,
    request: MonitorExportRequestDto,
) -> AppResult<MonitorExportResultDto> {
    state.export_report(&app, request)
}

#[tauri::command]
pub fn monitor_list_alert_rules(
    state: State<'_, MonitorModuleState>,
) -> AppResult<Vec<AlertRuleRuntimeDto>> {
    Ok(state.list_alert_rules_runtime())
}

#[tauri::command]
pub fn monitor_upsert_alert_rule(
    state: State<'_, MonitorModuleState>,
    rule: StoredAlertRule,
) -> AppResult<Vec<AlertRuleRuntimeDto>> {
    state.upsert_alert_rule(rule)
}

#[tauri::command]
pub fn monitor_delete_alert_rule(
    state: State<'_, MonitorModuleState>,
    rule_id: String,
) -> AppResult<Vec<AlertRuleRuntimeDto>> {
    state.delete_alert_rule(&rule_id)
}

#[tauri::command]
pub fn monitor_list_alert_history(
    state: State<'_, MonitorModuleState>,
    limit: Option<usize>,
) -> AppResult<Vec<AlertHistoryEventDto>> {
    state.list_alert_history(limit.unwrap_or(100))
}

#[tauri::command]
pub fn monitor_acknowledge_alert(
    state: State<'_, MonitorModuleState>,
    event_id: Option<i64>,
) -> AppResult<()> {
    state.acknowledge_alert(event_id)
}

#[tauri::command]
pub fn monitor_clear_alert_history(state: State<'_, MonitorModuleState>) -> AppResult<()> {
    state.clear_alert_history()
}

#[tauri::command]
pub fn monitor_list_quality_targets(
    state: State<'_, MonitorModuleState>,
) -> AppResult<Vec<QualityTargetStatusDto>> {
    Ok(state.list_quality_target_statuses())
}

#[tauri::command]
pub fn monitor_upsert_quality_target(
    state: State<'_, MonitorModuleState>,
    target: QualityTargetDto,
) -> AppResult<Vec<QualityTargetStatusDto>> {
    state.upsert_quality_target(target)
}

#[tauri::command]
pub fn monitor_delete_quality_target(
    state: State<'_, MonitorModuleState>,
    target_id: String,
) -> AppResult<Vec<QualityTargetStatusDto>> {
    state.delete_quality_target(&target_id)
}

#[tauri::command]
pub fn monitor_get_network_route_overview(
    state: State<'_, MonitorModuleState>,
) -> AppResult<NetworkRouteOverviewDto> {
    Ok(state.get_network_route_overview())
}

#[tauri::command]
pub fn monitor_resolve_best_route(
    state: State<'_, MonitorModuleState>,
    host: String,
) -> AppResult<Option<RouteEntryInfo>> {
    state.resolve_best_route(&host)
}

#[tauri::command]
pub async fn monitor_run_ping(
    app: AppHandle,
    request: PingRequestDto,
) -> AppResult<PingSummaryResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<MonitorModuleState>();
        state.run_ping(request)
    })
    .await
    .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))
}

#[tauri::command]
pub async fn monitor_run_tcp_check(
    app: AppHandle,
    request: TcpCheckRequestDto,
) -> AppResult<TcpCheckResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<MonitorModuleState>();
        state.run_tcp_check(request)
    })
    .await
    .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))
}

#[tauri::command]
pub async fn monitor_run_dns_lookup(
    app: AppHandle,
    request: DnsLookupRequestDto,
) -> AppResult<DnsLookupResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<MonitorModuleState>();
        state.run_dns(request)
    })
    .await
    .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))
}

#[tauri::command]
pub async fn monitor_run_traceroute(
    app: AppHandle,
    request: TracerouteRequestDto,
) -> AppResult<TracerouteResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<MonitorModuleState>();
        state.run_traceroute(request)
    })
    .await
    .map_err(|e| AppError::new(ErrorCode::InternalError).with_source(e))
}

#[tauri::command]
pub fn monitor_cancel_diagnostic(
    state: State<'_, MonitorModuleState>,
    task_key: String,
) -> AppResult<()> {
    state.cancel_diagnostic_task(&task_key);
    Ok(())
}

#[tauri::command]
pub fn monitor_get_performance_telemetry(
    app: AppHandle,
    state: State<'_, MonitorModuleState>,
    _window_mgr: State<'_, WindowManagerState>,
) -> AppResult<MonitorPerformanceTelemetryDto> {
    state.get_performance_telemetry(&app)
}
