import { invokeIpc } from './client';
import type { IpcInvokeOptions } from './types';

export type FieldAvailability =
  'available' | 'unavailable' | 'permissionDenied' | 'sampling' | 'exited';

export type ProcessAccessLevel = 'fullQuery' | 'limited' | 'protectedOrDenied' | 'systemPseudo';

export type SignatureStatus = 'verified' | 'unsigned' | 'untrusted' | 'unavailable';

export type TransportProtocol = 'tcp' | 'udp';
export type AddressFamilyKind = 'ipv4' | 'ipv6';
export type BindScope = 'loopbackV4' | 'loopbackV6' | 'anyV4' | 'anyV6' | 'specific';

export type TcpConnectionState =
  | 'CLOSED'
  | 'LISTEN'
  | 'SYN_SENT'
  | 'SYN_RECEIVED'
  | 'ESTABLISHED'
  | 'FIN_WAIT_1'
  | 'FIN_WAIT_2'
  | 'CLOSE_WAIT'
  | 'CLOSING'
  | 'LAST_ACK'
  | 'TIME_WAIT'
  | 'DELETE_TCB'
  | 'UNKNOWN';

export type WindowsServiceState =
  | 'running'
  | 'stopped'
  | 'startPending'
  | 'stopPending'
  | 'paused'
  | 'pausePending'
  | 'continuePending'
  | 'unknown';

export type WindowsServiceStartType =
  'boot' | 'system' | 'automatic' | 'manual' | 'disabled' | 'unavailable';

export type ProcessActionOutcome =
  | 'gracefulSignaled'
  | 'gracefulExited'
  | 'terminated'
  | 'treeTerminated'
  | 'noCloseWindow'
  | 'permissionDenied'
  | 'blockedCritical'
  | 'processExited'
  | 'targetIdentityChanged'
  | 'serviceRestarted'
  | 'portStillOccupiedByOther'
  | 'portNotYetReleased'
  | 'failed';

export interface ProcessSummaryDto {
  readonly pid: number;
  readonly parentPid: number;
  readonly parentValid: boolean;
  readonly name: string;
  readonly exeName: string;
  readonly exePath: string | null;
  readonly exePathStatus: FieldAvailability;
  readonly creationTime100ns: string | null;
  readonly uptimeMs: number | null;
  readonly userName: string | null;
  readonly userStatus: FieldAvailability;
  readonly sessionId: number | null;
  readonly arch: string | null;
  readonly cpuTotalPercent: number | null;
  readonly cpuSingleCorePercent: number | null;
  readonly cpuStatus: FieldAvailability;
  readonly workingSetBytes: number | null;
  readonly privateBytes: number | null;
  readonly memoryStatus: FieldAvailability;
  readonly threadCount: number;
  readonly handleCount: number | null;
  readonly ioReadBytes: number | null;
  readonly ioWriteBytes: number | null;
  readonly listeningPortCount: number;
  readonly establishedConnectionCount: number;
  readonly serviceNames: readonly string[];
  readonly devServiceHint: string | null;
  readonly accessLevel: ProcessAccessLevel;
  readonly isProtected: boolean;
  readonly isCriticalBlocked: boolean;
  readonly requiresElevation: boolean;
  readonly isSelf: boolean;
}

export interface ProcessTreeNodeDto {
  readonly pid: number;
  readonly parentPid: number;
  readonly name: string;
  readonly exePath: string | null;
  readonly creationTime100ns: string | null;
  readonly cpuTotalPercent: number | null;
  readonly workingSetBytes: number | null;
  readonly listeningPortCount: number;
  readonly serviceCount: number;
  readonly isProtected: boolean;
  readonly isCriticalBlocked: boolean;
  readonly isSelf: boolean;
  readonly parentStatus: string;
  readonly children: readonly ProcessTreeNodeDto[];
}

