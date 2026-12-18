export type MonitorSectionTab =
  | 'overview'
  | 'cpu-gpu'
  | 'memory-storage'
  | 'network'
  | 'hardware'
  | 'diagnostics'
  | 'history-alerts';

export type HistoryRangeKey = '15m' | '1h' | '6h' | '24h' | '7d' | '30d';

export type FloatingMonitorStyle = 'compact' | 'bar' | 'panel' | 'mini-chart';

export type FloatingMonitorOptics = 'frost' | 'blur' | 'clear';

export interface FloatingMonitorPrefs {
  readonly style: FloatingMonitorStyle;
  readonly optics: FloatingMonitorOptics;
  readonly opacity: number;
  readonly alwaysOnTop: boolean;
  readonly clickThrough: boolean;
  readonly showCpu: boolean;
  readonly showMemory: boolean;
  readonly showNetwork: boolean;
  readonly showGpu: boolean;
}

export interface MonitorLiveRingBuffer {
  readonly labels: readonly string[];
  readonly timestamps: readonly number[];
  readonly cpuTotal: readonly (number | null)[];
  readonly cpuUser: readonly (number | null)[];
  readonly cpuKernel: readonly (number | null)[];
  readonly memPercent: readonly (number | null)[];
  readonly gpuPercent: readonly (number | null)[];
  readonly diskReadBps: readonly (number | null)[];
  readonly diskWriteBps: readonly (number | null)[];
  readonly netUpBps: readonly (number | null)[];
  readonly netDownBps: readonly (number | null)[];
}

export interface MonitorModuleConfig {
  readonly defaultIntervalMs: number;
  readonly historyRecording: boolean;
  readonly retentionDays: number;
  readonly maxDbMb: number;
  readonly traySummaryEnabled: boolean;
  readonly floatingPrefs: FloatingMonitorPrefs;
}

export const DEFAULT_MONITOR_CONFIG: MonitorModuleConfig = {
  defaultIntervalMs: 1000,
  historyRecording: true,
  retentionDays: 14,
  maxDbMb: 128,
  traySummaryEnabled: true,
  floatingPrefs: {
    style: 'bar',
    optics: 'frost',
    opacity: 0.92,
    alwaysOnTop: true,
    clickThrough: false,
    showCpu: true,
    showMemory: true,
    showNetwork: true,
    showGpu: true,
  },
};
