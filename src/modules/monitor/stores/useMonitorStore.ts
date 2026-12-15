import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { create } from 'zustand';
import {
  invokeMonitorAcknowledgeAlert,
  invokeMonitorCancelDiagnostic,
  invokeMonitorClearAlertHistory,
  invokeMonitorClearHistory,
  invokeMonitorConfigureRuntime,
  invokeMonitorDeleteAlertRule,
  invokeMonitorDeleteQualityTarget,
  invokeMonitorExportReport,
  invokeMonitorGetDbStats,
  invokeMonitorGetNetworkRouteOverview,
  invokeMonitorGetSnapshot,
  invokeMonitorGetStaticInfo,
  invokeMonitorListAlertHistory,
  invokeMonitorListAlertRules,
  invokeMonitorListQualityTargets,
  invokeMonitorQueryHistory,
  invokeMonitorQueryTrafficSummary,
  invokeMonitorRemoveSubscription,
  invokeMonitorRunDnsLookup,
  invokeMonitorRunPing,
  invokeMonitorRunTcpCheck,
  invokeMonitorRunTraceroute,
  invokeMonitorSetSubscription,
  invokeMonitorUpsertAlertRule,
  invokeMonitorUpsertQualityTarget,
  isTauriRuntime,
  type AlertHistoryEventDto,
  type AlertRuleRuntimeDto,
  type DnsLookupResultDto,
  type HistoryDbStatsDto,
  type HistorySeriesResponseDto,
  type MonitorExportResultDto,
  type MonitorSampleDto,
  type MonitorStaticInfoDto,
  type NetworkRouteOverviewDto,
  type PingSummaryResultDto,
  type QualityTargetDto,
  type QualityTargetStatusDto,
  type StoredAlertRuleDto,
  type TcpCheckResultDto,
  type TracerouteResultDto,
  type TrafficSummaryResponseDto,
} from '@/shared/ipc';
import type {
  HistoryRangeKey,
  MonitorLiveRingBuffer,
  MonitorSectionTab,
} from '../types/monitorTypes';

const MAX_LIVE_POINTS = 90;

const EMPTY_RING: MonitorLiveRingBuffer = {
  labels: [],
  timestamps: [],
  cpuTotal: [],
  cpuUser: [],
  cpuKernel: [],
  memPercent: [],
  gpuPercent: [],
  diskReadBps: [],
  diskWriteBps: [],
  netUpBps: [],
  netDownBps: [],
};

function appendCapped<T>(arr: readonly T[], item: T): readonly T[] {
  if (arr.length >= MAX_LIVE_POINTS) {
    return [...arr.slice(arr.length - MAX_LIVE_POINTS + 1), item];
  }
  return [...arr, item];
}

