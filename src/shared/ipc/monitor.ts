import { invokeIpc } from './client';
import type { IpcInvokeOptions } from './types';

export type MetricAvailability =
  | 'available'
  | 'zero'
  | 'firstSample'
  | 'unavailable'
  | 'unsupportedHardware'
  | 'permissionDenied'
  | 'collectionFailed'
  | 'deviceDisconnected'
  | 'stale';

export interface CpuStaticInfoDto {
  readonly modelName: string;
  readonly vendor: string;
  readonly architecture: string;
  readonly baseFrequencyMhz: number | null;
  readonly physicalCores: number;
  readonly logicalProcessors: number;
  readonly packages: number;
  readonly l1CacheKb: number;
  readonly l2CacheKb: number;
  readonly l3CacheKb: number;
  readonly virtualizationFirmware: boolean | null;
}

export interface CpuSampleDto {
  readonly totalPercent: number | null;
  readonly userPercent: number | null;
  readonly kernelPercent: number | null;
  readonly idlePercent: number | null;
  readonly dpcPercent: number | null;
  readonly interruptPercent: number | null;
  readonly utilityPercent: number | null;
  readonly currentFrequencyMhz: number | null;
  readonly perCorePercent: readonly number[];
  readonly uptimeMs: number;
  readonly availability: MetricAvailability;
  readonly perCoreAvailability: MetricAvailability;
}

export interface MemoryDimmInfoDto {
  readonly locator: string;
  readonly manufacturer: string | null;
  readonly capacityBytes: number;
  readonly speedMts: number | null;
  readonly memoryType: string;
}

export interface MemorySnapshotDto {
  readonly totalPhysicalBytes: number;
  readonly availablePhysicalBytes: number;
  readonly usedPhysicalBytes: number;
  readonly usagePercent: number;
  readonly hardwareReservedBytes: number | null;
  readonly committedBytes: number;
  readonly commitLimitBytes: number;
  readonly commitPeakBytes: number;
  readonly pageFileTotalBytes: number;
  readonly pageFileAvailableBytes: number;
  readonly pageFileUsedBytes: number;
  readonly systemCacheBytes: number;
  readonly kernelTotalBytes: number;
  readonly kernelPagedBytes: number;
  readonly kernelNonpagedBytes: number;
  readonly pageSizeBytes: number;
  readonly availability: MetricAvailability;
}

export interface LogicalVolumeDto {
  readonly id: string;
  readonly mountPoint: string;
  readonly label: string;
  readonly fileSystem: string;
  readonly driveType: string;
  readonly totalBytes: number;
  readonly availableBytes: number;
  readonly usedBytes: number;
  readonly usagePercent: number;
}

export interface PhysicalDiskStaticDto {
  readonly index: number;
  readonly id: string;
  readonly model: string;
  readonly busType: string;
  readonly mediaType: string;
  readonly capacityBytes: number | null;
}

export interface PhysicalDiskSampleDto {
  readonly index: number;
  readonly id: string;
  readonly model: string;
  readonly busType: string;
  readonly mediaType: string;
  readonly capacityBytes: number | null;
  readonly readBytesPerSec: number | null;
  readonly writeBytesPerSec: number | null;
  readonly readIops: number | null;
  readonly writeIops: number | null;
  readonly activeTimePercent: number | null;
  readonly avgResponseMs: number | null;
  readonly queueLength: number | null;
  readonly availability: MetricAvailability;
  readonly temperatureC: number | null;
}

export interface GpuAdapterStaticDto {
  readonly id: string;
  readonly name: string;
  readonly vendor: string;
  readonly vendorId: number;
  readonly deviceId: number;
  readonly luidKey: string;
  readonly isIntegrated: boolean;
  readonly dedicatedVramTotalBytes: number;
  readonly sharedMemoryTotalBytes: number;
  readonly driverVersion: string | null;
}

export interface GpuEngineUsageDto {
  readonly engineType: string;
  readonly utilizationPercent: number;
}

