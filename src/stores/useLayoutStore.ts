import { create } from 'zustand';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeLayoutGetState,
  invokeLayoutResetDefault,
  invokeLayoutUpdateModuleState,
  invokeLayoutUpdateState,
  isTauriRuntime,
  type LayoutStateDto,
  type UpdateLayoutRequest,
} from '@/shared/ipc';

export const LAYOUT_MIRROR_STORAGE_KEY = 'desktop-tools.layout-prefs.v1';
export const LAYOUT_BROADCAST_CHANNEL = 'desktop-tools.layout.sync';
export const SHELL_HISTORY_STORAGE_KEY = 'desktop-tools.shell-nav-history.v1';

export interface LayoutBroadcastMessage {
  readonly senderId: string;
  readonly state: LayoutStateDto;
}

export const DEFAULT_LAYOUT_STATE: Omit<LayoutStateDto, 'revision' | 'originWindow'> = {
  version: 1,
  sidebarExpanded: true,
  sidebarWidth: 236,
  inspectorOpen: false,
  inspectorWidth: 320,
  bottomPanelOpen: false,
  bottomPanelHeight: 210,
  bottomPanelTab: 'output',
  moduleLayouts: {},
};

interface ShellNavHistory {
  readonly recentModuleIds: readonly string[];
  readonly pinnedModuleIds: readonly string[];
}

const DEFAULT_NAV_HISTORY: ShellNavHistory = {
  recentModuleIds: ['process', 'monitor', 'api'],
  pinnedModuleIds: ['process', 'api', 'clipboard', 'capture'],
};

function createSenderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `layout-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readMirroredLayout(): Omit<LayoutStateDto, 'revision' | 'originWindow'> {
  if (typeof window === 'undefined') {
    return DEFAULT_LAYOUT_STATE;
  }
  try {
    const raw = window.localStorage.getItem(LAYOUT_MIRROR_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_LAYOUT_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<LayoutStateDto>;
    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      sidebarExpanded:
        typeof parsed.sidebarExpanded === 'boolean'
          ? parsed.sidebarExpanded
          : DEFAULT_LAYOUT_STATE.sidebarExpanded,
      sidebarWidth:
        typeof parsed.sidebarWidth === 'number'
          ? Math.min(420, Math.max(180, Math.round(parsed.sidebarWidth)))
          : DEFAULT_LAYOUT_STATE.sidebarWidth,
      inspectorOpen:
        typeof parsed.inspectorOpen === 'boolean'
          ? parsed.inspectorOpen
          : DEFAULT_LAYOUT_STATE.inspectorOpen,
      inspectorWidth:
        typeof parsed.inspectorWidth === 'number'
          ? Math.min(560, Math.max(240, Math.round(parsed.inspectorWidth)))
          : DEFAULT_LAYOUT_STATE.inspectorWidth,
      bottomPanelOpen:
        typeof parsed.bottomPanelOpen === 'boolean'
          ? parsed.bottomPanelOpen
          : DEFAULT_LAYOUT_STATE.bottomPanelOpen,
      bottomPanelHeight:
        typeof parsed.bottomPanelHeight === 'number'
          ? Math.min(480, Math.max(140, Math.round(parsed.bottomPanelHeight)))
          : DEFAULT_LAYOUT_STATE.bottomPanelHeight,
      bottomPanelTab:
        typeof parsed.bottomPanelTab === 'string' && parsed.bottomPanelTab.trim().length > 0
          ? parsed.bottomPanelTab
          : DEFAULT_LAYOUT_STATE.bottomPanelTab,
      moduleLayouts:
        parsed.moduleLayouts && typeof parsed.moduleLayouts === 'object'
          ? parsed.moduleLayouts
          : {},
    };
  } catch {
    return DEFAULT_LAYOUT_STATE;
  }
}

function writeMirroredLayout(state: Omit<LayoutStateDto, 'revision' | 'originWindow'>): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(LAYOUT_MIRROR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted environments.
  }
}

function readNavHistory(): ShellNavHistory {
  if (typeof window === 'undefined') {
    return DEFAULT_NAV_HISTORY;
  }
  try {
    const raw = window.localStorage.getItem(SHELL_HISTORY_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_NAV_HISTORY;
    }
    const parsed = JSON.parse(raw) as Partial<ShellNavHistory>;
    return {
      recentModuleIds: Array.isArray(parsed.recentModuleIds)
        ? parsed.recentModuleIds.filter((v): v is string => typeof v === 'string').slice(0, 6)
        : DEFAULT_NAV_HISTORY.recentModuleIds,
      pinnedModuleIds: Array.isArray(parsed.pinnedModuleIds)
        ? parsed.pinnedModuleIds.filter((v): v is string => typeof v === 'string')
        : DEFAULT_NAV_HISTORY.pinnedModuleIds,
    };
  } catch {
    return DEFAULT_NAV_HISTORY;
  }
}

function writeNavHistory(history: ShellNavHistory): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(SHELL_HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // Ignore storage errors.
  }
}

function postBrowserLayoutBroadcast(senderId: string, state: LayoutStateDto): void {
  if (typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(LAYOUT_BROADCAST_CHANNEL);
    const msg: LayoutBroadcastMessage = { senderId, state };
    channel.postMessage(msg);
    channel.close();
  } catch {
    // Ignore unsupported BroadcastChannel.
  }
}

interface LayoutStoreState extends Omit<LayoutStateDto, 'originWindow'> {
  readonly recentModuleIds: readonly string[];
  readonly pinnedModuleIds: readonly string[];
  readonly initialized: boolean;
  readonly senderId: string;
  readonly lastError: AppError | null;

  initializeLayout: () => Promise<void>;
  updateLayout: (patch: UpdateLayoutRequest) => Promise<void>;
  updateModuleLayout: (moduleId: string, value: unknown) => Promise<void>;
  resetLayout: () => Promise<void>;
  recordModuleVisit: (moduleId: string) => void;
  clearRecentModules: () => void;
  togglePinnedModule: (moduleId: string) => void;
  applyRemoteLayoutState: (payload: LayoutStateDto, currentWindowLabel?: string) => void;
  clearError: () => void;
}

const initialLayout = readMirroredLayout();
const initialHistory = readNavHistory();

export const useLayoutStore = create<LayoutStoreState>((set, get) => ({
  ...initialLayout,
  revision: 0,
  ...initialHistory,
  initialized: false,
  senderId: createSenderId(),
  lastError: null,

  initializeLayout: async () => {
    if (!isTauriRuntime()) {
      const stored = readMirroredLayout();
      set((prev) => ({
        ...stored,
        revision: Math.max(prev.revision, 1),
        initialized: true,
        lastError: null,
      }));
      return;
    }

    try {
      const remote = await invokeLayoutGetState();
      writeMirroredLayout(remote);
      set((prev) => ({
        ...remote,
        revision: Math.max(prev.revision, remote.revision),
        initialized: true,
        lastError: null,
      }));
    } catch (error) {
      set({
        initialized: true,
        lastError: normalizeAppError(error),
      });
    }
  },

  updateLayout: async (patch) => {
    const prev = get();
    const nextLocal: Omit<LayoutStateDto, 'revision' | 'originWindow'> = {
      version: prev.version,
      sidebarExpanded: patch.sidebarExpanded ?? prev.sidebarExpanded,
      sidebarWidth:
        patch.sidebarWidth !== undefined
          ? Math.min(420, Math.max(180, Math.round(patch.sidebarWidth)))
          : prev.sidebarWidth,
      inspectorOpen: patch.inspectorOpen ?? prev.inspectorOpen,
      inspectorWidth:
        patch.inspectorWidth !== undefined
          ? Math.min(560, Math.max(240, Math.round(patch.inspectorWidth)))
          : prev.inspectorWidth,
      bottomPanelOpen: patch.bottomPanelOpen ?? prev.bottomPanelOpen,
      bottomPanelHeight:
        patch.bottomPanelHeight !== undefined
          ? Math.min(480, Math.max(140, Math.round(patch.bottomPanelHeight)))
          : prev.bottomPanelHeight,
      bottomPanelTab: patch.bottomPanelTab ?? prev.bottomPanelTab,
      moduleLayouts: prev.moduleLayouts,
    };

    writeMirroredLayout(nextLocal);

    if (!isTauriRuntime()) {
      const nextRev = prev.revision + 1;
      set({ ...nextLocal, revision: nextRev, lastError: null });
      postBrowserLayoutBroadcast(prev.senderId, { ...nextLocal, revision: nextRev });
      return;
    }

    set({ ...nextLocal, lastError: null });
    try {
      const remote = await invokeLayoutUpdateState(patch);
      writeMirroredLayout(remote);
      set((curr) => ({
        ...remote,
        revision: Math.max(curr.revision, remote.revision),
        lastError: null,
      }));
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  updateModuleLayout: async (moduleId, value) => {
    const prev = get();
    const nextModuleLayouts = { ...prev.moduleLayouts, [moduleId]: value };
    const nextLocal = {
      version: prev.version,
      sidebarExpanded: prev.sidebarExpanded,
      sidebarWidth: prev.sidebarWidth,
      inspectorOpen: prev.inspectorOpen,
      inspectorWidth: prev.inspectorWidth,
      bottomPanelOpen: prev.bottomPanelOpen,
      bottomPanelHeight: prev.bottomPanelHeight,
      bottomPanelTab: prev.bottomPanelTab,
      moduleLayouts: nextModuleLayouts,
    };

    writeMirroredLayout(nextLocal);

    if (!isTauriRuntime()) {
      const nextRev = prev.revision + 1;
      set({ ...nextLocal, revision: nextRev, lastError: null });
      postBrowserLayoutBroadcast(prev.senderId, { ...nextLocal, revision: nextRev });
      return;
    }

    set({ ...nextLocal, lastError: null });
    try {
      const remote = await invokeLayoutUpdateModuleState(moduleId, value);
      writeMirroredLayout(remote);
      set((curr) => ({
        ...remote,
        revision: Math.max(curr.revision, remote.revision),
        lastError: null,
      }));
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  resetLayout: async () => {
    const prev = get();
    writeMirroredLayout(DEFAULT_LAYOUT_STATE);

    if (!isTauriRuntime()) {
      const nextRev = prev.revision + 1;
      set({ ...DEFAULT_LAYOUT_STATE, revision: nextRev, lastError: null });
      postBrowserLayoutBroadcast(prev.senderId, {
        ...DEFAULT_LAYOUT_STATE,
        revision: nextRev,
      });
      return;
    }

    set({ ...DEFAULT_LAYOUT_STATE, lastError: null });
    try {
      const remote = await invokeLayoutResetDefault();
      writeMirroredLayout(remote);
      set((curr) => ({
        ...remote,
        revision: Math.max(curr.revision, remote.revision),
        lastError: null,
      }));
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  recordModuleVisit: (moduleId) => {
    set((prev) => {
      const nextRecent = [moduleId, ...prev.recentModuleIds.filter((id) => id !== moduleId)].slice(
        0,
        6,
      );
      writeNavHistory({ recentModuleIds: nextRecent, pinnedModuleIds: prev.pinnedModuleIds });
      return { recentModuleIds: nextRecent };
    });
  },

  clearRecentModules: () => {
    set((prev) => {
      writeNavHistory({ recentModuleIds: [], pinnedModuleIds: prev.pinnedModuleIds });
      return { recentModuleIds: [] };
    });
  },

  togglePinnedModule: (moduleId) => {
    set((prev) => {
      const exists = prev.pinnedModuleIds.includes(moduleId);
      const nextPinned = exists
        ? prev.pinnedModuleIds.filter((id) => id !== moduleId)
        : [...prev.pinnedModuleIds, moduleId];
      writeNavHistory({ recentModuleIds: prev.recentModuleIds, pinnedModuleIds: nextPinned });
      return { pinnedModuleIds: nextPinned };
    });
  },

  applyRemoteLayoutState: (payload, currentWindowLabel) => {
    const curr = get();
    if (payload.revision <= curr.revision) {
      return;
    }
    if (currentWindowLabel && payload.originWindow === currentWindowLabel) {
      set({ revision: payload.revision });
      return;
    }
    writeMirroredLayout(payload);
    set({
      ...payload,
      revision: payload.revision,
      lastError: null,
    });
  },

  clearError: () => set({ lastError: null }),
}));