function formatClockLabel(tsMs: number): string {
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export interface MonitorStoreState {
  readonly activeTab: MonitorSectionTab;
  readonly samplingIntervalMs: number;
  readonly paused: boolean;
  readonly selectedAdapterLuid: number | null;
  readonly selectedGpuId: string | null;
  readonly showVirtualAdapters: boolean;
  readonly staticInfo: MonitorStaticInfoDto | null;
  readonly latestSample: MonitorSampleDto | null;
  readonly liveSeries: MonitorLiveRingBuffer;
  readonly loading: boolean;
  readonly error: string | null;

  readonly historyRange: HistoryRangeKey;
  readonly historyData: HistorySeriesResponseDto | null;
  readonly trafficSummary: TrafficSummaryResponseDto | null;
  readonly dbStats: HistoryDbStatsDto | null;
  readonly historyLoading: boolean;

  readonly alertRules: readonly AlertRuleRuntimeDto[];
  readonly alertHistory: readonly AlertHistoryEventDto[];
  readonly qualityTargets: readonly QualityTargetStatusDto[];
  readonly routeOverview: NetworkRouteOverviewDto | null;

  readonly pingResult: PingSummaryResultDto | null;
  readonly pingRunning: boolean;
  readonly tcpResult: TcpCheckResultDto | null;
  readonly tcpRunning: boolean;
  readonly dnsResult: DnsLookupResultDto | null;
  readonly dnsRunning: boolean;
  readonly tracerouteResult: TracerouteResultDto | null;
  readonly tracerouteRunning: boolean;

  readonly setActiveTab: (tab: MonitorSectionTab) => void;
  readonly setSamplingIntervalMs: (intervalMs: number) => void;
  readonly setPaused: (paused: boolean) => void;
  readonly setSelectedAdapterLuid: (luid: number | null) => void;
  readonly setSelectedGpuId: (gpuId: string | null) => void;
  readonly setShowVirtualAdapters: (show: boolean) => void;
  readonly setHistoryRange: (range: HistoryRangeKey) => void;

  readonly ingestSample: (sample: MonitorSampleDto) => void;
  readonly refreshStaticInfo: () => Promise<void>;
  readonly refreshNow: () => Promise<void>;
  readonly refreshHistoryAndTraffic: (range?: HistoryRangeKey) => Promise<void>;
  readonly clearHistory: () => Promise<void>;
  readonly exportReport: (req: {
    readonly format: 'csv' | 'json' | 'txt';
    readonly range: HistoryRangeKey;
    readonly redactSensitive: boolean;
    readonly includeHardware: boolean;
    readonly includeHistory: boolean;
    readonly includeTraffic: boolean;
  }) => Promise<MonitorExportResultDto | null>;

  readonly refreshAlertsAndTargets: () => Promise<void>;
  readonly saveAlertRule: (rule: StoredAlertRuleDto) => Promise<void>;
  readonly removeAlertRule: (ruleId: string) => Promise<void>;
  readonly acknowledgeAlert: (eventId?: number) => Promise<void>;
  readonly clearAlertHistory: () => Promise<void>;

  readonly saveQualityTarget: (target: QualityTargetDto) => Promise<void>;
  readonly removeQualityTarget: (targetId: string) => Promise<void>;
  readonly refreshRouteOverview: () => Promise<void>;

  readonly runPing: (
    host: string,
    count: number,
    timeoutMs: number,
    preferIpv6?: boolean | null,
  ) => Promise<void>;
  readonly cancelDiagnostic: (taskKey: 'ping' | 'traceroute') => Promise<void>;
  readonly runTcpCheck: (host: string, port: number, timeoutMs: number) => Promise<void>;
  readonly runDnsLookup: (
    domain: string,
    recordType: string,
    customServer: string,
  ) => Promise<void>;
  readonly runTraceroute: (
    host: string,
    maxHops: number,
    resolveHostnames: boolean,
  ) => Promise<void>;

  readonly configureRuntime: (params: {
    readonly recordingEnabled?: boolean;
    readonly traySummaryEnabled?: boolean;
    readonly retentionDays?: number;
    readonly maxDbMb?: number;
  }) => Promise<void>;
}

let activeListeners = 0;
let unlistenSample: UnlistenFn | null = null;
let unlistenAlert: UnlistenFn | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
const activeSubscribers = new Map<string, { intervalMs: number; visible: boolean }>();

async function syncBackendSubscription(subscriberId: string, intervalMs: number, visible: boolean) {
  if (!isTauriRuntime()) {
    return;
  }
  try {
    await invokeMonitorSetSubscription({ subscriberId, intervalMs, visible });
  } catch {
    // Non-fatal if window is tearing down
  }
}

export function attachMonitorSubscriber(
  subscriberId: string,
  intervalMs: number,
  visible: boolean,
): () => void {
  activeSubscribers.set(subscriberId, { intervalMs, visible });
  void syncBackendSubscription(subscriberId, intervalMs, visible);

  if (activeListeners === 0 && isTauriRuntime()) {
    void (async () => {
      try {
        unlistenSample = await listen<MonitorSampleDto>('monitor:sample', (event) => {
          const state = useMonitorStore.getState();
          if (!state.paused) {
            state.ingestSample(event.payload);
          }
        });
        unlistenAlert = await listen('monitor:alert', () => {
          void useMonitorStore.getState().refreshAlertsAndTargets();
        });
      } catch {
        // Ignore in non-tauri test environments
      }
    })();

    heartbeatTimer = setInterval(() => {
      for (const [id, sub] of activeSubscribers.entries()) {
        void syncBackendSubscription(id, sub.intervalMs, sub.visible);
      }
    }, 5000);
  }
  activeListeners += 1;

  return () => {
    activeSubscribers.delete(subscriberId);
    if (isTauriRuntime()) {
      void invokeMonitorRemoveSubscription(subscriberId).catch(() => {});
    }
    activeListeners = Math.max(0, activeListeners - 1);
    if (activeListeners === 0) {
      unlistenSample?.();
      unlistenSample = null;
      unlistenAlert?.();
      unlistenAlert = null;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    }
  };
}

export const useMonitorStore = create<MonitorStoreState>((set, get) => ({
  activeTab: 'overview',
  samplingIntervalMs: 1000,
  paused: false,
  selectedAdapterLuid: null,
  selectedGpuId: null,
  showVirtualAdapters: false,
  staticInfo: null,
  latestSample: null,
  liveSeries: EMPTY_RING,
  loading: false,
  error: null,

  historyRange: '1h',
  historyData: null,
  trafficSummary: null,
  dbStats: null,
  historyLoading: false,

  alertRules: [],
  alertHistory: [],
  qualityTargets: [],
  routeOverview: null,

  pingResult: null,
  pingRunning: false,
  tcpResult: null,
  tcpRunning: false,
  dnsResult: null,
  dnsRunning: false,
  tracerouteResult: null,
  tracerouteRunning: false,

  setActiveTab: (activeTab) => set({ activeTab }),
  setSamplingIntervalMs: (samplingIntervalMs) => {
    set({ samplingIntervalMs });
    if (activeSubscribers.has('monitor-main')) {
      activeSubscribers.set('monitor-main', {
        intervalMs: samplingIntervalMs,
        visible: typeof document === 'undefined' ? true : document.visibilityState === 'visible',
      });
      void syncBackendSubscription('monitor-main', samplingIntervalMs, true);
    }
  },
  setPaused: (paused) => set({ paused }),
  setSelectedAdapterLuid: (selectedAdapterLuid) => set({ selectedAdapterLuid }),
  setSelectedGpuId: (selectedGpuId) => set({ selectedGpuId }),
  setShowVirtualAdapters: (showVirtualAdapters) => set({ showVirtualAdapters }),
  setHistoryRange: (historyRange) => {
    set({ historyRange });
    void get().refreshHistoryAndTraffic(historyRange);
  },

  ingestSample: (sample) => {
    set((state) => {
      if (state.latestSample && state.latestSample.seq === sample.seq) {
        return state;
      }
      const prev = state.liveSeries;
      const totalDiskRead = sample.disks.reduce((acc, d) => acc + (d.readBytesPerSec ?? 0), 0);
      const totalDiskWrite = sample.disks.reduce((acc, d) => acc + (d.writeBytesPerSec ?? 0), 0);
      const activeGpu =
        sample.gpus.find((g) => g.id === state.selectedGpuId) ?? sample.gpus[0] ?? null;

      return {
        latestSample: sample,
        error: null,
        selectedAdapterLuid: state.selectedAdapterLuid ?? sample.primaryAdapterLuid,
        selectedGpuId: state.selectedGpuId ?? activeGpu?.id ?? null,
        liveSeries: {
          labels: appendCapped(prev.labels, formatClockLabel(sample.sampledAtMs)),
          timestamps: appendCapped(prev.timestamps, sample.sampledAtMs),
          cpuTotal: appendCapped(prev.cpuTotal, sample.cpu.totalPercent),
          cpuUser: appendCapped(prev.cpuUser, sample.cpu.userPercent),
          cpuKernel: appendCapped(prev.cpuKernel, sample.cpu.kernelPercent),
          memPercent: appendCapped(prev.memPercent, sample.memory.usagePercent),
          gpuPercent: appendCapped(prev.gpuPercent, activeGpu?.totalUtilizationPercent ?? null),
          diskReadBps: appendCapped(
            prev.diskReadBps,
            sample.disks.length > 0 ? totalDiskRead : null,
          ),
          diskWriteBps: appendCapped(
            prev.diskWriteBps,
            sample.disks.length > 0 ? totalDiskWrite : null,
          ),
          netUpBps: appendCapped(prev.netUpBps, sample.totalNetUpBps),
          netDownBps: appendCapped(prev.netDownBps, sample.totalNetDownBps),
        },
      };
    });
  },

  refreshStaticInfo: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const staticInfo = await invokeMonitorGetStaticInfo();
      set({ staticInfo });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  refreshNow: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    set({ loading: true });
    try {
      const sample = await invokeMonitorGetSnapshot();
      get().ingestSample(sample);
      set({ loading: false, error: null });
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : String(err) });
    }
  },

  refreshHistoryAndTraffic: async (rangeArg) => {
    if (!isTauriRuntime()) {
      return;
    }
    const range = rangeArg ?? get().historyRange;
    set({ historyLoading: true });
    try {
      const [historyData, trafficSummary, dbStats] = await Promise.all([
        invokeMonitorQueryHistory(range, 360),
        invokeMonitorQueryTrafficSummary(31),
        invokeMonitorGetDbStats(),
      ]);
      set({ historyData, trafficSummary, dbStats, historyLoading: false });
    } catch {
      set({ historyLoading: false });
    }
  },

  clearHistory: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    await invokeMonitorClearHistory();
    await get().refreshHistoryAndTraffic();
  },

  exportReport: async (req) => {
    if (!isTauriRuntime()) {
      return null;
    }
    return invokeMonitorExportReport(req);
  },

  refreshAlertsAndTargets: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const [alertRules, alertHistory, qualityTargets] = await Promise.all([
        invokeMonitorListAlertRules(),
        invokeMonitorListAlertHistory(80),
        invokeMonitorListQualityTargets(),
      ]);
      set({ alertRules, alertHistory, qualityTargets });
    } catch {
      // Ignore transient errors
    }
  },

  saveAlertRule: async (rule) => {
    if (!isTauriRuntime()) {
      return;
    }
    const alertRules = await invokeMonitorUpsertAlertRule(rule);
    set({ alertRules });
  },

  removeAlertRule: async (ruleId) => {
    if (!isTauriRuntime()) {
      return;
    }
    const alertRules = await invokeMonitorDeleteAlertRule(ruleId);
    set({ alertRules });
  },

  acknowledgeAlert: async (eventId) => {
    if (!isTauriRuntime()) {
      return;
    }
    await invokeMonitorAcknowledgeAlert(eventId);
    const alertHistory = await invokeMonitorListAlertHistory(80);
    set({ alertHistory });
  },

  clearAlertHistory: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    await invokeMonitorClearAlertHistory();
    set({ alertHistory: [] });
  },

  saveQualityTarget: async (target) => {
    if (!isTauriRuntime()) {
      return;
    }
    const qualityTargets = await invokeMonitorUpsertQualityTarget(target);
    set({ qualityTargets });
  },

  removeQualityTarget: async (targetId) => {
    if (!isTauriRuntime()) {
      return;
    }
    const qualityTargets = await invokeMonitorDeleteQualityTarget(targetId);
    set({ qualityTargets });
  },

  refreshRouteOverview: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const routeOverview = await invokeMonitorGetNetworkRouteOverview();
      set({ routeOverview });
    } catch {
      // Ignore
    }
  },

  runPing: async (host, count, timeoutMs, preferIpv6) => {
    if (!isTauriRuntime()) {
      return;
    }
    set({ pingRunning: true });
    try {
      const pingResult = await invokeMonitorRunPing({
        host,
        count,
        timeoutMs,
        intervalMs: 400,
        preferIpv6,
      });
      set({ pingResult, pingRunning: false });
    } catch {
      set({ pingRunning: false });
    }
  },

  cancelDiagnostic: async (taskKey) => {
    if (!isTauriRuntime()) {
      return;
    }
    await invokeMonitorCancelDiagnostic(taskKey);
  },

  runTcpCheck: async (host, port, timeoutMs) => {
    if (!isTauriRuntime()) {
      return;
    }
    set({ tcpRunning: true });
    try {
      const tcpResult = await invokeMonitorRunTcpCheck({ host, port, timeoutMs });
      set({ tcpResult, tcpRunning: false });
    } catch {
      set({ tcpRunning: false });
    }
  },

  runDnsLookup: async (domain, recordType, customServer) => {
    if (!isTauriRuntime()) {
      return;
    }
    set({ dnsRunning: true });
    try {
      const dnsResult = await invokeMonitorRunDnsLookup({
        domain,
        recordType,
        customServer: customServer.trim() || null,
        timeoutMs: 3500,
      });
      set({ dnsResult, dnsRunning: false });
    } catch {
      set({ dnsRunning: false });
    }
  },

  runTraceroute: async (host, maxHops, resolveHostnames) => {
    if (!isTauriRuntime()) {
      return;
    }
    set({ tracerouteRunning: true });
    try {
      const tracerouteResult = await invokeMonitorRunTraceroute({
        host,
        maxHops,
        timeoutMs: 1400,
        probesPerHop: 2,
        resolveHostnames,
      });
      set({ tracerouteResult, tracerouteRunning: false });
    } catch {
      set({ tracerouteRunning: false });
    }
  },

  configureRuntime: async (params) => {
    if (!isTauriRuntime()) {
      return;
    }
    await invokeMonitorConfigureRuntime(params);
  },
}));