export interface GpuAdapterSampleDto {
  readonly id: string;
  readonly name: string;
  readonly vendor: string;
  readonly luidKey: string;
  readonly isIntegrated: boolean;
  readonly driverVersion: string | null;
  readonly totalUtilizationPercent: number | null;
  readonly aggregationMethod: string;
  readonly dedicatedVramTotalBytes: number;
  readonly dedicatedVramUsedBytes: number | null;
  readonly sharedMemoryTotalBytes: number;
  readonly sharedMemoryUsedBytes: number | null;
  readonly selfProcessVramUsedBytes: number | null;
  readonly selfProcessVramBudgetBytes: number | null;
  readonly engines: readonly GpuEngineUsageDto[];
  readonly temperatureC: number | null;
  readonly hotspotTempC: number | null;
  readonly coreClockMhz: number | null;
  readonly memoryClockMhz: number | null;
  readonly powerWatts: number | null;
  readonly powerLimitWatts: number | null;
  readonly fanSpeedPercent: number | null;
  readonly memoryControllerLoadPercent: number | null;
  readonly availability: MetricAvailability;
  readonly vendorMetricsSource: string | null;
}

export interface ProcessGpuUsageDto {
  readonly pid: number;
  readonly utilizationPercent: number;
}

export interface NetworkAdapterInfoDto {
  readonly luid: number;
  readonly interfaceIndex: number;
  readonly name: string;
  readonly friendlyName: string;
  readonly description: string;
  readonly adapterType: string;
  readonly operStatus: string;
  readonly isUp: boolean;
  readonly isVirtual: boolean;
  readonly isLoopback: boolean;
  readonly isWifi: boolean;
  readonly macAddress: string | null;
  readonly ipv4Addresses: readonly string[];
  readonly ipv6Addresses: readonly string[];
  readonly gateways: readonly string[];
  readonly dnsServers: readonly string[];
  readonly dhcpEnabled: boolean;
  readonly mtu: number | null;
  readonly linkSpeedBps: number | null;
}

export interface NetworkAdapterSampleDto {
  readonly luid: number;
  readonly friendlyName: string;
  readonly isUp: boolean;
  readonly isVirtual: boolean;
  readonly isLoopback: boolean;
  readonly uploadBytesPerSec: number | null;
  readonly downloadBytesPerSec: number | null;
  readonly packetsSentPerSec: number | null;
  readonly packetsRecvPerSec: number | null;
  readonly inBytesTotal: number;
  readonly outBytesTotal: number;
  readonly inErrors: number;
  readonly outErrors: number;
  readonly inDiscards: number;
  readonly outDiscards: number;
  readonly deltaRxBytes: number;
  readonly deltaTxBytes: number;
  readonly linkSpeedBps: number | null;
  readonly availability: MetricAvailability;
}

export interface WifiInterfaceSnapshotDto {
  readonly interfaceDescription: string;
  readonly ssid: string | null;
  readonly bssid: string | null;
  readonly phyType: string | null;
  readonly signalQualityPercent: number | null;
  readonly rxRateKbps: number | null;
  readonly txRateKbps: number | null;
  readonly securityEnabled: boolean | null;
  readonly availability: MetricAvailability;
  readonly note: string | null;
}

export interface SystemAndMotherboardInfoDto {
  readonly hostName: string;
  readonly osName: string;
  readonly osVersion: string;
  readonly osBuild: string;
  readonly motherboardManufacturer: string | null;
  readonly motherboardProduct: string | null;
  readonly systemManufacturer: string | null;
  readonly systemProduct: string | null;
  readonly biosVendor: string | null;
  readonly biosVersion: string | null;
  readonly biosReleaseDate: string | null;
}

export interface PowerBatterySnapshotDto {
  readonly hasBattery: boolean;
  readonly acOnline: boolean | null;
  readonly chargingStatus: string;
  readonly chargePercent: number | null;
  readonly estimatedRemainingSeconds: number | null;
  readonly maxCapacityMwh: number | null;
  readonly remainingCapacityMwh: number | null;
  readonly chargeRateMw: number | null;
  readonly availability: MetricAvailability;
  readonly noteKey: string;
}

export interface SensorReadingDto {
  readonly id: string;
  readonly label: string;
  readonly category: string;
  readonly value: number | null;
  readonly unit: string;
  readonly source: string;
  readonly availability: MetricAvailability;
  readonly noteKey: string | null;
}

export interface ProcessRankingItemDto {
  readonly pid: number;
  readonly name: string;
  readonly exeName: string;
  readonly cpuPercent: number | null;
  readonly workingSetBytes: number | null;
  readonly ioBytes: number | null;
  readonly gpuPercent: number | null;
  readonly listeningPorts: number;
  readonly isSelf: boolean;
}

