import { create } from 'zustand';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokePortDiagnose,
  invokePortLookup,
  invokeProcessClearOperations,
  invokeProcessGetDetails,
  invokeProcessGetIcon,
  invokeProcessGetSnapshot,
  invokeProcessGetTree,
  invokeProcessListOperations,
  invokeServiceGetDetails,
  isTauriRuntime,
  type PortDiagnosticsReportDto,
  type PortLookupResultDto,
  type ProcessDetailsDto,
  type ProcessOperationLogDto,
  type ProcessSnapshotDto,
  type ProcessTreeNodeDto,
  type WindowsServiceDetailsDto,
} from '@/shared/ipc';
import type { ProcessSubView, SavedProcessGridView, WatchlistEntry } from '../types/processTypes';

const WATCHLIST_STORAGE_KEY = 'desktop-tools.process.watchlist.v1';
const SAVED_VIEWS_STORAGE_KEY = 'desktop-tools.process.saved-views.v1';
const MAX_CONCURRENT_ICONS = 4;

function loadJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage<T>(key: string, value: T): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export type WatchlistTransitionCallback = (entry: WatchlistEntry, isActiveNow: boolean) => void;

interface ProcessStoreState {
  readonly activeView: ProcessSubView;
  readonly snapshot: ProcessSnapshotDto | null;
  readonly treeNodes: readonly ProcessTreeNodeDto[];
  readonly loadingSnapshot: boolean;
  readonly loadingTree: boolean;
  readonly paused: boolean;
  readonly lastError: AppError | null;
  readonly lastSnapshotSeq: number;

  readonly selectedPid: number | null;
  readonly selectedDetails: ProcessDetailsDto | null;
  readonly loadingDetails: boolean;
  readonly inspectorOpen: boolean;

  readonly selectedServiceName: string | null;
  readonly selectedServiceDetails: WindowsServiceDetailsDto | null;
  readonly loadingServiceDetails: boolean;

  readonly portLookupQuery: string;
  readonly portLookupResult: PortLookupResultDto | null;
  readonly loadingPortLookup: boolean;
  readonly diagnosticsPort: number;
  readonly diagnosticsReport: PortDiagnosticsReportDto | null;
  readonly loadingDiagnostics: boolean;

  readonly iconsByExePath: Readonly<Record<string, string | null>>;
  readonly watchlist: readonly WatchlistEntry[];
  readonly savedViews: readonly SavedProcessGridView[];
  readonly activeViewId: string | null;
  readonly operationLogs: readonly ProcessOperationLogDto[];

