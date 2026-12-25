import { invokeIpc } from './client';
import type { IpcInvokeOptions } from './types';

export type ConfigFormat = 'toml' | 'yaml' | 'json' | 'ini';
export type AuthMethod = 'token' | 'oidc' | 'none';
export type FrpTransportProtocol = 'tcp' | 'kcp' | 'quic' | 'websocket' | 'wss';
export type ProxyType = 'tcp' | 'udp' | 'http' | 'https' | 'tcpmux' | 'stcp' | 'sudp' | 'xtcp';
export type VisitorType = 'stcp' | 'sudp' | 'xtcp';
export type ProfileRunMode = 'managedProcess' | 'background' | 'windowsService' | 'external';
export type ProfileStartupPolicy =
  'manual' | 'onAppStart' | 'onWindowsLogin' | 'windowsServiceAuto';
export type ProxyPluginType =
  | 'none'
  | 'httpProxy'
  | 'socks5'
  | 'staticFile'
  | 'https2http'
  | 'https2https'
  | 'http2https'
  | 'http2http'
  | 'tls2raw'
  | 'unixDomainSocket';

export type ProcessRunState =
  'stopped' | 'starting' | 'running' | 'stopping' | 'exited' | 'crashed' | 'unknown';

export type ConnectionState =
  | 'unknown'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'authenticationFailed'
  | 'connectionFailed'
  | 'disconnected';

export type ProxyRunState =
  'disabled' | 'pending' | 'registered' | 'running' | 'error' | 'unknown' | 'stopped';

export type ProxyHealthGrade = 'healthy' | 'degraded' | 'unhealthy' | 'unknown' | 'disabled';

export type CredentialKind =
  | 'authToken'
  | 'oidcClientSecret'
  | 'proxySecretKey'
  | 'visitorSecretKey'
  | 'adminPassword'
  | 'httpBasicPassword'
  | 'httpProxyPassword'
  | 'groupKey'
  | 'privateKeyPassphrase'
  | 'dashboardPassword';

export type CredentialStorageBackend =
  'windowsCredentialManager' | 'serviceVaultDpapiMachine' | 'memoryFallback';

export interface TlsConfigDto {
  readonly enable: boolean;
  readonly disableCustomTlsFirstByte?: boolean | null;
  readonly trustedCaFile?: string | null;
  readonly certFile?: string | null;
  readonly keyFile?: string | null;
  readonly serverName?: string | null;
}

export interface TransportConfigDto {
  readonly protocol: FrpTransportProtocol;
  readonly tcpMux: boolean;
  readonly tcpMuxKeepaliveInterval?: number | null;
  readonly heartbeatInterval?: number | null;
  readonly heartbeatTimeout?: number | null;
  readonly dialServerTimeout?: number | null;
  readonly dialServerKeepalive?: number | null;
  readonly poolCount?: number | null;
  readonly proxyUrl?: string | null;
  readonly tls: TlsConfigDto;
}

export interface OidcConfigDto {
  readonly clientId: string;
  readonly clientSecretCredId?: string | null;
  readonly audience?: string | null;
  readonly scope?: string | null;
  readonly tokenEndpointUrl: string;
  readonly additionalEndpointParams: Record<string, string>;
}

export interface DashboardConnectionConfigDto {
  readonly enabled: boolean;
  readonly addr: string;
  readonly port: number;
  readonly username: string;
  readonly passwordCredId?: string | null;
  readonly useTls: boolean;
  readonly caCertFile?: string | null;
  readonly timeoutMs: number;
}

