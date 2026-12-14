import { create } from 'zustand';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeSettingsGetState,
  invokeShortcutListGlobal,
  invokeShortcutUpdateGlobal,
  isTauriRuntime,
  type GlobalShortcutStatusDto,
  type ShortcutBindingPrefDto,
} from '@/shared/ipc';
import {
  DEFAULT_SHORTCUT_CATALOG,
  detectInternalShortcutConflicts,
  validateShortcutBinding,
  type ShortcutContextScope,
  type ShortcutDescriptor,
} from '@/shared/shortcuts';
import { useSettingsStore } from './useSettingsStore';

export interface EffectiveShortcutBinding {
  readonly descriptor: ShortcutDescriptor;
  readonly accelerator?: string;
  readonly enabled: boolean;
  readonly isModified: boolean;
  readonly registered: boolean;
  readonly errorReason?: string;
}

export interface ShortcutUpdateOutcome {
  readonly ok: boolean;
  readonly reverted: boolean;
  readonly conflicts: readonly string[];
  readonly errorKey?: string;
  readonly errorReason?: string;
}

interface ShortcutStoreState {
  readonly descriptors: readonly ShortcutDescriptor[];
  readonly globalStatuses: Readonly<Record<string, GlobalShortcutStatusDto>>;
  readonly activeContextScopes: readonly ShortcutContextScope[];
  readonly isRecording: boolean;
  readonly initialized: boolean;
  readonly busy: boolean;
  readonly lastError: AppError | null;

  initializeShortcuts: () => Promise<void>;
  applyGlobalStatuses: (statuses: readonly GlobalShortcutStatusDto[]) => void;
  registerShortcutDescriptors: (extra: readonly ShortcutDescriptor[]) => void;
  pushContextScope: (scope: ShortcutContextScope) => void;
  popContextScope: (scope: ShortcutContextScope) => void;
  setRecording: (recording: boolean) => void;
  getEffectiveBinding: (id: string) => EffectiveShortcutBinding | undefined;
  getAllEffectiveBindings: () => readonly EffectiveShortcutBinding[];
  updateShortcutBinding: (
    id: string,
    patch: { readonly accelerator?: string; readonly enabled?: boolean },
  ) => Promise<ShortcutUpdateOutcome>;
  replaceConflictAndUpdate: (
    targetId: string,
    conflictId: string,
    accelerator: string,
  ) => Promise<ShortcutUpdateOutcome>;
  resetShortcut: (id: string) => Promise<ShortcutUpdateOutcome>;
  resetAllShortcuts: () => Promise<void>;
  clearError: () => void;
}

function toStatusMap(
  statuses: readonly GlobalShortcutStatusDto[],
): Readonly<Record<string, GlobalShortcutStatusDto>> {
  const out: Record<string, GlobalShortcutStatusDto> = {};
  for (const item of statuses) {
    out[item.id] = item;
  }
  return out;
}

