import { registerModuleSettings } from '@/modules/settings';
import {
  DEFAULT_MONITOR_CONFIG,
  type FloatingMonitorOptics,
  type FloatingMonitorStyle,
  type MonitorModuleConfig,
} from '../types/monitorTypes';

const VALID_FLOATING_STYLES = new Set<FloatingMonitorStyle>([
  'compact',
  'bar',
  'panel',
  'mini-chart',
]);

const VALID_FLOATING_OPTICS = new Set<FloatingMonitorOptics>(['frost', 'blur', 'clear']);

export function readMonitorModuleSettings(
  moduleSettings: Readonly<Record<string, unknown>> | undefined,
): MonitorModuleConfig {
  const raw = moduleSettings?.monitor;
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_MONITOR_CONFIG;
  }
  const obj = raw as Record<string, unknown>;
  const interval = typeof obj.defaultIntervalMs === 'number' ? obj.defaultIntervalMs : 1000;
  const retention = typeof obj.retentionDays === 'number' ? obj.retentionDays : 14;
  const maxDbMb = typeof obj.maxDbMb === 'number' ? obj.maxDbMb : 128;

  const rawFp =
    obj.floatingPrefs && typeof obj.floatingPrefs === 'object'
      ? (obj.floatingPrefs as Record<string, unknown>)
      : {};
  const style =
    typeof rawFp.style === 'string' &&
    VALID_FLOATING_STYLES.has(rawFp.style as FloatingMonitorStyle)
      ? (rawFp.style as FloatingMonitorStyle)
      : DEFAULT_MONITOR_CONFIG.floatingPrefs.style;
  const optics =
    typeof rawFp.optics === 'string' &&
    VALID_FLOATING_OPTICS.has(rawFp.optics as FloatingMonitorOptics)
      ? (rawFp.optics as FloatingMonitorOptics)
      : DEFAULT_MONITOR_CONFIG.floatingPrefs.optics;

  return {
    defaultIntervalMs: Math.min(10_000, Math.max(500, Math.round(interval))),
    historyRecording:
      typeof obj.historyRecording === 'boolean'
        ? obj.historyRecording
        : DEFAULT_MONITOR_CONFIG.historyRecording,
    retentionDays: Math.min(365, Math.max(1, Math.round(retention))),
    maxDbMb: Math.min(2048, Math.max(16, Math.round(maxDbMb))),
    traySummaryEnabled:
      typeof obj.traySummaryEnabled === 'boolean'
        ? obj.traySummaryEnabled
        : DEFAULT_MONITOR_CONFIG.traySummaryEnabled,
    floatingPrefs: {
      style,
      optics,
      opacity:
        typeof rawFp.opacity === 'number'
          ? Math.min(1, Math.max(0.45, rawFp.opacity))
          : DEFAULT_MONITOR_CONFIG.floatingPrefs.opacity,
      alwaysOnTop:
        typeof rawFp.alwaysOnTop === 'boolean'
          ? rawFp.alwaysOnTop
          : DEFAULT_MONITOR_CONFIG.floatingPrefs.alwaysOnTop,
      clickThrough:
        typeof rawFp.clickThrough === 'boolean'
          ? rawFp.clickThrough
          : DEFAULT_MONITOR_CONFIG.floatingPrefs.clickThrough,
      showCpu:
        typeof rawFp.showCpu === 'boolean'
          ? rawFp.showCpu
          : DEFAULT_MONITOR_CONFIG.floatingPrefs.showCpu,
      showMemory:
        typeof rawFp.showMemory === 'boolean'
          ? rawFp.showMemory
          : DEFAULT_MONITOR_CONFIG.floatingPrefs.showMemory,
      showNetwork:
        typeof rawFp.showNetwork === 'boolean'
          ? rawFp.showNetwork
          : DEFAULT_MONITOR_CONFIG.floatingPrefs.showNetwork,
      showGpu:
        typeof rawFp.showGpu === 'boolean'
          ? rawFp.showGpu
          : DEFAULT_MONITOR_CONFIG.floatingPrefs.showGpu,
    },
  };
}

let registered = false;

export function ensureMonitorModuleSettingsRegistered(): void {
  if (registered) {
    return;
  }
  registered = true;

  registerModuleSettings({
    moduleId: 'monitor',
    titleKey: 'navigation:routes.monitor',
    descriptionKey: 'navigation:descriptions.monitor',
    targetTask: 'TASK-016',
    implemented: true,
    settings: [
      {
        key: 'monitor.defaultIntervalMs',
        category: 'modules',
        moduleId: 'monitor',
        titleKey: 'monitor:settings.interval.title',
        descriptionKey: 'monitor:settings.interval.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_MONITOR_CONFIG.defaultIntervalMs,
        options: [
          { value: 500, labelKey: 'monitor:intervals.500' },
          { value: 1000, labelKey: 'monitor:intervals.1000' },
          { value: 2000, labelKey: 'monitor:intervals.2000' },
          { value: 5000, labelKey: 'monitor:intervals.5000' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['monitor', 'sampling', 'interval', 'cpu', 'network'],
      },
      {
        key: 'monitor.historyRecording',
        category: 'modules',
        moduleId: 'monitor',
        titleKey: 'monitor:settings.historyRecording.title',
        descriptionKey: 'monitor:settings.historyRecording.desc',
        valueType: 'boolean',
        defaultValue: DEFAULT_MONITOR_CONFIG.historyRecording,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['monitor', 'history', 'sqlite', 'recording'],
      },
      {
        key: 'monitor.retentionDays',
        category: 'modules',
        moduleId: 'monitor',
        titleKey: 'monitor:settings.retentionDays.title',
        descriptionKey: 'monitor:settings.retentionDays.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_MONITOR_CONFIG.retentionDays,
        options: [
          { value: 7, labelKey: 'monitor:retention.7' },
          { value: 14, labelKey: 'monitor:retention.14' },
          { value: 30, labelKey: 'monitor:retention.30' },
          { value: 90, labelKey: 'monitor:retention.90' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['monitor', 'retention', 'days', 'prune'],
      },
      {
        key: 'monitor.traySummaryEnabled',
        category: 'modules',
        moduleId: 'monitor',
        titleKey: 'monitor:settings.traySummary.title',
        descriptionKey: 'monitor:settings.traySummary.desc',
        valueType: 'boolean',
        defaultValue: DEFAULT_MONITOR_CONFIG.traySummaryEnabled,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['monitor', 'tray', 'tooltip', 'cpu', 'network'],
      },
    ],
  });
}
