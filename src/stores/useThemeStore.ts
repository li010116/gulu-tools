import { create } from 'zustand';
import {
  applyThemeToDocument,
  detectSystemAccessibility,
  notifyThemeAdapters,
  parseThemeMode,
  readMirroredThemeMode,
  resolveContrastMode,
  resolveEffectiveTheme,
  resolveReducedMotion,
  resolveSystemTheme,
  runThemeTransition,
  writeMirroredThemeMode,
  type ContrastMode,
  type ContrastPreference,
  type ReducedMotionPreference,
  type ResolvedTheme,
  type ThemeMode,
  type ThemeSnapshot,
  type ThemeSyncSource,
  type ThemeTransitionOrigin,
} from '@/design-system/themes';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeThemeGetState,
  invokeThemeSetMode,
  invokeThemeSyncSystemTheme,
  isTauriRuntime,
  type ThemeStateDto,
} from '@/shared/ipc';

export const THEME_BROADCAST_CHANNEL = 'desktop-tools.theme.sync';

export interface ThemeBroadcastMessage {
  readonly senderId: string;
  readonly state: ThemeStateDto;
}

export interface SetThemeOptions {
  readonly origin?: ThemeTransitionOrigin;
  readonly skipAnimation?: boolean;
}

interface ThemeStoreState {
  readonly mode: ThemeMode;
  readonly systemTheme: ResolvedTheme;
  readonly resolvedTheme: ResolvedTheme;
  readonly contrastPreference: ContrastPreference;
  readonly systemHighContrast: boolean;
  readonly forcedColors: boolean;
  readonly resolvedContrast: ContrastMode;
  readonly reducedMotionPreference: ReducedMotionPreference;
  readonly systemReducedMotion: boolean;
  readonly resolvedReducedMotion: boolean;
  readonly revision: number;
  readonly initialized: boolean;
  readonly lastSyncSource: ThemeSyncSource;
  readonly lastError: AppError | null;
  readonly senderId: string;

  initializeTheme: () => Promise<void>;
  setThemeMode: (mode: ThemeMode, options?: SetThemeOptions) => Promise<void>;
  setContrastPreference: (preference: ContrastPreference) => void;
  setReducedMotionPreference: (preference: ReducedMotionPreference) => void;
  handleSystemThemeChange: (systemTheme: ResolvedTheme) => Promise<void>;
  reconcileSystemTheme: () => Promise<void>;
  handleAccessibilityMediaChange: () => void;
  applyRemoteThemeState: (payload: ThemeStateDto, currentWindowLabel?: string) => void;
  clearError: () => void;
}

let mutationSequence = 0;

function createWindowSenderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `win-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildSnapshot(state: ThemeStoreState): ThemeSnapshot {
  return {
    mode: state.mode,
    systemTheme: state.systemTheme,
    resolvedTheme: state.resolvedTheme,
    contrast: state.resolvedContrast,
    forcedColors: state.forcedColors,
    reducedMotion: state.resolvedReducedMotion,
    revision: state.revision,
  };
}

function commitThemeSideEffects(state: ThemeStoreState): void {
  applyThemeToDocument({
    resolvedTheme: state.resolvedTheme,
    contrast: state.resolvedContrast,
    forcedColors: state.forcedColors,
    reducedMotion: state.resolvedReducedMotion,
  });
  notifyThemeAdapters(buildSnapshot(state));
}

function postBrowserThemeBroadcast(senderId: string, state: ThemeStateDto): void {
  if (typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(THEME_BROADCAST_CHANNEL);
    const message: ThemeBroadcastMessage = { senderId, state };
    channel.postMessage(message);
    channel.close();
  } catch {
    // Ignore BroadcastChannel unavailability in restricted webviews.
  }
}

const initialMode = readMirroredThemeMode();
const initialSystemTheme = resolveSystemTheme();
const initialA11y = detectSystemAccessibility();
const initialResolvedTheme = resolveEffectiveTheme(initialMode, initialSystemTheme);
const initialContrast = resolveContrastMode('system', initialA11y);
const initialReducedMotion = resolveReducedMotion('system', initialA11y.systemReducedMotion);

export const useThemeStore = create<ThemeStoreState>((set, get) => ({
  mode: initialMode,
  systemTheme: initialSystemTheme,
  resolvedTheme: initialResolvedTheme,
  contrastPreference: 'system',
  systemHighContrast: initialA11y.systemHighContrast,
  forcedColors: initialA11y.forcedColors,
  resolvedContrast: initialContrast,
  reducedMotionPreference: 'system',
  systemReducedMotion: initialA11y.systemReducedMotion,
  resolvedReducedMotion: initialReducedMotion,
  revision: 0,
  initialized: false,
  lastSyncSource: 'init',
  lastError: null,
  senderId: createWindowSenderId(),

  initializeTheme: async () => {
    const liveSystem = resolveSystemTheme();
    const liveA11y = detectSystemAccessibility();

    if (!isTauriRuntime()) {
      const storedMode = readMirroredThemeMode();
      const resolved = resolveEffectiveTheme(storedMode, liveSystem);
      set((prev) => ({
        mode: storedMode,
        systemTheme: liveSystem,
        resolvedTheme: resolved,
        systemHighContrast: liveA11y.systemHighContrast,
        forcedColors: liveA11y.forcedColors,
        resolvedContrast: resolveContrastMode(prev.contrastPreference, liveA11y),
        systemReducedMotion: liveA11y.systemReducedMotion,
        resolvedReducedMotion: resolveReducedMotion(
          prev.reducedMotionPreference,
          liveA11y.systemReducedMotion,
        ),
        revision: Math.max(prev.revision, 1),
        initialized: true,
        lastSyncSource: 'init',
        lastError: null,
      }));
      commitThemeSideEffects(get());
      return;
    }

    try {
      const remote = await invokeThemeGetState();
      const authoritativeMode = parseThemeMode(remote.mode);
      const effectiveSystem = remote.systemTheme;
      const effectiveResolved = resolveEffectiveTheme(authoritativeMode, effectiveSystem);

      writeMirroredThemeMode(authoritativeMode);
      set((prev) => ({
        mode: authoritativeMode,
        systemTheme: effectiveSystem,
        resolvedTheme: effectiveResolved,
        systemHighContrast: liveA11y.systemHighContrast,
        forcedColors: liveA11y.forcedColors,
        resolvedContrast: resolveContrastMode(prev.contrastPreference, liveA11y),
        systemReducedMotion: liveA11y.systemReducedMotion,
        resolvedReducedMotion: resolveReducedMotion(
          prev.reducedMotionPreference,
          liveA11y.systemReducedMotion,
        ),
        revision: Math.max(prev.revision, remote.revision),
        initialized: true,
        lastSyncSource: 'init',
        lastError: null,
      }));
      commitThemeSideEffects(get());
    } catch (error) {
      const normalized = normalizeAppError(error);
      set({
        initialized: true,
        lastError: normalized,
      });
      commitThemeSideEffects(get());
    }
  },

  setThemeMode: async (nextMode, options) => {
    const safeMode = parseThemeMode(nextMode);
    const current = get();

    const seq = ++mutationSequence;
    const motionModeAttr =
      typeof document !== 'undefined' ? document.documentElement.dataset.motionMode : undefined;
    const pauseNonEssentialAttr =
      typeof document !== 'undefined'
        ? document.documentElement.dataset.pauseNonEssential === 'true'
        : false;
    const baseSkipAnimation =
      Boolean(options?.skipAnimation) ||
      current.resolvedReducedMotion ||
      current.forcedColors ||
      motionModeAttr === 'off' ||
      motionModeAttr === 'reduced' ||
      pauseNonEssentialAttr;

    if (!isTauriRuntime()) {
      const nextResolved = resolveEffectiveTheme(safeMode, current.systemTheme);
      const polarityChanged = nextResolved !== current.resolvedTheme;
      const modeChanged = safeMode !== current.mode;

      if (!modeChanged && !polarityChanged) {
        return;
      }

      const nextLocalRevision = current.revision + 1;
      writeMirroredThemeMode(safeMode);

      await runThemeTransition(
        () => {
          set({
            mode: safeMode,
            resolvedTheme: nextResolved,
            revision: nextLocalRevision,
            lastSyncSource: 'local',
            lastError: null,
          });
          commitThemeSideEffects(get());
        },
        {
          skipAnimation: baseSkipAnimation || !polarityChanged,
          origin: options?.origin,
        },
      );

      const latest = get();
      postBrowserThemeBroadcast(latest.senderId, {
        mode: latest.mode,
        systemTheme: latest.systemTheme,
        resolvedTheme: latest.resolvedTheme,
        revision: latest.revision,
      });
      return;
    }

    try {
      // Resolve authoritative OS systemTheme from Rust before committing DOM polarity
      // so switching from manual Light/Dark back to System never flashes a stale polarity.
      const persisted = await invokeThemeSetMode(safeMode);
      if (seq !== mutationSequence) {
        return;
      }

      const persistedMode = parseThemeMode(persisted.mode);
      const nextResolved = resolveEffectiveTheme(persistedMode, persisted.systemTheme);
      const latestBeforeCommit = get();
      const polarityChanged = nextResolved !== latestBeforeCommit.resolvedTheme;
      const modeChanged = persistedMode !== latestBeforeCommit.mode;
      const systemChanged = persisted.systemTheme !== latestBeforeCommit.systemTheme;

      if (!modeChanged && !polarityChanged && !systemChanged) {
        set((prev) => ({
          revision: Math.max(prev.revision, persisted.revision),
          lastError: null,
        }));
        return;
      }

      writeMirroredThemeMode(persistedMode);

      await runThemeTransition(
        () => {
          set((prev) => ({
            mode: persistedMode,
            systemTheme: persisted.systemTheme,
            resolvedTheme: nextResolved,
            revision: Math.max(prev.revision, persisted.revision),
            lastSyncSource: 'local',
            lastError: null,
          }));
          commitThemeSideEffects(get());
        },
        {
          skipAnimation: baseSkipAnimation || !polarityChanged,
          origin: options?.origin,
        },
      );
    } catch (error) {
      if (seq !== mutationSequence) {
        return;
      }
      const nextResolved = resolveEffectiveTheme(safeMode, current.systemTheme);
      writeMirroredThemeMode(safeMode);
      set({
        mode: safeMode,
        resolvedTheme: nextResolved,
        lastError: normalizeAppError(error),
      });
      commitThemeSideEffects(get());
    }
  },

  setContrastPreference: (preference) => {
    set((prev) => ({
      contrastPreference: preference,
      resolvedContrast: resolveContrastMode(preference, {
        forcedColors: prev.forcedColors,
        systemHighContrast: prev.systemHighContrast,
      }),
    }));
    commitThemeSideEffects(get());
  },

  setReducedMotionPreference: (preference) => {
    set((prev) => ({
      reducedMotionPreference: preference,
      resolvedReducedMotion: resolveReducedMotion(preference, prev.systemReducedMotion),
    }));
    commitThemeSideEffects(get());
  },

  handleSystemThemeChange: async (nextSystemTheme) => {
    const current = get();
    if (current.systemTheme === nextSystemTheme) {
      return;
    }

    // Never overwrite user's persisted `mode` when OS system theme changes.
    const nextResolved = resolveEffectiveTheme(current.mode, nextSystemTheme);
    set({
      systemTheme: nextSystemTheme,
      resolvedTheme: nextResolved,
      lastSyncSource: 'system',
    });
    commitThemeSideEffects(get());

    if (isTauriRuntime()) {
      try {
        const synced = await invokeThemeSyncSystemTheme(nextSystemTheme);
        set((prev) => ({
          systemTheme: synced.systemTheme,
          resolvedTheme: resolveEffectiveTheme(prev.mode, synced.systemTheme),
          revision: Math.max(prev.revision, synced.revision),
        }));
        commitThemeSideEffects(get());
      } catch {
        // Non-fatal: local system theme is already applied.
      }
    }
  },

  reconcileSystemTheme: async () => {
    if (!isTauriRuntime()) {
      await get().handleSystemThemeChange(resolveSystemTheme());
      return;
    }

    try {
      const remote = await invokeThemeGetState();
      const current = get();
      const authoritativeMode = parseThemeMode(remote.mode);
      const nextResolved = resolveEffectiveTheme(authoritativeMode, remote.systemTheme);
      if (
        remote.systemTheme === current.systemTheme &&
        authoritativeMode === current.mode &&
        nextResolved === current.resolvedTheme &&
        remote.revision <= current.revision
      ) {
        return;
      }

      writeMirroredThemeMode(authoritativeMode);
      set((prev) => ({
        mode: authoritativeMode,
        systemTheme: remote.systemTheme,
        resolvedTheme: nextResolved,
        revision: Math.max(prev.revision, remote.revision),
        lastSyncSource: 'system',
      }));
      commitThemeSideEffects(get());
    } catch {
      // Ignore transient IPC read errors during window focus/visibility transitions.
    }
  },

  handleAccessibilityMediaChange: () => {
    const liveA11y = detectSystemAccessibility();
    set((prev) => ({
      systemHighContrast: liveA11y.systemHighContrast,
      forcedColors: liveA11y.forcedColors,
      resolvedContrast: resolveContrastMode(prev.contrastPreference, liveA11y),
      systemReducedMotion: liveA11y.systemReducedMotion,
      resolvedReducedMotion: resolveReducedMotion(
        prev.reducedMotionPreference,
        liveA11y.systemReducedMotion,
      ),
    }));
    commitThemeSideEffects(get());
  },

  applyRemoteThemeState: (payload, currentWindowLabel) => {
    const current = get();
    const incomingMode = parseThemeMode(payload.mode);

    // Reject out-of-order / duplicate revisions to prevent stale overwrite or event loops.
    if (payload.revision <= current.revision) {
      return;
    }

    if (currentWindowLabel && payload.originWindow === currentWindowLabel) {
      set({ revision: payload.revision });
      return;
    }

    const nextResolved = resolveEffectiveTheme(incomingMode, payload.systemTheme);
    writeMirroredThemeMode(incomingMode);

    set({
      mode: incomingMode,
      systemTheme: payload.systemTheme,
      resolvedTheme: nextResolved,
      revision: payload.revision,
      lastSyncSource: 'cross-window',
      lastError: null,
    });
    commitThemeSideEffects(get());
  },

  clearError: () => set({ lastError: null }),
}));
