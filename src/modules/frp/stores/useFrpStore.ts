import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { create } from 'zustand';
import {
  invokeFrpApplyProfileSource,
  invokeFrpBatchProfileAction,
  invokeFrpCheckBinaryHealth,
  invokeFrpClearLogs,
  invokeFrpCommitImport,
  invokeFrpDeleteCredential,
  invokeFrpDeleteProfile,
  invokeFrpDeleteServer,
  invokeFrpDownloadByVersion,
  invokeFrpDownloadInstallVersion,
  invokeFrpExportLogs,
  invokeFrpExportProfile,
  invokeFrpFetchReleases,
  invokeFrpFetchServerDashboard,
  invokeFrpGetDefaultBinariesDir,
  invokeFrpGetLogs,
  invokeFrpGetServiceStatus,
  invokeFrpGetVersionCapabilities,
  invokeFrpGetWorkspaceSnapshot,
  invokeFrpImportLocalBinary,
  invokeFrpListProfileHistory,
  invokeFrpListTemplates,
  invokeFrpMarkLastKnownGood,
  invokeFrpMigrateBinaries,
  invokeFrpOpenDataDir,
  invokeFrpPickAndPreviewImportFile,
  invokeFrpPickBinariesDirectory,
  invokeFrpPickDirectory,
  invokeFrpPreviewImportSource,
  invokeFrpProbeMirrors,
  invokeFrpReloadProfile,
  invokeFrpRemoveVersion,
  invokeFrpRenderProfileSource,
  invokeFrpRestartProfile,
  invokeFrpRestoreConfigHistory,
  invokeFrpRevealCredential,
  invokeFrpRunDiagnostics,
  invokeFrpSaveCredential,
  invokeFrpSaveProfile,
  invokeFrpSaveServer,
  invokeFrpScanExternalProcesses,
  invokeFrpServiceAction,
  invokeFrpSetDefaultVersion,
  invokeFrpStartProfile,
  invokeFrpStopProfile,
  invokeFrpValidateProfile,
  isTauriRuntime,
  type BatchActionItemResultDto,
  type BinaryHealthDto,
  type ConfigHistoryRowDto,
  type CredentialKind,
  type CredentialMetadataDto,
  type DiagnosticReportDto,
  type DownloadByVersionRequestDto,
  type DownloadVersionRequestDto,
  type ExportResultDto,
  type ExternalFrpcProcessDto,
  type FrpDownloadProgressDto,
  type FrpLogEntryDto,
  type FrpMirrorProbeResultDto,
  type FrpMirrorProbeTargetDto,
  type FrpNetworkOptionsDto,
  type FrpServiceStatusDto,
  type FrpTemplateDto,
  type FrpWorkspaceSnapshotDto,
  type FrpcProfileDto,
  type FrpsDashboardSnapshotDto,
  type ImportPreviewDto,
  type InstalledVersionRecordDto,
  type MigrateBinariesResultDto,
  type OperationHistoryRowDto,
  type ProfileRuntimeStateDto,
  type ReleaseInfoDto,
  type ServerProfileDto,
  type ValidationReportDto,
  type VersionCapabilitiesDto,
} from '@/shared/ipc';
import { useNotificationStore, useSettingsStore } from '@/stores';
import { readFrpModuleSettings } from '../settings/registerFrpSettings';
import {
  resolveEffectiveMirrorUrl,
  type FrpConsoleTab,
  type FrpInstanceSubTab,
  type FrpMetricPoint,
  type FrpServerSubTab,
  type FrpTabId,
  type FrpWorkspaceSection,
} from '../types/frpTypes';
import { appendSample, type TrafficSample } from '../utils/dashboard';
import { formatFrpErrorMessage } from '../utils/frpFormatters';

const pendingDashboards = new Map<string, Promise<FrpsDashboardSnapshotDto>>();