export const useShortcutStore = create<ShortcutStoreState>((set, get) => ({
  descriptors: DEFAULT_SHORTCUT_CATALOG,
  globalStatuses: {},
  activeContextScopes: ['app', 'workspace'],
  isRecording: false,
  initialized: false,
  busy: false,
  lastError: null,

  initializeShortcuts: async () => {
    if (!isTauriRuntime()) {
      set({ initialized: true, lastError: null });
      return;
    }

    try {
      const statuses = await invokeShortcutListGlobal();
      set({
        globalStatuses: toStatusMap(statuses),
        initialized: true,
        lastError: null,
      });
    } catch (error) {
      set({
        initialized: true,
        lastError: normalizeAppError(error),
      });
    }
  },

  applyGlobalStatuses: (statuses) => {
    set({ globalStatuses: toStatusMap(statuses) });
  },

  registerShortcutDescriptors: (extra) => {
    const existing = new Map(get().descriptors.map((d) => [d.id, d]));
    for (const item of extra) {
      existing.set(item.id, item);
    }
    set({ descriptors: Array.from(existing.values()) });
  },

  pushContextScope: (scope) => {
    const current = get().activeContextScopes;
    set({
      activeContextScopes: [...current.filter((s) => s !== scope), scope],
    });
  },

  popContextScope: (scope) => {
    if (scope === 'app') return;
    set({
      activeContextScopes: get().activeContextScopes.filter((s) => s !== scope),
    });
  },

  setRecording: (recording) => {
    set({ isRecording: recording });
  },

  getEffectiveBinding: (id) => {
    const descriptor = get().descriptors.find((d) => d.id === id);
    if (!descriptor) return undefined;

    const saved = useSettingsStore.getState().shortcuts.bindings[id];
    const accelerator = saved !== undefined ? saved.accelerator : descriptor.defaultAccelerator;
    const enabled = saved !== undefined ? saved.enabled : descriptor.defaultEnabled;
    const isModified =
      saved !== undefined &&
      (saved.accelerator !== descriptor.defaultAccelerator ||
        saved.enabled !== descriptor.defaultEnabled);

    if (descriptor.scope === 'global') {
      const status = get().globalStatuses[id];
      const registered = isTauriRuntime()
        ? Boolean(status?.registered)
        : descriptor.implemented && enabled && Boolean(accelerator);
      return {
        descriptor,
        accelerator,
        enabled,
        isModified,
        registered,
        errorReason: status?.errorReason,
      };
    }

    return {
      descriptor,
      accelerator,
      enabled,
      isModified,
      registered: descriptor.implemented && enabled && Boolean(accelerator),
    };
  },

  getAllEffectiveBindings: () => {
    const result: EffectiveShortcutBinding[] = [];
    for (const descriptor of get().descriptors) {
      const eff = get().getEffectiveBinding(descriptor.id);
      if (eff) result.push(eff);
    }
    return result;
  },

  updateShortcutBinding: async (id, patch) => {
    const descriptor = get().descriptors.find((d) => d.id === id);
    if (!descriptor) {
      return {
        ok: false,
        reverted: false,
        conflicts: [],
        errorKey: 'desktopIntegration:shortcuts.validation.notFound',
      };
    }

    const current = get().getEffectiveBinding(id);
    const nextEnabled = patch.enabled ?? current?.enabled ?? descriptor.defaultEnabled;
    let nextAccelerator =
      patch.accelerator !== undefined ? patch.accelerator : current?.accelerator;

    if (nextAccelerator !== undefined && nextAccelerator.trim() === '') {
      nextAccelerator = undefined;
    }

    if (nextEnabled && nextAccelerator) {
      const validation = validateShortcutBinding(nextAccelerator, descriptor.scope);
      if (!validation.valid) {
        return {
          ok: false,
          reverted: false,
          conflicts: [],
          errorKey: validation.errorKey,
        };
      }
      nextAccelerator = validation.normalized;
    } else if (nextEnabled && !nextAccelerator) {
      return {
        ok: false,
        reverted: false,
        conflicts: [],
        errorKey: 'desktopIntegration:shortcuts.validation.incomplete',
      };
    }

    if (nextEnabled && nextAccelerator) {
      const candidates = get()
        .getAllEffectiveBindings()
        .map((item) => ({
          id: item.descriptor.id,
          scope: item.descriptor.scope,
          contextScope: item.descriptor.contextScope,
          accelerator: item.accelerator,
          enabled: item.enabled,
        }));
      const conflicts = detectInternalShortcutConflicts(candidates, id, nextAccelerator);
      if (conflicts.length > 0) {
        return {
          ok: false,
          reverted: false,
          conflicts,
          errorKey: 'desktopIntegration:shortcuts.validation.conflict',
        };
      }
    }

    if (descriptor.scope === 'global' && descriptor.implemented && isTauriRuntime()) {
      set({ busy: true, lastError: null });
      try {
        const result = await invokeShortcutUpdateGlobal({
          id,
          accelerator: nextAccelerator ?? null,
          enabled: nextEnabled,
        });
        set({
          globalStatuses: toStatusMap(result.allStatuses),
          busy: false,
        });
        // Refresh authoritative settings after backend update or rollback.
        const freshSettings = await invokeSettingsGetState();
        useSettingsStore.getState().applyRemoteSettingsState(freshSettings);

        if (result.reverted || (nextEnabled && !result.status.registered)) {
          return {
            ok: false,
            reverted: result.reverted,
            conflicts: [],
            errorKey: 'desktopIntegration:shortcuts.validation.osRegistrationFailed',
            errorReason: result.status.errorReason,
          };
        }
        return { ok: true, reverted: false, conflicts: [] };
      } catch (error) {
        const appErr = normalizeAppError(error);
        set({ busy: false, lastError: appErr });
        return {
          ok: false,
          reverted: true,
          conflicts: [],
          errorKey: appErr.messageKey,
          errorReason: appErr.code,
        };
      }
    }

    const prevBindings = useSettingsStore.getState().shortcuts.bindings;
    const nextBindings: Record<string, ShortcutBindingPrefDto> = {
      ...prevBindings,
      [id]: {
        accelerator: nextAccelerator,
        enabled: nextEnabled,
      },
    };
    await useSettingsStore.getState().updateShortcuts({ bindings: nextBindings });
    return { ok: true, reverted: false, conflicts: [] };
  },

  replaceConflictAndUpdate: async (targetId, conflictId, accelerator) => {
    const conflictOutcome = await get().updateShortcutBinding(conflictId, {
      enabled: false,
    });
    if (!conflictOutcome.ok) {
      return conflictOutcome;
    }
    return get().updateShortcutBinding(targetId, {
      accelerator,
      enabled: true,
    });
  },

  resetShortcut: async (id) => {
    const descriptor = get().descriptors.find((d) => d.id === id);
    if (!descriptor) {
      return { ok: false, reverted: false, conflicts: [] };
    }
    return get().updateShortcutBinding(id, {
      accelerator: descriptor.defaultAccelerator,
      enabled: descriptor.defaultEnabled,
    });
  },

  resetAllShortcuts: async () => {
    set({ busy: true, lastError: null });
    try {
      await useSettingsStore.getState().resetCategory('shortcuts');
      if (isTauriRuntime()) {
        const statuses = await invokeShortcutListGlobal();
        set({ globalStatuses: toStatusMap(statuses) });
      }
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    } finally {
      set({ busy: false });
    }
  },

  clearError: () => set({ lastError: null }),
}));
