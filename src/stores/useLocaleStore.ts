import { create } from 'zustand';
import {
  I18N_NAMESPACES,
  applyI18nLanguage,
  detectRawSystemLocaleTag,
  getLoadedNamespacesForLocale,
  parseLanguageMode,
  readMirroredLanguageMode,
  resolveEffectiveLocale,
  resolveFormattingLocale,
  resolveTextDirection,
  writeMirroredLanguageMode,
  type I18nNamespace,
  type LanguageMode,
  type LocaleSnapshot,
  type LocaleSyncSource,
  type SupportedLocale,
  type TextDirection,
} from '@/i18n';
import { notifyLocaleAdapters } from '@/i18n/adapters';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeLocaleGetState,
  invokeLocaleSetMode,
  invokeLocaleSyncSystemLocale,
  isTauriRuntime,
  type LocaleStateDto,
} from '@/shared/ipc';

export const LOCALE_BROADCAST_CHANNEL = 'desktop-tools.locale.sync';

export interface LocaleBroadcastMessage {
  readonly senderId: string;
  readonly state: LocaleStateDto;
}

interface LocaleStoreState {
  readonly mode: LanguageMode;
  readonly systemLocale: string;
  readonly resolvedLocale: SupportedLocale;
  readonly formattingLocale: string;
  readonly dir: TextDirection;
  readonly loading: boolean;
  readonly loadedNamespaces: readonly I18nNamespace[];
  readonly revision: number;
  readonly initialized: boolean;
  readonly lastSyncSource: LocaleSyncSource;
  readonly lastError: AppError | null;
  readonly senderId: string;

  initializeLocale: () => Promise<void>;
  setLanguageMode: (mode: LanguageMode) => Promise<void>;
  refreshSystemLocale: () => Promise<void>;
  applyRemoteLocaleState: (payload: LocaleStateDto, currentWindowLabel?: string) => Promise<void>;
  clearError: () => void;
}

let localeMutationSequence = 0;

function createWindowSenderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `loc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildSnapshot(state: LocaleStoreState): LocaleSnapshot {
  return {
    mode: state.mode,
    systemLocale: state.systemLocale,
    resolvedLocale: state.resolvedLocale,
    formattingLocale: state.formattingLocale,
    dir: state.dir,
    revision: state.revision,
  };
}

function postBrowserLocaleBroadcast(senderId: string, state: LocaleStateDto): void {
  if (typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(LOCALE_BROADCAST_CHANNEL);
    const message: LocaleBroadcastMessage = { senderId, state };
    channel.postMessage(message);
    channel.close();
  } catch {
    // Ignore BroadcastChannel failures in restricted contexts.
  }
}

const initialMode = readMirroredLanguageMode();
const initialSystemLocale = detectRawSystemLocaleTag();
const initialResolved = resolveEffectiveLocale(initialMode, initialSystemLocale);
const initialFormatting = resolveFormattingLocale(initialResolved);
const initialDir = resolveTextDirection(initialResolved);

export const useLocaleStore = create<LocaleStoreState>((set, get) => ({
  mode: initialMode,
  systemLocale: initialSystemLocale,
  resolvedLocale: initialResolved,
  formattingLocale: initialFormatting,
  dir: initialDir,
  loading: false,
  loadedNamespaces: getLoadedNamespacesForLocale(initialResolved),
  revision: 0,
  initialized: false,
  lastSyncSource: 'init',
  lastError: null,
  senderId: createWindowSenderId(),

  initializeLocale: async () => {
    const browserSystemLocale = detectRawSystemLocaleTag();
    set({ loading: true });

    if (!isTauriRuntime()) {
      const storedMode = readMirroredLanguageMode();
      const resolved = resolveEffectiveLocale(storedMode, browserSystemLocale);
      const formatting = resolveFormattingLocale(resolved);
      const dir = resolveTextDirection(resolved);

      try {
        await applyI18nLanguage(resolved, I18N_NAMESPACES);
        set((prev) => ({
          mode: storedMode,
          systemLocale: browserSystemLocale,
          resolvedLocale: resolved,
          formattingLocale: formatting,
          dir,
          loading: false,
          loadedNamespaces: getLoadedNamespacesForLocale(resolved),
          revision: Math.max(prev.revision, 1),
          initialized: true,
          lastSyncSource: 'init',
          lastError: null,
        }));
        notifyLocaleAdapters(buildSnapshot(get()));
      } catch (error) {
        set({
          loading: false,
          initialized: true,
          lastError: normalizeAppError(error),
        });
      }
      return;
    }

    try {
      const remote = await invokeLocaleGetState();
      const authoritativeMode = parseLanguageMode(remote.mode);
      const effectiveSystem = remote.systemLocale || browserSystemLocale;
      const resolved = resolveEffectiveLocale(authoritativeMode, effectiveSystem);
      const formatting = resolveFormattingLocale(resolved, remote.formattingLocale);
      const dir = resolveTextDirection(resolved);

      await applyI18nLanguage(resolved, I18N_NAMESPACES);
      writeMirroredLanguageMode(authoritativeMode);

      set((prev) => ({
        mode: authoritativeMode,
        systemLocale: effectiveSystem,
        resolvedLocale: resolved,
        formattingLocale: formatting,
        dir,
        loading: false,
        loadedNamespaces: getLoadedNamespacesForLocale(resolved),
        revision: Math.max(prev.revision, remote.revision),
        initialized: true,
        lastSyncSource: 'init',
        lastError: null,
      }));
      notifyLocaleAdapters(buildSnapshot(get()));
    } catch (error) {
      set({
        loading: false,
        initialized: true,
        lastError: normalizeAppError(error),
      });
    }
  },

  setLanguageMode: async (nextMode) => {
    const safeMode = parseLanguageMode(nextMode);
    const current = get();
    const targetResolved = resolveEffectiveLocale(safeMode, current.systemLocale);
    const targetFormatting = resolveFormattingLocale(targetResolved);
    const targetDir = resolveTextDirection(targetResolved);

    if (safeMode === current.mode && targetResolved === current.resolvedLocale) {
      return;
    }

    const seq = ++localeMutationSequence;
    const nextLocalRevision = current.revision + 1;
    set({ loading: true, lastError: null });

    try {
      const applied = await applyI18nLanguage(targetResolved, I18N_NAMESPACES);
      if (!applied || seq !== localeMutationSequence) {
        return;
      }

      writeMirroredLanguageMode(safeMode);
      set({
        mode: safeMode,
        resolvedLocale: targetResolved,
        formattingLocale: targetFormatting,
        dir: targetDir,
        loading: false,
        loadedNamespaces: getLoadedNamespacesForLocale(targetResolved),
        revision: nextLocalRevision,
        lastSyncSource: 'local',
        lastError: null,
      });
      notifyLocaleAdapters(buildSnapshot(get()));
    } catch (error) {
      if (seq !== localeMutationSequence) {
        return;
      }
      // Keep active fallback language on failure without crashing or blanking the screen.
      set({
        loading: false,
        lastError: normalizeAppError(error),
      });
      return;
    }

    if (!isTauriRuntime()) {
      const latest = get();
      postBrowserLocaleBroadcast(latest.senderId, {
        mode: latest.mode,
        systemLocale: latest.systemLocale,
        resolvedLocale: latest.resolvedLocale,
        formattingLocale: latest.formattingLocale,
        revision: latest.revision,
      });
      return;
    }

    try {
      const persisted = await invokeLocaleSetMode(safeMode);
      if (seq !== localeMutationSequence) {
        return;
      }
      set((prev) => ({
        revision: Math.max(prev.revision, persisted.revision),
        systemLocale: persisted.systemLocale,
        formattingLocale: resolveFormattingLocale(prev.resolvedLocale, persisted.formattingLocale),
        lastError: null,
      }));
    } catch (error) {
      if (seq !== localeMutationSequence) {
        return;
      }
      set({ lastError: normalizeAppError(error) });
    }
  },

  refreshSystemLocale: async () => {
    const browserTag = detectRawSystemLocaleTag();
    const current = get();

    if (isTauriRuntime()) {
      try {
        const synced = await invokeLocaleSyncSystemLocale(browserTag);
        const nextResolved = resolveEffectiveLocale(current.mode, synced.systemLocale);
        if (synced.systemLocale !== current.systemLocale) {
          await applyI18nLanguage(nextResolved, I18N_NAMESPACES);
          set((prev) => ({
            systemLocale: synced.systemLocale,
            resolvedLocale: nextResolved,
            formattingLocale: resolveFormattingLocale(nextResolved, synced.formattingLocale),
            dir: resolveTextDirection(nextResolved),
            loadedNamespaces: getLoadedNamespacesForLocale(nextResolved),
            revision: Math.max(prev.revision, synced.revision),
            lastSyncSource: 'system',
          }));
          notifyLocaleAdapters(buildSnapshot(get()));
        }
      } catch {
        // Non-fatal: keep existing working locale.
      }
      return;
    }

    if (browserTag === current.systemLocale) {
      return;
    }

    // Never overwrite user's persisted LanguageMode on system locale change.
    const nextResolved = resolveEffectiveLocale(current.mode, browserTag);
    try {
      await applyI18nLanguage(nextResolved, I18N_NAMESPACES);
      set({
        systemLocale: browserTag,
        resolvedLocale: nextResolved,
        formattingLocale: resolveFormattingLocale(nextResolved),
        dir: resolveTextDirection(nextResolved),
        loadedNamespaces: getLoadedNamespacesForLocale(nextResolved),
        lastSyncSource: 'system',
      });
      notifyLocaleAdapters(buildSnapshot(get()));
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  applyRemoteLocaleState: async (payload, currentWindowLabel) => {
    const current = get();
    const incomingMode = parseLanguageMode(payload.mode);

    // Drop stale / out-of-order cross-window events.
    if (payload.revision <= current.revision) {
      return;
    }

    if (currentWindowLabel && payload.originWindow === currentWindowLabel) {
      set({ revision: payload.revision });
      return;
    }

    const seq = ++localeMutationSequence;
    const nextResolved = resolveEffectiveLocale(incomingMode, payload.systemLocale);
    const nextFormatting = resolveFormattingLocale(nextResolved, payload.formattingLocale);
    const nextDir = resolveTextDirection(nextResolved);

    set({ loading: true });
    try {
      const applied = await applyI18nLanguage(nextResolved, I18N_NAMESPACES);
      if (!applied || seq !== localeMutationSequence) {
        return;
      }

      writeMirroredLanguageMode(incomingMode);
      set({
        mode: incomingMode,
        systemLocale: payload.systemLocale,
        resolvedLocale: nextResolved,
        formattingLocale: nextFormatting,
        dir: nextDir,
        loading: false,
        loadedNamespaces: getLoadedNamespacesForLocale(nextResolved),
        revision: payload.revision,
        lastSyncSource: 'cross-window',
        lastError: null,
      });
      notifyLocaleAdapters(buildSnapshot(get()));
    } catch (error) {
      if (seq !== localeMutationSequence) {
        return;
      }
      set({
        loading: false,
        lastError: normalizeAppError(error),
      });
    }
  },

  clearError: () => set({ lastError: null }),
}));