export interface NetworkEndpointDto {
  readonly id: string;
  readonly protocol: TransportProtocol;
  readonly family: AddressFamilyKind;
  readonly localAddr: string;
  readonly localPort: number;
  readonly remoteAddr: string | null;
  readonly remotePort: number | null;
  readonly pid: number;
  readonly processName: string | null;
  readonly processExePath: string | null;
  readonly processUser: string | null;
  readonly processCreationTime100ns: string | null;
  readonly tcpState: TcpConnectionState | null;
  readonly isListening: boolean;
  readonly bindScope: BindScope;
  readonly serviceNames: readonly string[];
  readonly devServiceHint: string | null;
  readonly commonPortHint: string | null;
  readonly firstObservedMs: number;
}

export interface WindowsServiceDto {
  readonly serviceName: string;
  readonly displayName: string;
  readonly state: WindowsServiceState;
  readonly pid: number | null;
  readonly processName: string | null;
  readonly serviceTypeLabel: string;
  readonly canStop: boolean;
  readonly isProtectedCritical: boolean;
}

export interface WindowsServiceDetailsDto {
  readonly serviceName: string;
  readonly displayName: string;
  readonly state: WindowsServiceState;
  readonly pid: number | null;
  readonly processName: string | null;
  readonly startType: WindowsServiceStartType;
  readonly binaryPath: string | null;
  readonly accountName: string | null;
  readonly description: string | null;
  readonly canControl: boolean;
  readonly isProtectedCritical: boolean;
  readonly accessDenied: boolean;
}

export interface DevServiceMatchDto {
  readonly kind: string;
  readonly pid: number;
  readonly processName: string;
  readonly exePath: string | null;
  readonly evidence: string;
  readonly listeningPorts: readonly number[];
}

export interface SystemSnapshotMetricsDto {
  readonly totalProcesses: number;
  readonly accessibleProcesses: number;
  readonly totalThreads: number;
  readonly logicalProcessors: number;
  readonly cpuSamplingReady: boolean;
  readonly tcpListeningCount: number;
  readonly udpBoundCount: number;
  readonly ipv4EndpointCount: number;
  readonly ipv6EndpointCount: number;
  readonly tcpEstablishedCount: number;
  readonly runningServicesCount: number;
  readonly selfPid: number;
  readonly selfElevated: boolean;
  readonly sampledAtMs: number;
}

export interface ProcessSnapshotDto {
  readonly snapshotSeq: number;
  readonly metrics: SystemSnapshotMetricsDto;
  readonly processes: readonly ProcessSummaryDto[];
  readonly endpoints: readonly NetworkEndpointDto[];
  readonly services: readonly WindowsServiceDto[];
  readonly devServices: readonly DevServiceMatchDto[];
}

export interface TargetSafetyAssessmentDto {
  readonly pid: number;
  readonly canTerminate: boolean;
  readonly canRequestClose: boolean;
  readonly isSelf: boolean;
  readonly isCriticalBlocked: boolean;
  readonly isProtected: boolean;
  readonly requiresElevation: boolean;
  readonly hostedServices: readonly string[];
  readonly childPids: readonly number[];
  readonly warningKeys: readonly string[];
}

export interface ProcessDetailsDto {
  readonly pid: number;
  readonly exists: boolean;
  readonly summary: ProcessSummaryDto | null;
  readonly creationTime100ns: string | null;
  readonly exePath: string | null;
  readonly commandLine: string | null;
  readonly commandLineStatus: FieldAvailability;
  readonly fileVersion: string | null;
  readonly fileDescription: string | null;
  readonly productName: string | null;
  readonly companyName: string | null;
  readonly signatureStatus: SignatureStatus;
  readonly windowCount: number;
  readonly isElevated: boolean | null;
  readonly parentSummary: ProcessSummaryDto | null;
  readonly children: readonly ProcessSummaryDto[];
  readonly endpoints: readonly NetworkEndpointDto[];
  readonly services: readonly WindowsServiceDto[];
  readonly safety: TargetSafetyAssessmentDto;
}

export interface ProcessControlRequest {
  readonly pid: number;
  readonly expectedCreationTime100ns: string | null;
  readonly expectedName?: string | null;
}