function getCurrentFrpBinaryAndNetworkConfig(): {
  binariesDir: string | null;
  network: FrpNetworkOptionsDto;
} {
  const cfg = readFrpModuleSettings(useSettingsStore.getState().moduleSettings);
  const mirrorUrl = resolveEffectiveMirrorUrl(cfg);
  return {
    binariesDir: cfg.binariesDir.trim() || null,
    network: {
      proxyMode: cfg.proxyMode,
      customProxyUrl: cfg.customProxyUrl.trim() || null,
      mirrorUrl: mirrorUrl || null,
    },
  };
}

interface FrpNotificationEventPayload {
  readonly profileId: string;
  readonly kind: string;
  readonly level: 'info' | 'success' | 'warning' | 'error';
  readonly detail: string;
}

interface FrpStoreState {
  activeTab: FrpTabId;
  workspaceSection: FrpWorkspaceSection;
  instanceSubTab: FrpInstanceSubTab;
  serverSubTab: FrpServerSubTab;
  consoleOpen: boolean;
  consoleTab: FrpConsoleTab;
  importExportOpen: boolean;
  importExportMode: 'import' | 'export';
  selectedProfileId: string | null;
  selectedServerId: string | null;
  loading: boolean;
  error: string | null;
  hostArch: string;

  servers: readonly ServerProfileDto[];
  profiles: readonly FrpcProfileDto[];
  versions: readonly InstalledVersionRecordDto[];
  credentials: readonly CredentialMetadataDto[];
  runtimes: readonly ProfileRuntimeStateDto[];
  externalProcesses: readonly ExternalFrpcProcessDto[];
  serviceStatuses: readonly FrpServiceStatusDto[];
  operations: readonly OperationHistoryRowDto[];

  releases: readonly ReleaseInfoDto[];
  releasesLoading: boolean;
  releasesError: string | null;
  mirrorProbeResults: readonly FrpMirrorProbeResultDto[];
  mirrorProbing: boolean;
  defaultBinariesDir: string | null;
  downloadProgress: FrpDownloadProgressDto | null;
  binaryHealthMap: Readonly<Record<string, BinaryHealthDto>>;
  capabilities: VersionCapabilitiesDto | null;

  logs: readonly FrpLogEntryDto[];
  templates: readonly FrpTemplateDto[];
  profileHistory: readonly ConfigHistoryRowDto[];
  diagnostics: DiagnosticReportDto | null;
  diagnosticsRunning: boolean;
  dashboardHistory: Readonly<Record<string, readonly TrafficSample[]>>;
  dashboardInterval: number;
  setDashboardInterval: (seconds: number) => void;
  dashboardByServer: Readonly<Record<string, FrpsDashboardSnapshotDto>>;
  metricHistory: readonly FrpMetricPoint[];
  lastBatchResults: readonly BatchActionItemResultDto[] | null;

  wizardOpen: boolean;

  setActiveTab: (tab: FrpTabId) => void;
  setWorkspaceSection: (section: FrpWorkspaceSection) => void;
  setInstanceSubTab: (subTab: FrpInstanceSubTab) => void;
  setServerSubTab: (subTab: FrpServerSubTab) => void;
  setConsoleOpen: (open: boolean) => void;
  setConsoleTab: (tab: FrpConsoleTab) => void;
  openConsole: (tab?: FrpConsoleTab) => void;
  openImportExport: (mode: 'import' | 'export') => void;
  setImportExportOpen: (open: boolean) => void;
  selectInstance: (profileId: string, subTab?: FrpInstanceSubTab) => void;
  setSelectedProfileId: (id: string | null) => void;
  setSelectedServerId: (id: string | null) => void;
  setWizardOpen: (open: boolean) => void;
  clearError: () => void;

  refreshWorkspace: () => Promise<void>;
  startEventBridge: () => Promise<() => void>;

  saveServer: (server: ServerProfileDto) => Promise<ServerProfileDto>;
  deleteServer: (serverId: string) => Promise<void>;

  saveProfile: (profile: FrpcProfileDto, summary?: string) => Promise<FrpcProfileDto>;
  deleteProfile: (profileId: string) => Promise<void>;