export interface ServerProfileDto {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly serverAddr: string;
  readonly serverPort: number;
  readonly user?: string | null;
  readonly tags: readonly string[];
  readonly authMethod: AuthMethod;
  readonly tokenCredId?: string | null;
  readonly oidc?: OidcConfigDto | null;
  readonly dnsServer?: string | null;
  readonly natHoleStunServer?: string | null;
  readonly transport: TransportConfigDto;
  readonly dashboard?: DashboardConnectionConfigDto | null;
  readonly knownServerVersion?: string | null;
  readonly lastConnectedAtMs?: number | null;
  readonly lastDiagnosticStatus?: string | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface HealthCheckConfigDto {
  readonly checkType?: string | null;
  readonly timeoutSeconds?: number | null;
  readonly maxFailed?: number | null;
  readonly intervalSeconds?: number | null;
  readonly path?: string | null;
}

export interface ProxyPluginConfigDto {
  readonly pluginType: ProxyPluginType;
  readonly httpUser?: string | null;
  readonly httpPasswordCredId?: string | null;
  readonly socksUser?: string | null;
  readonly socksPasswordCredId?: string | null;
  readonly localPath?: string | null;
  readonly stripPrefix?: string | null;
  readonly localAddr?: string | null;
  readonly crtPath?: string | null;
  readonly keyPath?: string | null;
  readonly hostHeaderRewrite?: string | null;
  readonly unixPath?: string | null;
  readonly extra: Record<string, unknown>;
}

export interface ProxyConfigDto {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly proxyType: ProxyType;
  readonly localIp: string;
  readonly localPort?: number | null;
  readonly remotePort?: number | null;
  readonly customDomains: readonly string[];
  readonly subdomain?: string | null;
  readonly locations: readonly string[];
  readonly httpUser?: string | null;
  readonly httpPasswordCredId?: string | null;
  readonly hostHeaderRewrite?: string | null;
  readonly requestHeaders: Record<string, string>;
  readonly responseHeaders: Record<string, string>;
  readonly routeByHttpUser?: string | null;
  readonly multiplexer?: string | null;
  readonly secretKeyCredId?: string | null;
  readonly allowUsers: readonly string[];
  readonly useEncryption: boolean;
  readonly useCompression: boolean;
  readonly bandwidthLimit?: string | null;
  readonly bandwidthLimitMode?: string | null;
  readonly group?: string | null;
  readonly groupKeyCredId?: string | null;
  readonly proxyProtocolVersion?: string | null;
  readonly healthCheck?: HealthCheckConfigDto | null;
  readonly plugin?: ProxyPluginConfigDto | null;
  readonly metadatas: Record<string, string>;
  readonly annotations: Record<string, string>;
  readonly unknownFields: Record<string, unknown>;
}

export interface VisitorConfigDto {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly visitorType: VisitorType;
  readonly serverName: string;
  readonly serverUser?: string | null;
  readonly secretKeyCredId?: string | null;
  readonly bindAddr: string;
  readonly bindPort: number;
  readonly fallbackTo?: string | null;
  readonly fallbackTimeoutMs?: number | null;
  readonly keepTunnelOpen?: boolean | null;
  readonly maxRetriesAnHour?: number | null;
  readonly minRetryInterval?: number | null;
  readonly useEncryption: boolean;
  readonly useCompression: boolean;
  readonly unknownFields: Record<string, unknown>;
}

export interface ReconnectPolicyDto {
  readonly loginFailExit: boolean;
  readonly autoRestartOnCrash: boolean;
  readonly maxRetries: number;
  readonly initialBackoffSecs: number;
  readonly maxBackoffSecs: number;
  readonly stabilityResetSecs: number;
}

export interface LogPolicyDto {
  readonly level: string;
  readonly maxDays: number;
  readonly disablePrintColor: boolean;
}

export interface FrpcProfileDto {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly enabled: boolean;
  readonly favorite: boolean;
  readonly groupName: string;
  readonly environment: string;
  readonly tags: readonly string[];
  readonly serverId?: string | null;
  readonly standaloneServerAddr?: string | null;
  readonly standaloneServerPort?: number | null;
  readonly standaloneAuthMethod?: AuthMethod | null;
  readonly standaloneTokenCredId?: string | null;
  readonly standaloneTransport?: TransportConfigDto | null;
  readonly versionId?: string | null;
  readonly runMode: ProfileRunMode;
  readonly startupPolicy: ProfileStartupPolicy;
  readonly workDir?: string | null;
  readonly configFormat: ConfigFormat;
  readonly enableAdminApi: boolean;
  readonly preferredAdminPort?: number | null;
  readonly includes: readonly string[];
  readonly featureGates: Record<string, boolean>;
  readonly metadatas: Record<string, string>;
  readonly logPolicy: LogPolicyDto;
  readonly reconnectPolicy: ReconnectPolicyDto;
  readonly proxies: readonly ProxyConfigDto[];
  readonly visitors: readonly VisitorConfigDto[];
  readonly unknownFields: Record<string, unknown>;
  readonly rawSourceOverride?: string | null;
  readonly hasUnrepresentableSource: boolean;
  readonly pendingRestart: boolean;
  readonly configRevision: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface InstalledVersionRecordDto {
  readonly id: string;
  readonly version: string;
  readonly tagName: string;
  readonly arch: string;
  readonly binaryPath: string;
  readonly sourceKind: string;
  readonly sourceUrl?: string | null;
  readonly sha256: string;
  readonly officialDigest?: string | null;
  readonly officialVerified: boolean;
  readonly verificationNote: string;
  readonly isPrerelease: boolean;
  readonly isDefault: boolean;
  readonly installedAtMs: number;
}

export interface CredentialMetadataDto {
  readonly id: string;
  readonly label: string;
  readonly kind: CredentialKind;
  readonly backend: CredentialStorageBackend;
  readonly targetName: string;
  readonly hasSecret: boolean;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface ProxyHealthBreakdownDto {
  readonly registration: string;
  readonly localService: string;
  readonly tunnel: string;
  readonly externalReachability: string;
  readonly healthCheck: string;
  readonly grade: ProxyHealthGrade;
  readonly detail?: string | null;
}

export interface ProxyRuntimeStatusDto {
  readonly name: string;
  readonly proxyType: string;
  readonly state: ProxyRunState;
  readonly err?: string | null;
  readonly localAddr?: string | null;
  readonly remoteAddr?: string | null;
  readonly plugin?: string | null;
  readonly health: ProxyHealthBreakdownDto;
  readonly todayTrafficInBytes?: number | null;
  readonly todayTrafficOutBytes?: number | null;
  readonly curConns?: number | null;
  readonly dataSource: string;
}

export interface ProfileRuntimeStateDto {
  readonly profileId: string;
  readonly profileName: string;
  readonly processState: ProcessRunState;
  readonly connectionState: ConnectionState;
  readonly pid?: number | null;
  readonly creationTime100ns?: number | null;
  readonly binaryPath?: string | null;
  readonly binaryVersion?: string | null;
  readonly adminPort?: number | null;
  readonly startedAtMs?: number | null;
  readonly lastConnectedAtMs?: number | null;
  readonly exitCode?: number | null;
  readonly restartCount: number;
  readonly lastError?: string | null;
  readonly matchedDiagnosticRuleId?: string | null;
  readonly cpuPercent?: number | null;
  readonly memoryBytes?: number | null;
  readonly threadCount?: number | null;
  readonly handleCount?: number | null;
  readonly pendingRestart: boolean;
  readonly proxies: readonly ProxyRuntimeStatusDto[];
}

export interface ExternalFrpcProcessDto {
  readonly pid: number;
  readonly name: string;
  readonly exePath?: string | null;
  readonly commandLine?: string | null;
  readonly cpuPercent?: number | null;
  readonly memoryBytes?: number | null;
}

export interface FrpServiceStatusDto {
  readonly serviceId: string;
  readonly serviceName: string;
  readonly installed: boolean;
  readonly state: string;
  readonly startType: string;
  readonly pid?: number | null;
  readonly accountName?: string | null;
  readonly binaryPath?: string | null;
  readonly serviceDir: string;
  readonly lastError?: string | null;
  readonly accessDenied: boolean;
}

export interface OperationHistoryRowDto {
  readonly id: number;
  readonly targetKind: string;
  readonly targetId: string;
  readonly targetName: string;
  readonly action: string;
  readonly outcome: string;
  readonly detail: string;
  readonly createdAtMs: number;
}

export interface ConfigHistoryRowDto {
  readonly id: number;
  readonly profileId: string;
  readonly format: string;
  readonly summary: string;
  readonly sourceRedacted: string;
  readonly createdAtMs: number;
  readonly isLastKnownGood: boolean;
}

export interface FrpWorkspaceSnapshotDto {
  readonly servers: readonly ServerProfileDto[];
  readonly profiles: readonly FrpcProfileDto[];
  readonly versions: readonly InstalledVersionRecordDto[];
  readonly credentials: readonly CredentialMetadataDto[];
  readonly runtimes: readonly ProfileRuntimeStateDto[];
  readonly externalProcesses: readonly ExternalFrpcProcessDto[];
  readonly serviceStatuses: readonly FrpServiceStatusDto[];
  readonly operations: readonly OperationHistoryRowDto[];
  readonly hostArch: string;
}

export interface ReleaseAssetDto {
  readonly name: string;
  readonly arch: string;
  readonly downloadUrl: string;
  readonly sizeBytes: number;
  readonly officialDigest?: string | null;
}

export interface ReleaseInfoDto {
  readonly tagName: string;
  readonly version: string;
  readonly name: string;
  readonly prerelease: boolean;
  readonly publishedAt: string;
  readonly htmlUrl: string;
  readonly body: string;
  readonly checksumsUrl?: string | null;
  readonly assets: readonly ReleaseAssetDto[];
}

export interface FrpMirrorProbeTargetDto {
  readonly id: string;
  readonly label: string;
  readonly mirrorUrl?: string | null;
}

export interface FrpMirrorProbeResultDto {
  readonly id: string;
  readonly label: string;
  readonly mirrorUrl?: string | null;
  readonly listReachable: boolean;
  readonly listStatus?: number | null;
  readonly downloadReachable: boolean;
  readonly downloadStatus?: number | null;
  readonly latencyMs?: number | null;
  readonly errorDetail?: string | null;
}

export interface FrpDownloadProgressDto {
  readonly taskId: string;
  readonly version: string;
  readonly arch: string;
  readonly stage: string;
  readonly downloadedBytes: number;
  readonly totalBytes?: number | null;
  readonly speedBps: number;
  readonly sourceUrl: string;
}

export interface BinaryHealthDto {
  readonly versionId: string;
  readonly exists: boolean;
  readonly detectedVersion?: string | null;
  readonly actualSha256?: string | null;
  readonly hashMatchesRecord: boolean;
  readonly possiblyQuarantined: boolean;
  readonly messageKey: string;
}

export interface VersionCapabilitiesDto {
  readonly versionLabel: string;
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly isCustomUnknown: boolean;
  readonly supportsToml: boolean;
  readonly supportsYaml: boolean;
  readonly supportsJson: boolean;
  readonly supportsIniOnly: boolean;
  readonly supportsVerifyCmd: boolean;
  readonly supportsReloadCmd: boolean;
  readonly supportsWebServer: boolean;
  readonly supportsFeatureGates: boolean;
  readonly supportsStoreApi: boolean;
  readonly supportsHotCertReload: boolean;
  readonly supportedProxyTypes: readonly string[];
  readonly supportedVisitorTypes: readonly string[];
  readonly supportedTransports: readonly string[];
  readonly supportedPlugins: readonly string[];
}

export interface ValidationIssueDto {
  readonly layer: string;
  readonly severity: string;
  readonly field?: string | null;
  readonly line?: number | null;
  readonly messageKey: string;
  readonly rawDetail?: string | null;
  readonly params?: Record<string, unknown> | null;
}

export interface ValidationReportDto {
  readonly valid: boolean;
  readonly ranFrpcVerify: boolean;
  readonly frpcVerifyOutput?: string | null;
  readonly issues: readonly ValidationIssueDto[];
}

export interface ImportPreviewDto {
  readonly detectedFormat: ConfigFormat;
  readonly detectedLegacyIni: boolean;
  readonly profile: FrpcProfileDto;
  readonly serverCandidate?: ServerProfileDto | null;
  readonly extractedSecretFields: readonly string[];
  readonly migratedNotes: readonly string[];
  readonly unmigratedIniKeys: readonly string[];
  readonly warnings: readonly string[];
  readonly normalizedTomlPreview: string;
  readonly nameConflict: boolean;
}

export interface ExportResultDto {
  readonly filePath: string;
  readonly mode: string;
  readonly includedSecrets: boolean;
  readonly bytesWritten: number;
}

export interface FrpLogEntryDto {
  readonly seq: number;
  readonly profileId: string;
  readonly tsMs: number;
  readonly level: string;
  readonly source: string;
  readonly proxyName?: string | null;
  readonly message: string;
  readonly diagnosticHintId?: string | null;
}

export interface DiagnosticRuleMatchDto {
  readonly ruleId: string;
  readonly titleKey: string;
  readonly signature: string;
  readonly causesKeys: readonly string[];
  readonly configPointers: readonly string[];
  readonly actionsKeys: readonly string[];
  readonly docUrl: string;
  readonly requiresUserAction: boolean;
}

export interface DiagnosticCheckItemDto {
  readonly stage: string;
  readonly id: string;
  readonly titleKey: string;
  readonly status: string;
  readonly observedFact: string;
  readonly possibleCause?: string | null;
  readonly recommendedAction?: string | null;
  readonly durationMs?: number | null;
}

export interface DiagnosticReportDto {
  readonly profileId: string;
  readonly ranAtMs: number;
  readonly overallStatus: string;
  readonly checks: readonly DiagnosticCheckItemDto[];
  readonly matchedRules: readonly DiagnosticRuleMatchDto[];
  readonly rttMs?: number | null;
}

export interface FrpsProxyDto {
  readonly name: string;
  readonly proxyType: string;
  readonly status: string;
  readonly remotePort: number | null;
  readonly curConns: number | null;
  readonly todayTrafficIn: number | null;
  readonly todayTrafficOut: number | null;
}

export interface FrpsTrafficDto {
  readonly name: string;
  readonly trafficIn: readonly number[];
  readonly trafficOut: readonly number[];
}

export interface FrpsDashboardSnapshotDto {
  readonly serverId: string;
  readonly version?: string | null;
  readonly clientCounts?: number | null;
  readonly totalTrafficIn?: number | null;
  readonly totalTrafficOut?: number | null;
  readonly curConns?: number | null;
  readonly missingTypes: readonly string[];
  readonly proxies: readonly FrpsProxyDto[];
  readonly fetchedAtMs: number;
}

export interface FrpTemplateDto {
  readonly id: string;
  readonly category: string;
  readonly titleKey: string;
  readonly descKey: string;
  readonly securityWarningKey?: string | null;
  readonly recommendsPrivateMode: boolean;
  readonly proxyType: string;
  readonly defaultLocalIp: string;
  readonly defaultLocalPort: number;
  readonly defaultRemotePort?: number | null;
  readonly suggestedDomains: readonly string[];
  readonly suggestedNotesKey: string;
}

export interface BatchActionItemResultDto {
  readonly profileId: string;
  readonly profileName: string;
  readonly ok: boolean;
  readonly errorMessage?: string | null;
}

export type FrpProxyMode = 'system' | 'direct' | 'custom';

export interface FrpNetworkOptionsDto {
  readonly proxyMode?: FrpProxyMode;
  readonly customProxyUrl?: string | null;
  readonly mirrorUrl?: string | null;
}

export interface DownloadVersionRequestDto {
  readonly tagName: string;
  readonly version: string;
  readonly arch: string;
  readonly assetName: string;
  readonly downloadUrl: string;
  readonly mirrorUrl?: string | null;
  readonly checksumsUrl?: string | null;
  readonly officialDigest?: string | null;
  readonly prerelease: boolean;
  readonly setAsDefault: boolean;
  readonly binariesDir?: string | null;
  readonly proxyMode?: FrpProxyMode;
  readonly customProxyUrl?: string | null;
}

export interface DownloadByVersionRequestDto {
  readonly version: string;
  readonly arch?: string | null;
  readonly mirrorUrl?: string | null;
  readonly setAsDefault: boolean;
  readonly binariesDir?: string | null;
  readonly proxyMode?: FrpProxyMode;
  readonly customProxyUrl?: string | null;
}

export interface MigrateBinariesResultDto {
  readonly targetDir: string;
  readonly migratedCount: number;
  readonly skippedCount: number;
  readonly failedItems: readonly string[];
}

export function invokeFrpGetWorkspaceSnapshot(
  opts?: IpcInvokeOptions,
): Promise<FrpWorkspaceSnapshotDto> {
  return invokeIpc<FrpWorkspaceSnapshotDto>('frp_get_workspace_snapshot', undefined, opts);
}

export function invokeFrpSaveServer(
  server: ServerProfileDto,
  opts?: IpcInvokeOptions,
): Promise<ServerProfileDto> {
  return invokeIpc<ServerProfileDto, { server: ServerProfileDto }>(
    'frp_save_server',
    { server },
    opts,
  );
}

export function invokeFrpDeleteServer(serverId: string, opts?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { serverId: string }>('frp_delete_server', { serverId }, opts);
}

export function invokeFrpSaveProfile(
  profile: FrpcProfileDto,
  summary?: string,
  opts?: IpcInvokeOptions,
): Promise<FrpcProfileDto> {
  return invokeIpc<FrpcProfileDto, { profile: FrpcProfileDto; summary?: string }>(
    'frp_save_profile',
    { profile, summary },
    opts,
  );
}

export function invokeFrpDeleteProfile(profileId: string, opts?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { profileId: string }>('frp_delete_profile', { profileId }, opts);
}

export function invokeFrpSaveCredential(
  args: { id: string; label: string; kind: CredentialKind; secretValue: string },
  opts?: IpcInvokeOptions,
): Promise<CredentialMetadataDto> {
  return invokeIpc<CredentialMetadataDto, typeof args>('frp_save_credential', args, opts);
}

export function invokeFrpRevealCredential(
  id: string,
  opts?: IpcInvokeOptions,
): Promise<string | null> {
  return invokeIpc<string | null, { id: string }>('frp_reveal_credential', { id }, opts);
}

export function invokeFrpDeleteCredential(id: string, opts?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { id: string }>('frp_delete_credential', { id }, opts);
}

export function invokeFrpGetVersionCapabilities(
  versionLabel?: string | null,
  opts?: IpcInvokeOptions,
): Promise<VersionCapabilitiesDto> {
  return invokeIpc<VersionCapabilitiesDto, { versionLabel?: string | null }>(
    'frp_get_version_capabilities',
    { versionLabel },
    opts,
  );
}

export function invokeFrpFetchReleases(
  includePrereleases: boolean,
  forceRefresh: boolean,
  network?: FrpNetworkOptionsDto,
  opts?: IpcInvokeOptions,
): Promise<readonly ReleaseInfoDto[]> {
  return invokeIpc<
    readonly ReleaseInfoDto[],
    { includePrereleases: boolean; forceRefresh: boolean; network?: FrpNetworkOptionsDto }
  >(
    'frp_fetch_releases',
    { includePrereleases, forceRefresh, network },
    { timeoutMs: 25_000, ...opts },
  );
}

export function invokeFrpProbeMirrors(
  targets: readonly FrpMirrorProbeTargetDto[],
  network?: FrpNetworkOptionsDto,
  opts?: IpcInvokeOptions,
): Promise<readonly FrpMirrorProbeResultDto[]> {
  return invokeIpc<
    readonly FrpMirrorProbeResultDto[],
    { targets: readonly FrpMirrorProbeTargetDto[]; network?: FrpNetworkOptionsDto }
  >('frp_probe_mirrors', { targets, network }, { timeoutMs: 20_000, ...opts });
}

export function invokeFrpDownloadInstallVersion(
  request: DownloadVersionRequestDto,
  opts?: IpcInvokeOptions,
): Promise<InstalledVersionRecordDto> {
  return invokeIpc<InstalledVersionRecordDto, { request: DownloadVersionRequestDto }>(
    'frp_download_install_version',
    { request },
    { timeoutMs: 300_000, ...opts },
  );
}

export function invokeFrpDownloadByVersion(
  request: DownloadByVersionRequestDto,
  opts?: IpcInvokeOptions,
): Promise<InstalledVersionRecordDto> {
  return invokeIpc<InstalledVersionRecordDto, { request: DownloadByVersionRequestDto }>(
    'frp_download_by_version',
    { request },
    { timeoutMs: 300_000, ...opts },
  );
}

export function invokeFrpImportLocalBinary(
  setAsDefault: boolean,
  binariesDir?: string | null,
  opts?: IpcInvokeOptions,
): Promise<InstalledVersionRecordDto | null> {
  return invokeIpc<
    InstalledVersionRecordDto | null,
    { setAsDefault: boolean; binariesDir?: string | null }
  >('frp_import_local_binary', { setAsDefault, binariesDir }, { timeoutMs: 120_000, ...opts });
}

export function invokeFrpGetDefaultBinariesDir(opts?: IpcInvokeOptions): Promise<string> {
  return invokeIpc<string>('frp_get_default_binaries_dir', undefined, opts);
}

export function invokeFrpValidateBinariesDir(
  path: string,
  opts?: IpcInvokeOptions,
): Promise<string> {
  return invokeIpc<string, { path: string }>('frp_validate_binaries_dir', { path }, opts);
}

export function invokeFrpPickBinariesDirectory(
  title?: string,
  opts?: IpcInvokeOptions,
): Promise<string | null> {
  return invokeIpc<string | null, { title?: string }>(
    'frp_pick_binaries_directory',
    { title },
    { timeoutMs: 120_000, ...opts },
  );
}

export function invokeFrpMigrateBinaries(
  targetDir?: string | null,
  opts?: IpcInvokeOptions,
): Promise<MigrateBinariesResultDto> {
  return invokeIpc<MigrateBinariesResultDto, { targetDir?: string | null }>(
    'frp_migrate_binaries',
    { targetDir },
    { timeoutMs: 120_000, ...opts },
  );
}

export function invokeFrpSetDefaultVersion(
  versionId: string,
  opts?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { versionId: string }>('frp_set_default_version', { versionId }, opts);
}

export function invokeFrpRemoveVersion(
  versionId: string,
  binariesDir?: string | null,
  opts?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { versionId: string; binariesDir?: string | null }>(
    'frp_remove_version',
    { versionId, binariesDir },
    opts,
  );
}

export function invokeFrpCheckBinaryHealth(
  versionId: string,
  opts?: IpcInvokeOptions,
): Promise<BinaryHealthDto> {
  return invokeIpc<BinaryHealthDto, { versionId: string }>(
    'frp_check_binary_health',
    { versionId },
    opts,
  );
}

export function invokeFrpRenderProfileSource(
  profile: FrpcProfileDto,
  format?: ConfigFormat,
  opts?: IpcInvokeOptions,
): Promise<string> {
  return invokeIpc<string, { profile: FrpcProfileDto; format?: ConfigFormat }>(
    'frp_render_profile_source',
    { profile, format },
    opts,
  );
}

export function invokeFrpApplyProfileSource(
  profileId: string,
  source: string,
  format: ConfigFormat,
  summary?: string,
  opts?: IpcInvokeOptions,
): Promise<FrpcProfileDto> {
  return invokeIpc<
    FrpcProfileDto,
    { profileId: string; source: string; format: ConfigFormat; summary?: string }
  >('frp_apply_profile_source', { profileId, source, format, summary }, opts);
}

export function invokeFrpValidateProfile(
  profile: FrpcProfileDto,
  sourceOverride?: string | null,
  runFrpcVerify = true,
  opts?: IpcInvokeOptions,
): Promise<ValidationReportDto> {
  return invokeIpc<
    ValidationReportDto,
    { profile: FrpcProfileDto; sourceOverride?: string | null; runFrpcVerify: boolean }
  >(
    'frp_validate_profile',
    { profile, sourceOverride, runFrpcVerify },
    { timeoutMs: 15_000, ...opts },
  );
}

export function invokeFrpPreviewImportSource(
  source: string,
  formatHint?: ConfigFormat,
  filename?: string,
  opts?: IpcInvokeOptions,
): Promise<ImportPreviewDto> {
  return invokeIpc<
    ImportPreviewDto,
    { source: string; formatHint?: ConfigFormat; filename?: string }
  >('frp_preview_import_source', { source, formatHint, filename }, opts);
}

export function invokeFrpPickAndPreviewImportFile(
  bundlePassword?: string,
  opts?: IpcInvokeOptions,
): Promise<ImportPreviewDto | null> {
  return invokeIpc<ImportPreviewDto | null, { bundlePassword?: string }>(
    'frp_pick_and_preview_import_file',
    { bundlePassword },
    { timeoutMs: 120_000, ...opts },
  );
}

export function invokeFrpCommitImport(
  args: {
    source: string;
    formatHint?: ConfigFormat;
    filename?: string;
    profileNameOverride?: string;
    saveServer: boolean;
  },
  opts?: IpcInvokeOptions,
): Promise<FrpcProfileDto> {
  return invokeIpc<FrpcProfileDto, typeof args>('frp_commit_import', args, opts);
}

export function invokeFrpExportProfile(
  args: {
    profileId: string;
    mode: 'safe' | 'native' | 'encrypted';
    includeSecrets: boolean;
    bundlePassword?: string;
  },
  opts?: IpcInvokeOptions,
): Promise<ExportResultDto | null> {
  return invokeIpc<ExportResultDto | null, typeof args>('frp_export_profile', args, {
    timeoutMs: 120_000,
    ...opts,
  });
}

export function invokeFrpStartProfile(
  profileId: string,
  opts?: IpcInvokeOptions,
): Promise<ProfileRuntimeStateDto> {
  return invokeIpc<ProfileRuntimeStateDto, { profileId: string }>(
    'frp_start_profile',
    { profileId },
    { timeoutMs: 15_000, ...opts },
  );
}

export function invokeFrpStopProfile(
  profileId: string,
  opts?: IpcInvokeOptions,
): Promise<ProfileRuntimeStateDto> {
  return invokeIpc<ProfileRuntimeStateDto, { profileId: string }>(
    'frp_stop_profile',
    { profileId },
    { timeoutMs: 15_000, ...opts },
  );
}

export function invokeFrpRestartProfile(
  profileId: string,
  opts?: IpcInvokeOptions,
): Promise<ProfileRuntimeStateDto> {
  return invokeIpc<ProfileRuntimeStateDto, { profileId: string }>(
    'frp_restart_profile',
    { profileId },
    { timeoutMs: 20_000, ...opts },
  );
}

export function invokeFrpReloadProfile(
  profileId: string,
  opts?: IpcInvokeOptions,
): Promise<ProfileRuntimeStateDto> {
  return invokeIpc<ProfileRuntimeStateDto, { profileId: string }>(
    'frp_reload_profile',
    { profileId },
    { timeoutMs: 15_000, ...opts },
  );
}

export function invokeFrpBatchProfileAction(
  profileIds: readonly string[],
  action: 'start' | 'stop' | 'restart',
  opts?: IpcInvokeOptions,
): Promise<readonly BatchActionItemResultDto[]> {
  return invokeIpc<
    readonly BatchActionItemResultDto[],
    { profileIds: readonly string[]; action: string }
  >('frp_batch_profile_action', { profileIds, action }, { timeoutMs: 60_000, ...opts });
}

export function invokeFrpGetLogs(
  profileId?: string,
  limit?: number,
  opts?: IpcInvokeOptions,
): Promise<readonly FrpLogEntryDto[]> {
  return invokeIpc<readonly FrpLogEntryDto[], { profileId?: string; limit?: number }>(
    'frp_get_logs',
    { profileId, limit },
    opts,
  );
}

export function invokeFrpClearLogs(profileId?: string, opts?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { profileId?: string }>('frp_clear_logs', { profileId }, opts);
}

export function invokeFrpExportLogs(
  profileId?: string,
  opts?: IpcInvokeOptions,
): Promise<string | null> {
  return invokeIpc<string | null, { profileId?: string }>(
    'frp_export_logs',
    { profileId },
    { timeoutMs: 120_000, ...opts },
  );
}

export function invokeFrpRunDiagnostics(
  profileId: string,
  opts?: IpcInvokeOptions,
): Promise<DiagnosticReportDto> {
  return invokeIpc<DiagnosticReportDto, { profileId: string }>(
    'frp_run_diagnostics',
    { profileId },
    { timeoutMs: 30_000, ...opts },
  );
}

export function invokeFrpFetchServerDashboard(
  serverId: string,
  opts?: IpcInvokeOptions,
): Promise<FrpsDashboardSnapshotDto> {
  return invokeIpc<FrpsDashboardSnapshotDto, { serverId: string }>(
    'frp_fetch_server_dashboard',
    { serverId },
    { timeoutMs: 33_000, ...opts },
  );
}

export function invokeFrpTestServerDashboard(
  dashboard: DashboardConnectionConfigDto,
  opts?: IpcInvokeOptions,
) {
  return invokeIpc<string, { dashboard: DashboardConnectionConfigDto }>(
    'frp_test_server_dashboard',
    { dashboard },
    { timeoutMs: 17000, ...opts },
  );
}

export function invokeFrpFetchProxyTraffic(
  serverId: string,
  name: string,
  opts?: IpcInvokeOptions,
) {
  return invokeIpc<FrpsTrafficDto, { serverId: string; name: string }>(
    'frp_fetch_proxy_traffic',
    { serverId, name },
    { timeoutMs: 17000, ...opts },
  );
}

export function invokeFrpListTemplates(
  opts?: IpcInvokeOptions,
): Promise<readonly FrpTemplateDto[]> {
  return invokeIpc<readonly FrpTemplateDto[]>('frp_list_templates', undefined, opts);
}

export function invokeFrpListProfileHistory(
  profileId: string,
  opts?: IpcInvokeOptions,
): Promise<{ readonly history: readonly ConfigHistoryRowDto[] }> {
  return invokeIpc<{ readonly history: readonly ConfigHistoryRowDto[] }, { profileId: string }>(
    'frp_list_profile_history',
    { profileId },
    opts,
  );
}

export function invokeFrpMarkLastKnownGood(
  profileId: string,
  opts?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { profileId: string }>('frp_mark_last_known_good', { profileId }, opts);
}

export function invokeFrpRestoreConfigHistory(
  historyId: number,
  opts?: IpcInvokeOptions,
): Promise<FrpcProfileDto> {
  return invokeIpc<FrpcProfileDto, { historyId: number }>(
    'frp_restore_config_history',
    { historyId },
    opts,
  );
}

export function invokeFrpPickDirectory(
  title?: string,
  opts?: IpcInvokeOptions,
): Promise<string | null> {
  return invokeIpc<string | null, { title?: string }>(
    'frp_pick_directory',
    { title },
    { timeoutMs: 120_000, ...opts },
  );
}

export function invokeFrpOpenDataDir(
  subdir?: 'binaries' | 'logs' | 'backups',
  binariesDir?: string | null,
  opts?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { subdir?: string; binariesDir?: string | null }>(
    'frp_open_data_dir',
    { subdir, binariesDir },
    opts,
  );
}

export function invokeFrpGetServiceStatus(
  serviceId: string,
  opts?: IpcInvokeOptions,
): Promise<FrpServiceStatusDto> {
  return invokeIpc<FrpServiceStatusDto, { serviceId: string }>(
    'frp_get_service_status',
    { serviceId },
    opts,
  );
}

export function invokeFrpServiceAction(
  profileId: string,
  action: 'install' | 'uninstall' | 'start' | 'stop' | 'restart' | 'set-start-type',
  startType?: 'auto' | 'manual' | 'disabled',
  opts?: IpcInvokeOptions,
): Promise<FrpServiceStatusDto> {
  return invokeIpc<FrpServiceStatusDto, { profileId: string; action: string; startType?: string }>(
    'frp_service_action',
    { profileId, action, startType },
    { timeoutMs: 120_000, ...opts },
  );
}

export function invokeFrpScanExternalProcesses(
  opts?: IpcInvokeOptions,
): Promise<readonly ExternalFrpcProcessDto[]> {
  return invokeIpc<readonly ExternalFrpcProcessDto[]>(
    'frp_scan_external_processes',
    undefined,
    opts,
  );
}