  setActiveView: (view: ProcessSubView) => void;
  setPaused: (paused: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  refreshSnapshot: (onWatchlistTransition?: WatchlistTransitionCallback) => Promise<void>;
  refreshTree: () => Promise<void>;
  selectProcess: (pid: number | null, openInspector?: boolean) => Promise<void>;
  selectService: (serviceName: string | null) => Promise<void>;
  runPortLookup: (query: string) => Promise<void>;
  runPortDiagnostics: (port: number) => Promise<void>;
  loadOperationLogs: () => Promise<void>;
  clearOperationLogs: () => Promise<void>;
  requestIconsForPaths: (paths: readonly string[]) => void;

  addWatchlistEntry: (entry: Omit<WatchlistEntry, 'id' | 'addedAtMs'>) => void;
  removeWatchlistEntry: (id: string) => void;
  toggleWatchlistNotify: (id: string) => void;

  saveGridView: (view: Omit<SavedProcessGridView, 'id'>) => void;
  deleteGridView: (id: string) => void;
  setActiveViewId: (id: string | null) => void;
}

const inflightIconPaths = new Set<string>();
const prevWatchlistStatus = new Map<string, boolean>();
let activeIconWorkers = 0;
const iconQueue: string[] = [];

export const useProcessStore = create<ProcessStoreState>((set, get) => ({
  activeView: 'overview',
  snapshot: null,
  treeNodes: [],
  loadingSnapshot: false,
  loadingTree: false,
  paused: false,
  lastError: null,
  lastSnapshotSeq: 0,

  selectedPid: null,
  selectedDetails: null,
  loadingDetails: false,
  inspectorOpen: false,

  selectedServiceName: null,
  selectedServiceDetails: null,
  loadingServiceDetails: false,

  portLookupQuery: '',
  portLookupResult: null,
  loadingPortLookup: false,
  diagnosticsPort: 3000,
  diagnosticsReport: null,
  loadingDiagnostics: false,

  iconsByExePath: {},
  watchlist: loadJsonStorage<WatchlistEntry[]>(WATCHLIST_STORAGE_KEY, []),
  savedViews: loadJsonStorage<SavedProcessGridView[]>(SAVED_VIEWS_STORAGE_KEY, []),
  activeViewId: null,
  operationLogs: [],

  setActiveView: (view) => set({ activeView: view }),
  setPaused: (paused) => set({ paused }),
  setInspectorOpen: (open) => set({ inspectorOpen: open }),

  refreshSnapshot: async (onWatchlistTransition) => {
    if (!isTauriRuntime()) {
      return;
    }
    set((s) => ({ loadingSnapshot: s.snapshot === null }));
    try {
      const snap = await invokeProcessGetSnapshot({ timeoutMs: 12_000 });
      if (snap.snapshotSeq < get().lastSnapshotSeq) {
        return;
      }

      // Evaluate watchlist transitions strictly against live snapshot.
      const watchlist = get().watchlist;
      if (onWatchlistTransition && watchlist.length > 0) {
        for (const item of watchlist) {
          const activeNow = evaluateWatchlistEntryActive(item, snap);
          const previous = prevWatchlistStatus.get(item.id);
          prevWatchlistStatus.set(item.id, activeNow);
          if (previous !== undefined && previous !== activeNow && item.notifyOnChange) {
            onWatchlistTransition(item, activeNow);
          }
        }
      }

      set({
        snapshot: snap,
        lastSnapshotSeq: snap.snapshotSeq,
        loadingSnapshot: false,
        lastError: null,
      });

      const selectedPid = get().selectedPid;
      if (selectedPid !== null && get().inspectorOpen) {
        const stillExists = snap.processes.some((p) => p.pid === selectedPid);
        if (!stillExists && get().selectedDetails?.exists) {
          set((s) => ({
            selectedDetails: s.selectedDetails ? { ...s.selectedDetails, exists: false } : null,
          }));
        }
      }
    } catch (err) {
      set({
        loadingSnapshot: false,
        lastError: normalizeAppError(err),
      });
    }
  },

  refreshTree: async () => {
    if (!isTauriRuntime()) return;
    set({ loadingTree: true });
    try {
      const nodes = await invokeProcessGetTree({ timeoutMs: 12_000 });
      set({ treeNodes: nodes, loadingTree: false, lastError: null });
    } catch (err) {
      set({ loadingTree: false, lastError: normalizeAppError(err) });
    }
  },

  selectProcess: async (pid, openInspector = true) => {
    set({
      selectedPid: pid,
      inspectorOpen: pid !== null ? openInspector : get().inspectorOpen,
      selectedDetails: pid === null ? null : get().selectedDetails,
      loadingDetails: pid !== null,
    });
    if (pid === null || !isTauriRuntime()) {
      set({ loadingDetails: false });
      return;
    }
    try {
      const details = await invokeProcessGetDetails(pid, { timeoutMs: 10_000 });
      if (get().selectedPid === pid) {
        set({ selectedDetails: details, loadingDetails: false });
      }
    } catch (err) {
      if (get().selectedPid === pid) {
        set({ loadingDetails: false, lastError: normalizeAppError(err) });
      }
    }
  },

  selectService: async (serviceName) => {
    set({
      selectedServiceName: serviceName,
      selectedServiceDetails: null,
      loadingServiceDetails: serviceName !== null,
    });
    if (!serviceName || !isTauriRuntime()) {
      set({ loadingServiceDetails: false });
      return;
    }
    try {
      const details = await invokeServiceGetDetails(serviceName);
      if (get().selectedServiceName === serviceName) {
        set({ selectedServiceDetails: details, loadingServiceDetails: false });
      }
    } catch (err) {
      if (get().selectedServiceName === serviceName) {
        set({ loadingServiceDetails: false, lastError: normalizeAppError(err) });
      }
    }
  },

  runPortLookup: async (query) => {
    set({ portLookupQuery: query, loadingPortLookup: true });
    if (!isTauriRuntime()) {
      set({ loadingPortLookup: false });
      return;
    }
    try {
      const result = await invokePortLookup(query);
      set({ portLookupResult: result, loadingPortLookup: false, lastError: null });
    } catch (err) {
      set({ loadingPortLookup: false, lastError: normalizeAppError(err) });
    }
  },

  runPortDiagnostics: async (port) => {
    set({ diagnosticsPort: port, loadingDiagnostics: true });
    if (!isTauriRuntime()) {
      set({ loadingDiagnostics: false });
      return;
    }
    try {
      const report = await invokePortDiagnose(port);
      set({ diagnosticsReport: report, loadingDiagnostics: false, lastError: null });
    } catch (err) {
      set({ loadingDiagnostics: false, lastError: normalizeAppError(err) });
    }
  },

  loadOperationLogs: async () => {
    if (!isTauriRuntime()) return;
    try {
      const logs = await invokeProcessListOperations();
      set({ operationLogs: logs });
    } catch {
      // Non-fatal.
    }
  },

  clearOperationLogs: async () => {
    if (!isTauriRuntime()) return;
    await invokeProcessClearOperations();
    set({ operationLogs: [] });
  },

  requestIconsForPaths: (paths) => {
    if (!isTauriRuntime()) return;
    const currentCache = get().iconsByExePath;
    for (const rawPath of paths) {
      const trimmed = rawPath.trim();
      if (!trimmed || trimmed in currentCache || inflightIconPaths.has(trimmed)) {
        continue;
      }
      inflightIconPaths.add(trimmed);
      iconQueue.push(trimmed);
    }

    const pump = () => {
      while (activeIconWorkers < MAX_CONCURRENT_ICONS && iconQueue.length > 0) {
        const nextPath = iconQueue.shift();
        if (!nextPath) continue;
        activeIconWorkers += 1;
        void invokeProcessGetIcon(nextPath)
          .then((dataUrl) => {
            set((s) => ({
              iconsByExePath: {
                ...s.iconsByExePath,
                [nextPath]: dataUrl,
              },
            }));
          })
          .catch(() => {
            set((s) => ({
              iconsByExePath: {
                ...s.iconsByExePath,
                [nextPath]: null,
              },
            }));
          })
          .finally(() => {
            inflightIconPaths.delete(nextPath);
            activeIconWorkers -= 1;
            pump();
          });
      }
    };
    pump();
  },

  addWatchlistEntry: (entry) =>
    set((s) => {
      const next: WatchlistEntry = {
        ...entry,
        id: `watch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        addedAtMs: Date.now(),
      };
      const updated = [next, ...s.watchlist];
      saveJsonStorage(WATCHLIST_STORAGE_KEY, updated);
      return { watchlist: updated };
    }),

  removeWatchlistEntry: (id) =>
    set((s) => {
      prevWatchlistStatus.delete(id);
      const updated = s.watchlist.filter((item) => item.id !== id);
      saveJsonStorage(WATCHLIST_STORAGE_KEY, updated);
      return { watchlist: updated };
    }),

  toggleWatchlistNotify: (id) =>
    set((s) => {
      const updated = s.watchlist.map((item) =>
        item.id === id ? { ...item, notifyOnChange: !item.notifyOnChange } : item,
      );
      saveJsonStorage(WATCHLIST_STORAGE_KEY, updated);
      return { watchlist: updated };
    }),

  saveGridView: (view) =>
    set((s) => {
      const next: SavedProcessGridView = {
        ...view,
        id: `view-${Date.now().toString(36)}`,
      };
      const updated = [next, ...s.savedViews].slice(0, 12);
      saveJsonStorage(SAVED_VIEWS_STORAGE_KEY, updated);
      return { savedViews: updated, activeViewId: next.id };
    }),

  deleteGridView: (id) =>
    set((s) => {
      const updated = s.savedViews.filter((v) => v.id !== id);
      saveJsonStorage(SAVED_VIEWS_STORAGE_KEY, updated);
      return {
        savedViews: updated,
        activeViewId: s.activeViewId === id ? null : s.activeViewId,
      };
    }),

  setActiveViewId: (id) => set({ activeViewId: id }),
}));

export function evaluateWatchlistEntryActive(
  entry: WatchlistEntry,
  snapshot: ProcessSnapshotDto | null,
): boolean {
  if (!snapshot) return false;
  if (entry.kind === 'process_instance' && entry.pid !== undefined) {
    return snapshot.processes.some(
      (p) =>
        p.pid === entry.pid &&
        (entry.creationTime100ns === undefined ||
          entry.creationTime100ns === null ||
          p.creationTime100ns === entry.creationTime100ns),
    );
  }
  if (entry.kind === 'process_name' && entry.processName) {
    const target = entry.processName.toLowerCase();
    return snapshot.processes.some((p) => p.name.toLowerCase() === target);
  }
  if (entry.kind === 'port' && entry.port !== undefined) {
    return snapshot.endpoints.some(
      (e) =>
        e.localPort === entry.port &&
        e.isListening &&
        (entry.protocol === undefined || entry.protocol === 'any' || e.protocol === entry.protocol),
    );
  }
  return false;
}