export interface SocketSummaryDto {
  readonly totalProcesses: number;
  readonly totalThreads: number;
  readonly tcpListeningCount: number;
  readonly tcpEstablishedCount: number;
  readonly udpBoundCount: number;
  readonly selfPid: number;
  readonly selfElevated: boolean;
  readonly selfCpuPercent: number | null;
  readonly selfWorkingSetBytes: number | null;
  readonly webviewProcessCount: number;
  readonly webviewWorkingSetBytes: number;
}

export interface MonitorStaticInfoDto {
  readonly cpu: CpuStaticInfoDto;
  readonly memoryDimms: readonly MemoryDimmInfoDto[];
  readonly dimmsAvailability: MetricAvailability;
  readonly physicalDisks: readonly PhysicalDiskStaticDto[];
  readonly gpus: readonly GpuAdapterStaticDto[];
  readonly systemHardware: SystemAndMotherboardInfoDto;
}

export interface MonitorSampleDto {
  readonly seq: number;
  readonly sampledAtMs: number;
  readonly intervalMs: number;
  readonly collectorDurationMs: number;
  readonly cpu: CpuSampleDto;
  readonly memory: MemorySnapshotDto;
  readonly volumes: readonly LogicalVolumeDto[];
  readonly disks: readonly PhysicalDiskSampleDto[];
  readonly gpus: readonly GpuAdapterSampleDto[];
  readonly gpuTopProcesses: readonly ProcessGpuUsageDto[];
  readonly adapters: readonly NetworkAdapterInfoDto[];
  readonly adapterSamples: readonly NetworkAdapterSampleDto[];
  readonly primaryAdapterLuid: number | null;
  readonly totalNetUpBps: number | null;
  readonly totalNetDownBps: number | null;
  readonly wifi: readonly WifiInterfaceSnapshotDto[];
  readonly power: PowerBatterySnapshotDto;
  readonly sensors: readonly SensorReadingDto[];
  readonly socketSummary: SocketSummaryDto;
  readonly topCpuProcesses: readonly ProcessRankingItemDto[];
  readonly topMemoryProcesses: readonly ProcessRankingItemDto[];
  readonly topIoProcesses: readonly ProcessRankingItemDto[];
  readonly activeAlertCount: number;
  readonly criticalAlertCount: number;
  readonly historyRecording: boolean;
}

export interface HistoryPointDto {
  readonly tsMs: number;
  readonly sampleCount: number;
  readonly cpuAvg: number | null;
  readonly cpuMax: number | null;
  readonly memAvg: number | null;
  readonly memMax: number | null;
  readonly gpuAvg: number | null;
  readonly gpuMax: number | null;
  readonly diskReadAvg: number | null;
  readonly diskWriteAvg: number | null;
  readonly netUpAvg: number | null;
  readonly netDownAvg: number | null;
}

export interface HistorySeriesResponseDto {
  readonly range: string;
  readonly granularity: string;
  readonly points: readonly HistoryPointDto[];
}

export interface AdapterTrafficDayDto {
  readonly dayKey: string;
  readonly adapterLuid: number;
  readonly adapterName: string;
  readonly isVirtual: boolean;
  readonly rxBytes: number;
  readonly txBytes: number;
  readonly activeSeconds: number;
  readonly gapObserved: boolean;
}

export interface TrafficSummaryResponseDto {
  readonly todayRxBytes: number;
  readonly todayTxBytes: number;
  readonly monthRxBytes: number;
  readonly monthTxBytes: number;
  readonly hasGaps: boolean;
  readonly dailyRows: readonly AdapterTrafficDayDto[];
}

export interface HistoryDbStatsDto {
  readonly dbPath: string;
  readonly fileSizeBytes: number;
  readonly rawRows: number;
  readonly rollup1mRows: number;
  readonly rollup1hRows: number;
  readonly trafficRows: number;
  readonly alertHistoryRows: number;
  readonly oldestTsMs: number | null;
  readonly newestTsMs: number | null;
}

export interface StoredAlertRuleDto {
  readonly id: string;
  readonly name: string;
  readonly metric: string;
  readonly operator: string;
  readonly threshold: number;
  readonly durationSeconds: number;
  readonly hysteresis: number;
  readonly cooldownSeconds: number;
  readonly severity: string;
  readonly enabled: boolean;
  readonly targetId: string | null;
  readonly notifyToast: boolean;
  readonly notifyTray: boolean;
  readonly updatedAtMs: number;
}

export interface AlertRuleRuntimeDto extends StoredAlertRuleDto {
  readonly state: string;
  readonly lastValue: number | null;
  readonly lastChangedMs: number;
}

