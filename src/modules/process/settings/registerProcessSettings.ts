import { registerModuleSettings } from '@/modules/settings';
import {
  DEFAULT_PROCESS_SETTINGS,
  type CpuDisplayMode,
  type MemoryUnitMode,
  type ProcessModuleSettingsConfig,
  type ProcessSubView,
} from '../types/processTypes';

const VALID_VIEWS = new Set<ProcessSubView>([
  'overview',
  'processes',
  'tree',
  'ports',
  'connections',
  'services',
  'diagnostics',
  'watchlist-history',
]);

export function readProcessModuleSettings(
  moduleSettings: Readonly<Record<string, unknown>> | undefined,
): ProcessModuleSettingsConfig {
  const raw = moduleSettings?.process;
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_PROCESS_SETTINGS;
  }
  const obj = raw as Record<string, unknown>;
  const intervalRaw = typeof obj.refreshIntervalMs === 'number' ? obj.refreshIntervalMs : 3000;
  const retentionRaw = typeof obj.historyRetentionDays === 'number' ? obj.historyRetentionDays : 14;

  const defaultView =
    typeof obj.defaultView === 'string' && VALID_VIEWS.has(obj.defaultView as ProcessSubView)
      ? (obj.defaultView as ProcessSubView)
      : DEFAULT_PROCESS_SETTINGS.defaultView;

  const cpuDisplayMode: CpuDisplayMode =
    obj.cpuDisplayMode === 'singleCore' ? 'singleCore' : 'total';
  const memoryUnit: MemoryUnitMode = obj.memoryUnit === 'decimal' ? 'decimal' : 'binary';

  return {
    defaultView,
    autoRefresh:
      typeof obj.autoRefresh === 'boolean' ? obj.autoRefresh : DEFAULT_PROCESS_SETTINGS.autoRefresh,
    refreshIntervalMs: Math.min(30_000, Math.max(1000, Math.round(intervalRaw))),
    cpuDisplayMode,
    memoryUnit,
    showNativeIcons:
      typeof obj.showNativeIcons === 'boolean'
        ? obj.showNativeIcons
        : DEFAULT_PROCESS_SETTINGS.showNativeIcons,
    watchlistNotifications:
      typeof obj.watchlistNotifications === 'boolean'
        ? obj.watchlistNotifications
        : DEFAULT_PROCESS_SETTINGS.watchlistNotifications,
    historyRetentionDays: Math.min(90, Math.max(1, Math.round(retentionRaw))),
    exportExcludeSensitiveByDefault:
      typeof obj.exportExcludeSensitiveByDefault === 'boolean'
        ? obj.exportExcludeSensitiveByDefault
        : DEFAULT_PROCESS_SETTINGS.exportExcludeSensitiveByDefault,
  };
}

let registered = false;

export function ensureProcessModuleSettingsRegistered(): void {
  if (registered) return;
  registered = true;

  registerModuleSettings({
    moduleId: 'process',
    titleKey: 'navigation:routes.process',
    descriptionKey: 'navigation:descriptions.process',
    targetTask: 'TASK-015',
    implemented: true,
    settings: [
      {
        key: 'process.defaultView',
        category: 'modules',
        moduleId: 'process',
        titleKey: 'process:settings.defaultView.title',
        descriptionKey: 'process:settings.defaultView.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_PROCESS_SETTINGS.defaultView,
        options: [
          { value: 'overview', labelKey: 'process:views.overview' },
          { value: 'processes', labelKey: 'process:views.processes' },
          { value: 'tree', labelKey: 'process:views.tree' },
          { value: 'ports', labelKey: 'process:views.ports' },
          { value: 'connections', labelKey: 'process:views.connections' },
          { value: 'services', labelKey: 'process:views.services' },
          { value: 'diagnostics', labelKey: 'process:views.diagnostics' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['process', 'port', 'default', 'view'],
      },
      {
        key: 'process.autoRefresh',
        category: 'modules',
        moduleId: 'process',
        titleKey: 'process:settings.autoRefresh.title',
        descriptionKey: 'process:settings.autoRefresh.desc',
        valueType: 'boolean',
        defaultValue: DEFAULT_PROCESS_SETTINGS.autoRefresh,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['process', 'refresh', 'polling', 'auto'],
      },
      {
        key: 'process.refreshIntervalMs',
        category: 'modules',
        moduleId: 'process',
        titleKey: 'process:settings.refreshInterval.title',
        descriptionKey: 'process:settings.refreshInterval.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_PROCESS_SETTINGS.refreshIntervalMs,
        options: [
          { value: 1000, labelKey: 'process:settings.intervals.1000' },
          { value: 2000, labelKey: 'process:settings.intervals.2000' },
          { value: 3000, labelKey: 'process:settings.intervals.3000' },
          { value: 5000, labelKey: 'process:settings.intervals.5000' },
          { value: 10000, labelKey: 'process:settings.intervals.10000' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['process', 'interval', 'refresh', 'ms'],
      },
      {
        key: 'process.cpuDisplayMode',
        category: 'modules',
        moduleId: 'process',
        titleKey: 'process:settings.cpuDisplayMode.title',
        descriptionKey: 'process:settings.cpuDisplayMode.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_PROCESS_SETTINGS.cpuDisplayMode,
        options: [
          { value: 'total', labelKey: 'process:settings.cpuModes.total' },
          { value: 'singleCore', labelKey: 'process:settings.cpuModes.singleCore' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['cpu', 'single core', 'total', 'process'],
      },
      {
        key: 'process.memoryUnit',
        category: 'modules',
        moduleId: 'process',
        titleKey: 'process:settings.memoryUnit.title',
        descriptionKey: 'process:settings.memoryUnit.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_PROCESS_SETTINGS.memoryUnit,
        options: [
          { value: 'binary', labelKey: 'process:settings.memoryUnits.binary' },
          { value: 'decimal', labelKey: 'process:settings.memoryUnits.decimal' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['memory', 'MiB', 'MB', 'unit'],
      },
      {
        key: 'process.showNativeIcons',
        category: 'modules',
        moduleId: 'process',
        titleKey: 'process:settings.showNativeIcons.title',
        descriptionKey: 'process:settings.showNativeIcons.desc',
        valueType: 'boolean',
        defaultValue: DEFAULT_PROCESS_SETTINGS.showNativeIcons,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['icon', 'executable', 'process'],
      },
      {
        key: 'process.watchlistNotifications',
        category: 'modules',
        moduleId: 'process',
        titleKey: 'process:settings.watchlistNotifications.title',
        descriptionKey: 'process:settings.watchlistNotifications.desc',
        valueType: 'boolean',
        defaultValue: DEFAULT_PROCESS_SETTINGS.watchlistNotifications,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['watchlist', 'notification', 'alert'],
      },
      {
        key: 'process.exportExcludeSensitiveByDefault',
        category: 'modules',
        moduleId: 'process',
        titleKey: 'process:settings.exportExcludeSensitive.title',
        descriptionKey: 'process:settings.exportExcludeSensitive.desc',
        valueType: 'boolean',
        defaultValue: DEFAULT_PROCESS_SETTINGS.exportExcludeSensitiveByDefault,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['export', 'privacy', 'cmdline', 'sensitive'],
      },
    ],
  });
}