  saveCredential: (args: {
    id: string;
    label: string;
    kind: CredentialKind;
    secretValue: string;
  }) => Promise<CredentialMetadataDto>;
  revealCredential: (id: string) => Promise<string | null>;
  deleteCredential: (id: string) => Promise<void>;

  fetchReleases: (
    includePrereleases: boolean,
    forceRefresh: boolean,
    networkOverride?: FrpNetworkOptionsDto,
  ) => Promise<void>;
  probeMirrors: (
    targets: readonly FrpMirrorProbeTargetDto[],
    networkOverride?: FrpNetworkOptionsDto,
  ) => Promise<readonly FrpMirrorProbeResultDto[]>;
  downloadInstallVersion: (req: DownloadVersionRequestDto) => Promise<InstalledVersionRecordDto>;
  downloadByVersion: (
    req: Omit<DownloadByVersionRequestDto, 'binariesDir' | 'proxyMode' | 'customProxyUrl'>,
  ) => Promise<InstalledVersionRecordDto>;
  importLocalBinary: (setAsDefault: boolean) => Promise<InstalledVersionRecordDto | null>;
  pickBinariesDirectory: () => Promise<string | null>;
  migrateBinaries: (targetDir?: string | null) => Promise<MigrateBinariesResultDto>;
  setDefaultVersion: (versionId: string) => Promise<void>;
  removeVersion: (versionId: string) => Promise<void>;
  checkBinaryHealth: (versionId: string) => Promise<BinaryHealthDto>;
  refreshCapabilities: (versionLabel?: string | null) => Promise<void>;

  renderProfileSource: (
    profile: FrpcProfileDto,
    format?: FrpcProfileDto['configFormat'],
  ) => Promise<string>;
  applyProfileSource: (
    profileId: string,
    source: string,
    format: FrpcProfileDto['configFormat'],
    summary?: string,
  ) => Promise<FrpcProfileDto>;
  validateProfile: (
    profile: FrpcProfileDto,
    sourceOverride?: string | null,
    runVerify?: boolean,
  ) => Promise<ValidationReportDto>;
  previewImportSource: (
    source: string,
    formatHint?: FrpcProfileDto['configFormat'],
    filename?: string,
  ) => Promise<ImportPreviewDto>;
  pickAndPreviewImportFile: (bundlePassword?: string) => Promise<ImportPreviewDto | null>;
  commitImport: (args: {
    source: string;
    formatHint?: FrpcProfileDto['configFormat'];
    filename?: string;
    profileNameOverride?: string;
    saveServer: boolean;
  }) => Promise<FrpcProfileDto>;
  exportProfile: (args: {
    profileId: string;
    mode: 'safe' | 'native' | 'encrypted';
    includeSecrets: boolean;
    bundlePassword?: string;
  }) => Promise<ExportResultDto | null>;

  startProfile: (profileId: string) => Promise<void>;
  stopProfile: (profileId: string) => Promise<void>;
  restartProfile: (profileId: string) => Promise<void>;
  reloadProfile: (profileId: string) => Promise<void>;
  batchProfileAction: (
    profileIds: readonly string[],
    action: 'start' | 'stop' | 'restart',
  ) => Promise<readonly BatchActionItemResultDto[]>;

  refreshLogs: (profileId?: string) => Promise<void>;
  clearLogs: (profileId?: string) => Promise<void>;
  exportLogs: (profileId?: string) => Promise<string | null>;

  runDiagnostics: (profileId: string) => Promise<DiagnosticReportDto>;
  fetchServerDashboard: (serverId: string) => Promise<FrpsDashboardSnapshotDto>;
  loadTemplates: () => Promise<void>;
  loadProfileHistory: (profileId: string) => Promise<void>;
  markLastKnownGood: (profileId: string) => Promise<void>;
  restoreConfigHistory: (historyId: number) => Promise<FrpcProfileDto>;
  pickDirectory: (title?: string) => Promise<string | null>;
  openDataDir: (subdir?: 'binaries' | 'logs' | 'backups') => Promise<void>;