export interface ProcessActionResultDto {
  readonly outcome: ProcessActionOutcome;
  readonly pid: number;
  readonly affectedPids: readonly number[];
  readonly failedPids: readonly number[];
  readonly messageKey: string;
  readonly detail?: string | null;
}

export interface PortLookupResultDto {
  readonly query: string;
  readonly parsedPorts: readonly number[];
  readonly endpoints: readonly NetworkEndpointDto[];
  readonly processes: readonly ProcessSummaryDto[];
  readonly hasEphemeralZero: boolean;
  readonly sampledAtMs: number;
}

export interface DynamicPortRangeInfo {
  readonly tcpV4Start: number;
  readonly tcpV4Count: number;
  readonly udpV4Start: number;
  readonly udpV4Count: number;
  readonly tcpV6Start: number;
  readonly tcpV6Count: number;
  readonly udpV6Start: number;
  readonly udpV6Count: number;
  readonly source: string;
}

export interface BindProbeResult {
  readonly protocol: TransportProtocol;
  readonly address: string;
  readonly port: number;
  readonly bindSucceeded: boolean;
  readonly errorKind?: string;
  readonly rawOsError?: number;
}

export interface PortDiagnosticsReportDto {
  readonly port: number;
  readonly sampledAtMs: number;
  readonly isOccupiedTcp: boolean;
  readonly isOccupiedUdp: boolean;
  readonly hasTimeWaitOrResidual: boolean;
  readonly inDynamicEphemeralRange: boolean;
  readonly dynamicRange: DynamicPortRangeInfo;
  readonly endpoints: readonly NetworkEndpointDto[];
  readonly relatedProcesses: readonly ProcessSummaryDto[];
  readonly relatedServices: readonly WindowsServiceDto[];
  readonly bindProbes: readonly BindProbeResult[];
  readonly observationKeys: readonly string[];
  readonly possibleCauseKeys: readonly string[];
  readonly recommendationKeys: readonly string[];
  readonly limitationKeys: readonly string[];
}

export interface PortReleaseRequest {
  readonly port: number;
  readonly targetPid: number;
  readonly expectedCreationTime100ns: string | null;
  readonly mode: 'graceful' | 'terminate' | 'service_stop';
  readonly serviceName?: string | null;
}

export interface PortReleaseResultDto {
  readonly port: number;
  readonly targetPid: number;
  readonly outcome: ProcessActionOutcome;
  readonly portFreeAfter: boolean;
  readonly remainingEndpoints: readonly NetworkEndpointDto[];
  readonly targetStillRunning: boolean;
  readonly detail: string | null;
  readonly verifiedAtMs: number;
}

export interface ServiceControlResultDto {
  readonly serviceName: string;
  readonly succeeded: boolean;
  readonly permissionDenied: boolean;
  readonly criticalBlocked: boolean;
  readonly newState: WindowsServiceState;
  readonly detail: string | null;
}

export interface ProcessOperationLogDto {
  readonly id: string;
  readonly timestampMs: number;
  readonly operationType: string;
  readonly targetLabel: string;
  readonly outcome: string;
  readonly errorDetail?: string;
}

export interface ProcessExportRequest {
  readonly format: 'csv' | 'json' | 'txt';
  readonly scope: 'processes' | 'ports' | 'connections';
  readonly includeSensitiveFields: boolean;
  readonly pidsFilter?: readonly number[];
}

export interface ProcessExportResultDto {
  readonly cancelled: boolean;
  readonly savedPath: string | null;
  readonly rowCount: number;
  readonly excludedSensitiveFields: boolean;
}

export function invokeProcessGetSnapshot(options?: IpcInvokeOptions): Promise<ProcessSnapshotDto> {
  return invokeIpc<ProcessSnapshotDto>('process_get_snapshot', undefined, options);
}

export function invokeProcessGetTree(
  options?: IpcInvokeOptions,
): Promise<readonly ProcessTreeNodeDto[]> {
  return invokeIpc<readonly ProcessTreeNodeDto[]>('process_get_tree', undefined, options);
}

export function invokeProcessGetDetails(
  pid: number,
  options?: IpcInvokeOptions,
): Promise<ProcessDetailsDto> {
  return invokeIpc<ProcessDetailsDto, { readonly pid: number }>(
    'process_get_details',
    { pid },
    options,
  );
}