export interface AlertHistoryEventDto {
  readonly id: number;
  readonly ruleId: string;
  readonly ruleName: string;
  readonly severity: string;
  readonly stateFrom: string;
  readonly stateTo: string;
  readonly observedValue: number | null;
  readonly threshold: number;
  readonly message: string;
  readonly triggeredAtMs: number;
  readonly acknowledged: boolean;
}

export interface QualityTargetDto {
  readonly id: string;
  readonly label: string;
  readonly host: string;
  readonly mode: string;
  readonly port: number | null;
  readonly intervalSeconds: number;
  readonly enabled: boolean;
  readonly createdAtMs: number;
}

export interface QualityTargetStatusDto {
  readonly targetId: string;
  readonly label: string;
  readonly host: string;
  readonly mode: string;
  readonly port: number | null;
  readonly intervalSeconds: number;
  readonly enabled: boolean;
  readonly lastCheckedMs: number | null;
  readonly lastLatencyMs: number | null;
  readonly avgLatencyMs: number | null;
  readonly lossPercent: number;
  readonly reachable: boolean | null;
  readonly lastError: string | null;
}

export interface RouteEntryInfoDto {
  readonly family: string;
  readonly destinationPrefix: string;
  readonly nextHop: string;
  readonly interfaceLuid: number;
  readonly interfaceIndex: number;
  readonly metric: number;
  readonly protocol: string;
  readonly isLoopback: boolean;
}

export interface HostsEntryInfoDto {
  readonly ip: string;
  readonly hostnames: readonly string[];
  readonly lineNumber: number;
  readonly comment: string | null;
}

export interface NetworkRouteOverviewDto {
  readonly routes: readonly RouteEntryInfoDto[];
  readonly hosts: readonly HostsEntryInfoDto[];
  readonly dnsServers: readonly string[];
}

export interface PingProbeResultDto {
  readonly seq: number;
  readonly targetIp: string;
  readonly success: boolean;
  readonly rttMs: number | null;
  readonly ttl: number | null;
  readonly bytes: number;
  readonly status: string;
}

export interface PingSummaryResultDto {
  readonly host: string;
  readonly resolvedIp: string | null;
  readonly sent: number;
  readonly received: number;
  readonly lossPercent: number;
  readonly minMs: number | null;
  readonly avgMs: number | null;
  readonly maxMs: number | null;
  readonly p95Ms: number | null;
  readonly stddevMs: number | null;
  readonly cancelled: boolean;
  readonly probes: readonly PingProbeResultDto[];
  readonly error: string | null;
}

export interface TcpCheckResultDto {
  readonly host: string;
  readonly port: number;
  readonly resolvedIp: string | null;
  readonly connected: boolean;
  readonly latencyMs: number | null;
  readonly error: string | null;
}

export interface DnsRecordEntryDto {
  readonly name: string;
  readonly recordType: string;
  readonly ttl: number;
  readonly value: string;
}

export interface DnsLookupResultDto {
  readonly domain: string;
  readonly recordType: string;
  readonly serverUsed: string;
  readonly transport: string;
  readonly rcode: string;
  readonly authoritative: boolean;
  readonly recursionAvailable: boolean;
  readonly truncated: boolean;
  readonly latencyMs: number;
  readonly answers: readonly DnsRecordEntryDto[];
  readonly authorities: readonly DnsRecordEntryDto[];
  readonly additionals: readonly DnsRecordEntryDto[];
  readonly error: string | null;
}

export interface TracerouteHopDto {
  readonly hop: number;
  readonly ip: string | null;
  readonly hostname: string | null;
  readonly rttMs: readonly (number | null)[];
  readonly avgMs: number | null;
  readonly lossPercent: number;
  readonly reached: boolean;
}

export interface TracerouteResultDto {
  readonly host: string;
  readonly resolvedIp: string | null;
  readonly maxHops: number;
  readonly completed: boolean;
  readonly cancelled: boolean;
  readonly hops: readonly TracerouteHopDto[];
  readonly error: string | null;
}

export interface MonitorExportResultDto {
  readonly cancelled: boolean;
  readonly filePath: string | null;
  readonly rowCount: number;
  readonly byteSize: number;
}

