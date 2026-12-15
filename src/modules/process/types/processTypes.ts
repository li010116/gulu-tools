import type {
  ColumnOrderState,
  ColumnPinningState,
  SortingState,
  VisibilityState,
} from '@tanstack/react-table';

export type ProcessSubView =
  | 'overview'
  | 'processes'
  | 'tree'
  | 'ports'
  | 'connections'
  | 'services'
  | 'diagnostics'
  | 'watchlist-history';

export type CpuDisplayMode = 'total' | 'singleCore';
export type MemoryUnitMode = 'binary' | 'decimal';

export interface ProcessModuleSettingsConfig {
  readonly defaultView: ProcessSubView;
  readonly autoRefresh: boolean;
  readonly refreshIntervalMs: number;
  readonly cpuDisplayMode: CpuDisplayMode;
  readonly memoryUnit: MemoryUnitMode;
  readonly showNativeIcons: boolean;
  readonly watchlistNotifications: boolean;
  readonly historyRetentionDays: number;
  readonly exportExcludeSensitiveByDefault: boolean;
}

export const DEFAULT_PROCESS_SETTINGS: ProcessModuleSettingsConfig = {
  defaultView: 'overview',
  autoRefresh: true,
  refreshIntervalMs: 3000,
  cpuDisplayMode: 'total',
  memoryUnit: 'binary',
  showNativeIcons: true,
  watchlistNotifications: false,
  historyRetentionDays: 14,
  exportExcludeSensitiveByDefault: true,
};

export interface WatchlistEntry {
  readonly id: string;
  readonly kind: 'process_instance' | 'process_name' | 'port';
  readonly label: string;
  readonly pid?: number;
  readonly creationTime100ns?: string | null;
  readonly processName?: string;
  readonly exePath?: string | null;
  readonly port?: number;
  readonly protocol?: 'tcp' | 'udp' | 'any';
  readonly notifyOnChange: boolean;
  readonly addedAtMs: number;
}

export interface SavedProcessGridView {
  readonly id: string;
  readonly name: string;
  readonly sorting: SortingState;
  readonly visibility: VisibilityState;
  readonly order: ColumnOrderState;
  readonly pinning: ColumnPinningState;
  readonly onlyWithNetwork: boolean;
  readonly onlyAccessible: boolean;
  readonly minCpuPercent: number;
}