  refreshServiceStatus: (serviceId: string) => Promise<FrpServiceStatusDto>;
  serviceAction: (
    profileId: string,
    action: 'install' | 'uninstall' | 'start' | 'stop' | 'restart' | 'set-start-type',
    startType?: 'auto' | 'manual' | 'disabled',
  ) => Promise<FrpServiceStatusDto>;
  scanExternalProcesses: () => Promise<void>;
}

function retainDashboards(state: FrpStoreState, servers: readonly ServerProfileDto[]) {
  const retained = new Set(
    servers
      .filter(
        (server) =>
          server.dashboard?.enabled &&
          state.servers.some(
            (prev) => prev.id === server.id && prev.updatedAtMs === server.updatedAtMs,
          ),
      )
      .map((server) => server.id),
  );
  return {
    dashboardByServer: Object.fromEntries(
      Object.entries(state.dashboardByServer).filter(([id]) => retained.has(id)),
    ),
    dashboardHistory: Object.fromEntries(
      Object.entries(state.dashboardHistory).filter(([id]) => retained.has(id)),
    ),
  };
}

function applySnapshot(
  snap: FrpWorkspaceSnapshotDto,
  prevSelectedProfile: string | null,
  prevSelectedServer: string | null,
) {
  const selectedProfileId =
    prevSelectedProfile && snap.profiles.some((p) => p.id === prevSelectedProfile)
      ? prevSelectedProfile
      : (snap.profiles[0]?.id ?? null);
  const selectedServerId =
    prevSelectedServer && snap.servers.some((s) => s.id === prevSelectedServer)
      ? prevSelectedServer
      : (snap.servers[0]?.id ?? null);
  return {
    servers: snap.servers,
    profiles: snap.profiles,
    versions: snap.versions,
    credentials: snap.credentials,
    runtimes: snap.runtimes,
    externalProcesses: snap.externalProcesses,
    serviceStatuses: snap.serviceStatuses,
    operations: snap.operations,
    hostArch: snap.hostArch,
    selectedProfileId,
    selectedServerId,
  };
}