export interface MonitorPerformanceTelemetryDto {
  readonly sampledAtMs: number;
  readonly activeSubscribers: number;
  readonly currentIntervalMs: number;
  readonly collectorAvgMs: number;
  readonly collectorLastMs: number;
  readonly cpuTotalPercent: number | null;
  readonly memoryUsedPercent: number;
  readonly gpuTotalPercent: number | null;
  readonly selfPid: number;
  readonly selfCpuPercent: number | null;
  readonly selfWorkingSetBytes: number | null;
  readonly selfPrivateBytes: number | null;
  readonly webviewProcessCount: number;
  readonly webviewWorkingSetBytes: number;
  readonly dbSizeBytes: number;
  readonly dbRawRows: number;
  readonly dbRollupRows: number;
  readonly pendingDbBuffer: number;
}

export function invokeMonitorGetStaticInfo(
  options?: IpcInvokeOptions,
): Promise<MonitorStaticInfoDto> {
  return invokeIpc<MonitorStaticInfoDto>('monitor_get_static_info', undefined, options);
}

export function invokeMonitorGetSnapshot(options?: IpcInvokeOptions): Promise<MonitorSampleDto> {
  return invokeIpc<MonitorSampleDto>('monitor_get_snapshot', undefined, options);
}

export function invokeMonitorSetSubscription(
  config: { readonly subscriberId: string; readonly intervalMs: number; readonly visible: boolean },
  options?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { readonly config: typeof config }>(
    'monitor_set_subscription',
    { config },
    options,
  );
}

export function invokeMonitorRemoveSubscription(
  subscriberId: string,
  options?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { readonly subscriberId: string }>(
    'monitor_remove_subscription',
    { subscriberId },
    options,
  );
}

export function invokeMonitorConfigureRuntime(
  params: {
    readonly recordingEnabled?: boolean;
    readonly traySummaryEnabled?: boolean;
    readonly retentionDays?: number;
    readonly maxDbMb?: number;
  },
  options?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, typeof params>('monitor_configure_runtime', params, options);
}

export function invokeMonitorQueryHistory(
  range: string,
  maxPoints?: number,
  options?: IpcInvokeOptions,
): Promise<HistorySeriesResponseDto> {
  return invokeIpc<
    HistorySeriesResponseDto,
    { readonly range: string; readonly maxPoints?: number }
  >('monitor_query_history', { range, maxPoints }, options);
}

export function invokeMonitorQueryTrafficSummary(
  days?: number,
  options?: IpcInvokeOptions,
): Promise<TrafficSummaryResponseDto> {
  return invokeIpc<TrafficSummaryResponseDto, { readonly days?: number }>(
    'monitor_query_traffic_summary',
    { days },
    options,
  );
}

export function invokeMonitorGetDbStats(options?: IpcInvokeOptions): Promise<HistoryDbStatsDto> {
  return invokeIpc<HistoryDbStatsDto>('monitor_get_db_stats', undefined, options);
}

export function invokeMonitorClearHistory(options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void>('monitor_clear_history', undefined, options);
}

export function invokeMonitorExportReport(
  request: {
    readonly format: 'csv' | 'json' | 'txt';
    readonly range: string;
    readonly redactSensitive: boolean;
    readonly includeHardware: boolean;
    readonly includeHistory: boolean;
    readonly includeTraffic: boolean;
  },
  options?: IpcInvokeOptions,
): Promise<MonitorExportResultDto> {
  return invokeIpc<MonitorExportResultDto, { readonly request: typeof request }>(
    'monitor_export_report',
    { request },
    options,
  );
}

export function invokeMonitorListAlertRules(
  options?: IpcInvokeOptions,
): Promise<AlertRuleRuntimeDto[]> {
  return invokeIpc<AlertRuleRuntimeDto[]>('monitor_list_alert_rules', undefined, options);
}

export function invokeMonitorUpsertAlertRule(
  rule: StoredAlertRuleDto,
  options?: IpcInvokeOptions,
): Promise<AlertRuleRuntimeDto[]> {
  return invokeIpc<AlertRuleRuntimeDto[], { readonly rule: StoredAlertRuleDto }>(
    'monitor_upsert_alert_rule',
    { rule },
    options,
  );
}

export function invokeMonitorDeleteAlertRule(
  ruleId: string,
  options?: IpcInvokeOptions,
): Promise<AlertRuleRuntimeDto[]> {
  return invokeIpc<AlertRuleRuntimeDto[], { readonly ruleId: string }>(
    'monitor_delete_alert_rule',
    { ruleId },
    options,
  );
}

