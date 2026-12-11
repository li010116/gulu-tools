import { create } from 'zustand';
import {
  DEFAULT_DENSITY_MODE,
  DENSITY_SPECS,
  applyDensityToDocument,
  notifyDensityAdapters,
  parseDensityMode,
  readMirroredDensityMode,
  writeMirroredDensityMode,
  type DensityMode,
  type DensitySnapshot,
  type DensitySyncSource,
} from '@/design-system/density';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeDensityGetState,
  invokeDensityResetDefault,
  invokeDensitySetMode,
  isTauriRuntime,
  type DensityStateDto,
} from '@/shared/ipc';
import { useThemeStore } from './useThemeStore';

export const DENSITY_BROADCAST_CHANNEL = 'desktop-tools.density.sync';

export interface DensityBroadcastMessage {
  readonly senderId: string;
  readonly state: DensityStateDto;
}

export interface SetDensityOptions {
  readonly skipAnimation?: boolean;
}

interface DensityStoreState {
  readonly mode: DensityMode;
  readonly revision: number;
  readonly initialized: boolean;
  readonly lastSyncSource: DensitySyncSource;
  readonly lastError: AppError | null;
  readonly senderId: string;

  initializeDensity: () => Promise<void>;
  setDensityMode: (mode: DensityMode, options?: SetDensityOptions) => Promise<void>;
  resetDensityMode: (options?: SetDensityOptions) => Promise<void>;
  applyRemoteDensityState: (payload: DensityStateDto, currentWindowLabel?: string) => void;
  clearError: () => void;
}

let mutationSequence = 0;

function createWindowSenderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `win-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildSnapshot(mode: DensityMode, revision: number): DensitySnapshot {
  return {
    mode,
    revision,
    spec: DENSITY_SPECS[mode],
  };
}

function commitDensitySideEffects(
  mode: DensityMode,
  revision: number,
  options: { readonly animate?: boolean } = {},
): void {
  const reducedMotion = useThemeStore.getState().resolvedReducedMotion;
  applyDensityToDocument(mode, {
    animate: options.animate,
    reducedMotion,
  });
  notifyDensityAdapters(buildSnapshot(mode, revision));
}

function postBrowserDensityBroadcast(senderId: string, state: DensityStateDto): void {
  if (typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(DENSITY_BROADCAST_CHANNEL);
    const message: DensityBroadcastMessage = { senderId, state };
    channel.postMessage(message);
    channel.close();
  } catch {
    // Ignore BroadcastChannel unavailability in restricted webviews.
  }
}

const initialMode = readMirroredDensityMode();

export const useDensityStore = create<DensityStoreState>((set, get) => ({
  mode: initialMode,
  revision: 0,
  initialized: false,
  lastSyncSource: 'init',
  lastError: null,
  senderId: createWindowSenderId(),

  initializeDensity: async () => {
    if (!isTauriRuntime()) {
      const storedMode = readMirroredDensityMode();
      set((prev) => ({
        mode: storedMode,
        revision: Math.max(prev.revision, 1),
        initialized: true,
        lastSyncSource: 'init',
        lastError: null,
      }));
      const next = get();
      commitDensitySideEffects(next.mode, next.revision, { animate: false });
      return;
    }

    try {
      const remote = await invokeDensityGetState();
      const authoritativeMode = parseDensityMode(remote.mode);
      writeMirroredDensityMode(authoritativeMode);
      set((prev) => ({
        mode: authoritativeMode,
        revision: Math.max(prev.revision, remote.revision),
        initialized: true,
        lastSyncSource: 'init',
        lastError: null,
      }));
      const next = get();
      commitDensitySideEffects(next.mode, next.revision, { animate: false });
    } catch (error) {
      set({
        initialized: true,
        lastError: normalizeAppError(error),
      });
      const fallback = get();
      commitDensitySideEffects(fallback.mode, fallback.revision, { animate: false });
    }
  },

  setDensityMode: async (nextMode, options) => {
    const safeMode = parseDensityMode(nextMode);
    const current = get();
    if (safeMode === current.mode) {
      return;
    }

    const seq = ++mutationSequence;
    const nextLocalRevision = current.revision + 1;
    writeMirroredDensityMode(safeMode);

    set({
      mode: safeMode,
      revision: nextLocalRevision,
      lastSyncSource: 'local',
      lastError: null,
    });
    commitDensitySideEffects(safeMode, nextLocalRevision, {
      animate: !options?.skipAnimation,
    });

    if (!isTauriRuntime()) {
      const latest = get();
      postBrowserDensityBroadcast(latest.senderId, {
        mode: latest.mode,
        revision: latest.revision,
      });
      return;
    }

    try {
      const persisted = await invokeDensitySetMode(safeMode);
      if (seq !== mutationSequence) {
        return;
      }
      const authoritativeMode = parseDensityMode(persisted.mode);
      set((prev) => ({
        mode: authoritativeMode,
        revision: Math.max(prev.revision, persisted.revision),
        lastError: null,
      }));
      const latest = get();
      commitDensitySideEffects(latest.mode, latest.revision, { animate: false });
    } catch (error) {
      if (seq !== mutationSequence) {
        return;
      }
      set({ lastError: normalizeAppError(error) });
    }
  },

  resetDensityMode: async (options) => {
    const current = get();
    if (current.mode === DEFAULT_DENSITY_MODE) {
      return;
    }

    const seq = ++mutationSequence;
    const nextLocalRevision = current.revision + 1;
    writeMirroredDensityMode(DEFAULT_DENSITY_MODE);

    set({
      mode: DEFAULT_DENSITY_MODE,
      revision: nextLocalRevision,
      lastSyncSource: 'reset',
      lastError: null,
    });
    commitDensitySideEffects(DEFAULT_DENSITY_MODE, nextLocalRevision, {
      animate: !options?.skipAnimation,
    });

    if (!isTauriRuntime()) {
      const latest = get();
      postBrowserDensityBroadcast(latest.senderId, {
        mode: latest.mode,
        revision: latest.revision,
      });
      return;
    }

    try {
      const persisted = await invokeDensityResetDefault();
      if (seq !== mutationSequence) {
        return;
      }
      const authoritativeMode = parseDensityMode(persisted.mode);
      set((prev) => ({
        mode: authoritativeMode,
        revision: Math.max(prev.revision, persisted.revision),
        lastError: null,
      }));
      const latest = get();
      commitDensitySideEffects(latest.mode, latest.revision, { animate: false });
    } catch (error) {
      if (seq !== mutationSequence) {
        return;
      }
      set({ lastError: normalizeAppError(error) });
    }
  },

  applyRemoteDensityState: (payload, currentWindowLabel) => {
    const current = get();
    const incomingMode = parseDensityMode(payload.mode);

    // Reject stale or duplicate revisions to prevent out-of-order overwrites or broadcast loops.
    if (payload.revision <= current.revision) {
      return;
    }

    if (currentWindowLabel && payload.originWindow === currentWindowLabel) {
      set({ revision: payload.revision });
      return;
    }

    writeMirroredDensityMode(incomingMode);
    set({
      mode: incomingMode,
      revision: payload.revision,
      lastSyncSource: 'cross-window',
      lastError: null,
    });
    commitDensitySideEffects(incomingMode, payload.revision, { animate: false });
  },

  clearError: () => set({ lastError: null }),
}));