export const useFrpStore = create<FrpStoreState>((set, get) => ({
  activeTab: 'overview',
  workspaceSection: 'overview',
  instanceSubTab: 'tunnels',
  serverSubTab: 'monitor',
  consoleOpen: false,
  consoleTab: 'logs',
  importExportOpen: false,
  importExportMode: 'import',
  selectedProfileId: null,
  selectedServerId: null,
  loading: false,
  error: null,
  hostArch: 'windows-amd64',

  servers: [],
  profiles: [],
  versions: [],
  credentials: [],
  runtimes: [],
  externalProcesses: [],
  serviceStatuses: [],
  operations: [],

  releases: [],
  releasesLoading: false,
  releasesError: null,
  mirrorProbeResults: [],
  mirrorProbing: false,
  defaultBinariesDir: null,
  downloadProgress: null,
  binaryHealthMap: {},
  capabilities: null,

  logs: [],
  templates: [],
  profileHistory: [],
  diagnostics: null,
  diagnosticsRunning: false,
  dashboardByServer: {},
  dashboardHistory: {},
  dashboardInterval: 5,
  setDashboardInterval: (dashboardInterval) => set({ dashboardInterval }),
  metricHistory: [],
  lastBatchResults: null,
  wizardOpen: false,

  setActiveTab: (tab) =>
    set((s) => {
      switch (tab) {
        case 'overview':
          return { activeTab: tab, workspaceSection: 'overview' };
        case 'profiles':
        case 'proxies':
          return { activeTab: tab, workspaceSection: 'instance', instanceSubTab: 'tunnels' };
        case 'editor':
          return { activeTab: tab, workspaceSection: 'instance', instanceSubTab: 'source' };
        case 'servers':
          return { activeTab: tab, workspaceSection: 'servers', serverSubTab: 'config' };
        case 'dashboard':
          return { activeTab: tab, workspaceSection: 'servers', serverSubTab: 'monitor' };
        case 'versions':
          return { activeTab: tab, workspaceSection: 'versions' };
        case 'logs':
          return {
            activeTab: tab,
            consoleOpen: true,
            consoleTab: 'logs',
            workspaceSection:
              s.workspaceSection === 'versions' || s.workspaceSection === 'servers'
                ? s.profiles.length > 0
                  ? 'instance'
                  : 'overview'
                : s.workspaceSection,
          };
      }
    }),
  setWorkspaceSection: (workspaceSection) =>
    set((s) => ({
      workspaceSection,
      activeTab:
        workspaceSection === 'overview'
          ? 'overview'
          : workspaceSection === 'servers'
            ? s.serverSubTab === 'monitor'
              ? 'dashboard'
              : 'servers'
            : workspaceSection === 'versions'
              ? 'versions'
              : s.instanceSubTab === 'source'
                ? 'editor'
                : 'proxies',
    })),
  setInstanceSubTab: (instanceSubTab) =>
    set({
      workspaceSection: 'instance',
      instanceSubTab,
      activeTab:
        instanceSubTab === 'source'
          ? 'editor'
          : instanceSubTab === 'settings'
            ? 'profiles'
            : 'proxies',
    }),
  setServerSubTab: (serverSubTab) =>
    set({
      workspaceSection: 'servers',
      serverSubTab,
      activeTab: serverSubTab === 'monitor' ? 'dashboard' : 'servers',
    }),
  setConsoleOpen: (consoleOpen) => set({ consoleOpen }),
  setConsoleTab: (consoleTab) => set({ consoleTab, consoleOpen: true }),
  openConsole: (tab) => set((s) => ({ consoleOpen: true, consoleTab: tab ?? s.consoleTab })),
  openImportExport: (mode) => set({ importExportMode: mode, importExportOpen: true }),
  setImportExportOpen: (importExportOpen) => set({ importExportOpen }),
  selectInstance: (profileId, subTab) =>
    set((s) => {
      const nextSub = subTab ?? s.instanceSubTab;
      return {
        selectedProfileId: profileId,
        workspaceSection: 'instance',
        instanceSubTab: nextSub,
        activeTab:
          nextSub === 'source' ? 'editor' : nextSub === 'settings' ? 'profiles' : 'proxies',
      };
    }),
  setSelectedProfileId: (id) => set({ selectedProfileId: id }),
  setSelectedServerId: (id) => set({ selectedServerId: id }),
  setWizardOpen: (open) => set({ wizardOpen: open }),
  clearError: () => set({ error: null }),

  refreshWorkspace: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    set({ loading: true, error: null });
    try {
      const [snap, defaultDir] = await Promise.all([
        invokeFrpGetWorkspaceSnapshot(),
        invokeFrpGetDefaultBinariesDir().catch(() => null),
      ]);
      set((s) => ({
        ...applySnapshot(snap, s.selectedProfileId, s.selectedServerId),
        ...retainDashboards(s, snap.servers),
        defaultBinariesDir: defaultDir ?? s.defaultBinariesDir,
        loading: false,
      }));
      const defVer = snap.versions.find((v) => v.isDefault) ?? snap.versions[0];
      void get().refreshCapabilities(defVer?.version ?? null);
    } catch (err) {
      set({ loading: false, error: formatFrpErrorMessage(err) });
    }
  },

  startEventBridge: async () => {
    if (!isTauriRuntime()) {
      return () => {};
    }
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];

    const fns = await Promise.all([
      listen<ProfileRuntimeStateDto[]>('frp:runtime-changed', (ev) => {
        if (disposed) return;
        const nextRuntimes = ev.payload;
        let totalCpu = 0;
        let totalMemBytes = 0;
        let runningCount = 0;
        for (const rt of nextRuntimes) {
          if (rt.processState === 'running' || rt.processState === 'starting') {
            runningCount += 1;
            totalCpu += rt.cpuPercent ?? 0;
            totalMemBytes += rt.memoryBytes ?? 0;
          }
        }
        set((s) => ({
          runtimes: nextRuntimes,
          metricHistory: [
            ...s.metricHistory.slice(-119),
            {
              tsMs: Date.now(),
              cpuPercent: totalCpu,
              memoryMb: totalMemBytes / (1024 * 1024),
              runningCount,
            },
          ],
        }));
      }),
      listen<FrpLogEntryDto[]>('frp:logs-batch', (ev) => {
        if (disposed) return;
        set((s) => {
          const merged = [...s.logs, ...ev.payload];
          return {
            logs: merged.length > 2000 ? merged.slice(merged.length - 2000) : merged,
          };
        });
      }),
      listen<FrpDownloadProgressDto>('frp:download-progress', (ev) => {
        if (disposed) return;
        const p = ev.payload;
        set({
          downloadProgress:
            p.stage === 'completed' || p.stage === 'cancelled' || p.stage === 'failed' ? null : p,
        });
      }),
      listen<FrpNotificationEventPayload>('frp:notification', (ev) => {
        if (disposed) return;
        const prof = get().profiles.find((p) => p.id === ev.payload.profileId);
        const title = prof ? `${prof.name}` : ev.payload.profileId;
        void useNotificationStore.getState().notify({
          title,
          message: ev.payload.detail,
          level: ev.payload.level,
          moduleId: 'frp',
          actionRoute: '/frp?tab=logs',
        });
      }),
    ]);

    unlisteners.push(...fns);
    return () => {
      disposed = true;
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  },

  saveServer: async (server) => {
    const saved = await invokeFrpSaveServer(server);
    await get().refreshWorkspace();
    set({ selectedServerId: saved.id });
    return saved;
  },

  deleteServer: async (serverId) => {
    await invokeFrpDeleteServer(serverId);
    await get().refreshWorkspace();
  },

  saveProfile: async (profile, summary) => {
    const saved = await invokeFrpSaveProfile(profile, summary);
    await get().refreshWorkspace();
    set({ selectedProfileId: saved.id });
    return saved;
  },

  deleteProfile: async (profileId) => {
    await invokeFrpDeleteProfile(profileId);
    await get().refreshWorkspace();
  },

  saveCredential: async (args) => {
    const meta = await invokeFrpSaveCredential(args);
    await get().refreshWorkspace();
    return meta;
  },

  revealCredential: async (id) => {
    return invokeFrpRevealCredential(id);
  },

  deleteCredential: async (id) => {
    await invokeFrpDeleteCredential(id);
    await get().refreshWorkspace();
  },

  fetchReleases: async (includePrereleases, forceRefresh, networkOverride) => {
    set({ releasesLoading: true, releasesError: null, error: null });
    try {
      const { network } = getCurrentFrpBinaryAndNetworkConfig();
      const releases = await invokeFrpFetchReleases(
        includePrereleases,
        forceRefresh,
        networkOverride ?? network,
      );
      set({ releases, releasesLoading: false, releasesError: null });
    } catch (err) {
      const msg = formatFrpErrorMessage(err);
      set({ releasesLoading: false, releasesError: msg, error: msg });
      throw err;
    }
  },

  probeMirrors: async (targets, networkOverride) => {
    const { network } = getCurrentFrpBinaryAndNetworkConfig();
    set({ mirrorProbing: true });
    try {
      const results = await invokeFrpProbeMirrors(targets, networkOverride ?? network);
      set({ mirrorProbeResults: results, mirrorProbing: false });
      return results;
    } catch (err) {
      set({ mirrorProbing: false });
      throw err;
    }
  },

  downloadInstallVersion: async (req) => {
    const { binariesDir, network } = getCurrentFrpBinaryAndNetworkConfig();
    try {
      const rec = await invokeFrpDownloadInstallVersion({
        ...req,
        binariesDir: req.binariesDir ?? binariesDir,
        proxyMode: req.proxyMode ?? network.proxyMode,
        customProxyUrl: req.customProxyUrl ?? network.customProxyUrl,
        mirrorUrl: req.mirrorUrl ?? network.mirrorUrl,
      });
      await get().refreshWorkspace();
      return rec;
    } finally {
      set({ downloadProgress: null });
    }
  },

  downloadByVersion: async (req) => {
    const { binariesDir, network } = getCurrentFrpBinaryAndNetworkConfig();
    try {
      const rec = await invokeFrpDownloadByVersion({
        ...req,
        binariesDir,
        proxyMode: network.proxyMode,
        customProxyUrl: network.customProxyUrl,
        mirrorUrl: req.mirrorUrl ?? network.mirrorUrl,
      });
      await get().refreshWorkspace();
      return rec;
    } finally {
      set({ downloadProgress: null });
    }
  },

  importLocalBinary: async (setAsDefault) => {
    const { binariesDir } = getCurrentFrpBinaryAndNetworkConfig();
    const rec = await invokeFrpImportLocalBinary(setAsDefault, binariesDir);
    if (rec) {
      await get().refreshWorkspace();
    }
    return rec;
  },

  pickBinariesDirectory: async () => {
    return invokeFrpPickBinariesDirectory();
  },

  migrateBinaries: async (targetDir) => {
    const { binariesDir } = getCurrentFrpBinaryAndNetworkConfig();
    const res = await invokeFrpMigrateBinaries(targetDir ?? binariesDir);
    await get().refreshWorkspace();
    return res;
  },

  setDefaultVersion: async (versionId) => {
    await invokeFrpSetDefaultVersion(versionId);
    await get().refreshWorkspace();
  },

  removeVersion: async (versionId) => {
    const { binariesDir } = getCurrentFrpBinaryAndNetworkConfig();
    await invokeFrpRemoveVersion(versionId, binariesDir);
    await get().refreshWorkspace();
  },

  checkBinaryHealth: async (versionId) => {
    const health = await invokeFrpCheckBinaryHealth(versionId);
    set((s) => ({
      binaryHealthMap: { ...s.binaryHealthMap, [versionId]: health },
    }));
    return health;
  },

  refreshCapabilities: async (versionLabel) => {
    if (!isTauriRuntime()) return;
    const caps = await invokeFrpGetVersionCapabilities(versionLabel);
    set({ capabilities: caps });
  },

  renderProfileSource: async (profile, format) => {
    return invokeFrpRenderProfileSource(profile, format);
  },

  applyProfileSource: async (profileId, source, format, summary) => {
    const updated = await invokeFrpApplyProfileSource(profileId, source, format, summary);
    await get().refreshWorkspace();
    set({ selectedProfileId: updated.id });
    return updated;
  },

  validateProfile: async (profile, sourceOverride, runVerify = true) => {
    return invokeFrpValidateProfile(profile, sourceOverride, runVerify);
  },

  previewImportSource: async (source, formatHint, filename) => {
    return invokeFrpPreviewImportSource(source, formatHint, filename);
  },

  pickAndPreviewImportFile: async (bundlePassword) => {
    const res = await invokeFrpPickAndPreviewImportFile(bundlePassword);
    if (res && !res.normalizedTomlPreview) {
      // Encrypted bundle committed directly
      await get().refreshWorkspace();
    }
    return res;
  },

  commitImport: async (args) => {
    const prof = await invokeFrpCommitImport(args);
    await get().refreshWorkspace();
    set({ selectedProfileId: prof.id });
    return prof;
  },

  exportProfile: async (args) => {
    return invokeFrpExportProfile(args);
  },

  startProfile: async (profileId) => {
    await invokeFrpStartProfile(profileId);
    await get().refreshWorkspace();
  },

  stopProfile: async (profileId) => {
    await invokeFrpStopProfile(profileId);
    await get().refreshWorkspace();
  },

  restartProfile: async (profileId) => {
    await invokeFrpRestartProfile(profileId);
    await get().refreshWorkspace();
  },

  reloadProfile: async (profileId) => {
    await invokeFrpReloadProfile(profileId);
    await get().refreshWorkspace();
  },

  batchProfileAction: async (profileIds, action) => {
    const results = await invokeFrpBatchProfileAction(profileIds, action);
    set({ lastBatchResults: results });
    await get().refreshWorkspace();
    return results;
  },

  refreshLogs: async (profileId) => {
    if (!isTauriRuntime()) return;
    const logs = await invokeFrpGetLogs(profileId, 1000);
    set({ logs });
  },

  clearLogs: async (profileId) => {
    await invokeFrpClearLogs(profileId);
    set((s) => ({
      logs: profileId ? s.logs.filter((l) => l.profileId !== profileId) : [],
    }));
  },

  exportLogs: async (profileId) => {
    return invokeFrpExportLogs(profileId);
  },

  runDiagnostics: async (profileId) => {
    set({ diagnosticsRunning: true });
    try {
      const report = await invokeFrpRunDiagnostics(profileId);
      set({ diagnostics: report, diagnosticsRunning: false });
      await get().refreshWorkspace();
      return report;
    } catch (err) {
      set({ diagnosticsRunning: false });
      throw err;
    }
  },

  fetchServerDashboard: async (serverId) => {
    const revision = get().servers.find((server) => server.id === serverId)?.updatedAtMs;
    const key = `${serverId}:${revision}`;
    const pending = pendingDashboards.get(key);
    if (pending) return pending;
    const request = invokeFrpFetchServerDashboard(serverId)
      .then((snap) => {
        if (
          get().servers.some(
            (server) =>
              server.id === serverId &&
              server.dashboard?.enabled &&
              server.updatedAtMs === revision,
          )
        ) {
          set((s) => ({
            dashboardByServer: { ...s.dashboardByServer, [serverId]: snap },
            dashboardHistory: {
              ...s.dashboardHistory,
              [serverId]: appendSample(s.dashboardHistory[serverId] ?? [], snap),
            },
          }));
        }
        return snap;
      })
      .finally(() => pendingDashboards.delete(key));
    pendingDashboards.set(key, request);
    return request;
  },

  loadTemplates: async () => {
    if (!isTauriRuntime()) return;
    const templates = await invokeFrpListTemplates();
    set({ templates });
  },

  loadProfileHistory: async (profileId) => {
    if (!isTauriRuntime()) return;
    const bundle = await invokeFrpListProfileHistory(profileId);
    set({ profileHistory: bundle.history });
  },

  markLastKnownGood: async (profileId) => {
    await invokeFrpMarkLastKnownGood(profileId);
    await get().loadProfileHistory(profileId);
  },

  restoreConfigHistory: async (historyId) => {
    const prof = await invokeFrpRestoreConfigHistory(historyId);
    await get().refreshWorkspace();
    return prof;
  },

  pickDirectory: async (title) => {
    return invokeFrpPickDirectory(title);
  },

  openDataDir: async (subdir) => {
    const { binariesDir } = getCurrentFrpBinaryAndNetworkConfig();
    await invokeFrpOpenDataDir(subdir, subdir === 'binaries' ? binariesDir : null);
  },

  refreshServiceStatus: async (serviceId) => {
    const status = await invokeFrpGetServiceStatus(serviceId);
    set((s) => ({
      serviceStatuses: [
        ...s.serviceStatuses.filter((item) => item.serviceId !== serviceId),
        status,
      ],
    }));
    return status;
  },

  serviceAction: async (profileId, action, startType) => {
    const status = await invokeFrpServiceAction(profileId, action, startType);
    await get().refreshWorkspace();
    return status;
  },

  scanExternalProcesses: async () => {
    const procs = await invokeFrpScanExternalProcesses();
    set({ externalProcesses: procs });
  },
}));