export function invokeMonitorListAlertHistory(
  limit?: number,
  options?: IpcInvokeOptions,
): Promise<AlertHistoryEventDto[]> {
  return invokeIpc<AlertHistoryEventDto[], { readonly limit?: number }>(
    'monitor_list_alert_history',
    { limit },
    options,
  );
}

export function invokeMonitorAcknowledgeAlert(
  eventId?: number,
  options?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { readonly eventId?: number }>(
    'monitor_acknowledge_alert',
    { eventId },
    options,
  );
}

export function invokeMonitorClearAlertHistory(options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void>('monitor_clear_alert_history', undefined, options);
}

export function invokeMonitorListQualityTargets(
  options?: IpcInvokeOptions,
): Promise<QualityTargetStatusDto[]> {
  return invokeIpc<QualityTargetStatusDto[]>('monitor_list_quality_targets', undefined, options);
}

export function invokeMonitorUpsertQualityTarget(
  target: QualityTargetDto,
  options?: IpcInvokeOptions,
): Promise<QualityTargetStatusDto[]> {
  return invokeIpc<QualityTargetStatusDto[], { readonly target: QualityTargetDto }>(
    'monitor_upsert_quality_target',
    { target },
    options,
  );
}

export function invokeMonitorDeleteQualityTarget(
  targetId: string,
  options?: IpcInvokeOptions,
): Promise<QualityTargetStatusDto[]> {
  return invokeIpc<QualityTargetStatusDto[], { readonly targetId: string }>(
    'monitor_delete_quality_target',
    { targetId },
    options,
  );
}

export function invokeMonitorGetNetworkRouteOverview(
  options?: IpcInvokeOptions,
): Promise<NetworkRouteOverviewDto> {
  return invokeIpc<NetworkRouteOverviewDto>(
    'monitor_get_network_route_overview',
    undefined,
    options,
  );
}

export function invokeMonitorResolveBestRoute(
  host: string,
  options?: IpcInvokeOptions,
): Promise<RouteEntryInfoDto | null> {
  return invokeIpc<RouteEntryInfoDto | null, { readonly host: string }>(
    'monitor_resolve_best_route',
    { host },
    options,
  );
}

export function invokeMonitorRunPing(
  request: {
    readonly host: string;
    readonly count?: number;
    readonly timeoutMs?: number;
    readonly intervalMs?: number;
    readonly payloadBytes?: number;
    readonly preferIpv6?: boolean | null;
  },
  options?: IpcInvokeOptions,
): Promise<PingSummaryResultDto> {
  return invokeIpc<PingSummaryResultDto, { readonly request: typeof request }>(
    'monitor_run_ping',
    { request },
    options,
  );
}

export function invokeMonitorRunTcpCheck(
  request: { readonly host: string; readonly port: number; readonly timeoutMs?: number },
  options?: IpcInvokeOptions,
): Promise<TcpCheckResultDto> {
  return invokeIpc<TcpCheckResultDto, { readonly request: typeof request }>(
    'monitor_run_tcp_check',
    { request },
    options,
  );
}

export function invokeMonitorRunDnsLookup(
  request: {
    readonly domain: string;
    readonly recordType: string;
    readonly customServer?: string | null;
    readonly timeoutMs?: number;
  },
  options?: IpcInvokeOptions,
): Promise<DnsLookupResultDto> {
  return invokeIpc<DnsLookupResultDto, { readonly request: typeof request }>(
    'monitor_run_dns_lookup',
    { request },
    options,
  );
}

export function invokeMonitorRunTraceroute(
  request: {
    readonly host: string;
    readonly maxHops?: number;
    readonly timeoutMs?: number;
    readonly probesPerHop?: number;
    readonly resolveHostnames?: boolean;
  },
  options?: IpcInvokeOptions,
): Promise<TracerouteResultDto> {
  return invokeIpc<TracerouteResultDto, { readonly request: typeof request }>(
    'monitor_run_traceroute',
    { request },
    options,
  );
}

export function invokeMonitorCancelDiagnostic(
  taskKey: string,
  options?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { readonly taskKey: string }>(
    'monitor_cancel_diagnostic',
    { taskKey },
    options,
  );
}

export function invokeMonitorGetPerformanceTelemetry(
  options?: IpcInvokeOptions,
): Promise<MonitorPerformanceTelemetryDto> {
  return invokeIpc<MonitorPerformanceTelemetryDto>(
    'monitor_get_performance_telemetry',
    undefined,
    options,
  );
}