export function invokeProcessGetIcon(
  exePath: string,
  options?: IpcInvokeOptions,
): Promise<string | null> {
  return invokeIpc<string | null, { readonly exePath: string }>(
    'process_get_icon',
    { exePath },
    options,
  );
}

export function invokeProcessOpenFileLocation(
  exePath: string,
  options?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { readonly exePath: string }>(
    'process_open_file_location',
    { exePath },
    options,
  );
}

export function invokeProcessRequestClose(
  request: ProcessControlRequest,
  options?: IpcInvokeOptions,
): Promise<ProcessActionResultDto> {
  return invokeIpc<ProcessActionResultDto, { readonly request: ProcessControlRequest }>(
    'process_request_close',
    { request },
    options,
  );
}

export function invokeProcessTerminate(
  request: ProcessControlRequest,
  options?: IpcInvokeOptions,
): Promise<ProcessActionResultDto> {
  return invokeIpc<ProcessActionResultDto, { readonly request: ProcessControlRequest }>(
    'process_terminate',
    { request },
    options,
  );
}

export function invokeProcessTerminateTree(
  request: ProcessControlRequest,
  options?: IpcInvokeOptions,
): Promise<ProcessActionResultDto> {
  return invokeIpc<ProcessActionResultDto, { readonly request: ProcessControlRequest }>(
    'process_terminate_tree',
    { request },
    options,
  );
}

export function invokePortLookup(
  query: string,
  options?: IpcInvokeOptions,
): Promise<PortLookupResultDto> {
  return invokeIpc<PortLookupResultDto, { readonly query: string }>(
    'port_lookup',
    { query },
    options,
  );
}

export function invokePortDiagnose(
  port: number,
  options?: IpcInvokeOptions,
): Promise<PortDiagnosticsReportDto> {
  return invokeIpc<PortDiagnosticsReportDto, { readonly port: number }>(
    'port_diagnose',
    { port },
    options,
  );
}

export function invokePortRelease(
  request: PortReleaseRequest,
  options?: IpcInvokeOptions,
): Promise<PortReleaseResultDto> {
  return invokeIpc<PortReleaseResultDto, { readonly request: PortReleaseRequest }>(
    'port_release',
    { request },
    { timeoutMs: 15_000, ...options },
  );
}

export function invokeServiceGetDetails(
  serviceName: string,
  options?: IpcInvokeOptions,
): Promise<WindowsServiceDetailsDto> {
  return invokeIpc<WindowsServiceDetailsDto, { readonly serviceName: string }>(
    'service_get_details',
    { serviceName },
    options,
  );
}

export function invokeServiceStart(
  serviceName: string,
  options?: IpcInvokeOptions,
): Promise<ServiceControlResultDto> {
  return invokeIpc<ServiceControlResultDto, { readonly serviceName: string }>(
    'service_start',
    { serviceName },
    { timeoutMs: 15_000, ...options },
  );
}

export function invokeServiceStop(
  serviceName: string,
  options?: IpcInvokeOptions,
): Promise<ServiceControlResultDto> {
  return invokeIpc<ServiceControlResultDto, { readonly serviceName: string }>(
    'service_stop',
    { serviceName },
    { timeoutMs: 15_000, ...options },
  );
}

export function invokeProcessListOperations(
  options?: IpcInvokeOptions,
): Promise<readonly ProcessOperationLogDto[]> {
  return invokeIpc<readonly ProcessOperationLogDto[]>(
    'process_list_operations',
    undefined,
    options,
  );
}

export function invokeProcessClearOperations(options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void>('process_clear_operations', undefined, options);
}

export function invokeProcessExportData(
  request: ProcessExportRequest,
  options?: IpcInvokeOptions,
): Promise<ProcessExportResultDto> {
  return invokeIpc<ProcessExportResultDto, { readonly request: ProcessExportRequest }>(
    'process_export_data',
    { request },
    { timeoutMs: 60_000, ...options },
  );
}
