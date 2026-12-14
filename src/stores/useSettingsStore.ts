import { create } from 'zustand';
import {
  applyAppearanceToDocument,
  normalizeAccentColor,
  type AccentColorValue,
  type MonoFontPreset,
  type UiFontPreset,
  type UiFontScale,
} from '@/design-system/themes';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeSettingsGetState,
  invokeSettingsResetCategory,
  invokeSettingsUpdateAccessibility,
  invokeSettingsUpdateAppearance,
  invokeSettingsUpdateDeveloper,
  invokeSettingsUpdateGeneral,
  invokeSettingsUpdateLocaleFormat,
  invokeSettingsUpdateModuleConfig,
  invokeSettingsUpdateNotifications,
  invokeSettingsUpdateShortcuts,
  invokeSettingsUpdateTasks,
  isTauriRuntime,
  type AccessibilityPreferencesDto,
  type AppearancePreferencesDto,
  type CloseBehaviorMode,
  type DeveloperPreferencesDto,
  type DndMode,
  type GeneralPreferencesDto,
  type LocaleFormatPreferencesDto,
  type NotificationPreferencesDto,
  type ResetSettingsCategory,
  type SettingsMigrationInfoDto,
  type SettingsStateDto,
  type ShortcutPreferencesDto,
  type TaskPreferencesDto,
  type UpdateAccessibilitySettingsRequest,
  type UpdateAppearanceSettingsRequest,
  type UpdateDeveloperSettingsRequest,
  type UpdateGeneralSettingsRequest,
  type UpdateLocaleFormatSettingsRequest,
  type UpdateNotificationSettingsRequest,
  type UpdateShortcutSettingsRequest,
  type UpdateTaskSettingsRequest,
} from '@/shared/ipc';

export const SETTINGS_MIRROR_STORAGE_KEY = 'desktop-tools.settings-prefs.v2';
export const SETTINGS_BROADCAST_CHANNEL = 'desktop-tools.settings.sync';
export const CURRENT_SETTINGS_SCHEMA_VERSION = 2;

export interface SettingsBroadcastMessage {
  readonly senderId: string;
  readonly state: SettingsStateDto;
}

export const DEFAULT_GENERAL_PREFS: GeneralPreferencesDto = {
  defaultStartRoute: '/overview',
  restoreLastWorkspace: false,
  lastVisitedRoute: undefined,
  recordRecentModules: true,
  restoreWindowBounds: true,
  restoreWindowMaximized: true,
  launchOnBoot: false,
  startMinimized: false,
  startInTray: false,
  closeBehavior: 'ask',
  trayEnabled: true,
  backgroundPromptShown: false,
};

export const DEFAULT_SHORTCUT_PREFS: ShortcutPreferencesDto = {
  bindings: {},
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferencesDto = {
  inAppEnabled: true,
  windowsNativeEnabled: true,
  soundEnabled: true,
  dndMode: 'off',
  dndStartHour: 22,
  dndEndHour: 8,
  retentionDays: 7,
  taskCompletionNotify: true,
  moduleOverrides: {},
};

export const DEFAULT_TASK_PREFS: TaskPreferencesDto = {
  notifyOnComplete: true,
  notifyOnFailure: true,
  maxHistory: 100,
};

export const DEFAULT_APPEARANCE_PREFS: AppearancePreferencesDto = {
  accentColor: 'cobalt',
  uiFontPreset: 'system',
  uiFontScale: 100,
  monoFontPreset: 'cascadia',
  editorFontSize: 13,
};

export const DEFAULT_LOCALE_FORMAT_PREFS: LocaleFormatPreferencesDto = {
  dateFormat: 'locale',
  timeFormat: 'locale',
  fileSizeStandard: 'binary',
  networkRateUnit: 'bit',
  numberGrouping: true,
};

export const DEFAULT_ACCESSIBILITY_PREFS: AccessibilityPreferencesDto = {
  contrastPreference: 'system',
  reducedMotionPreference: 'system',
  enhancedFocusRing: false,
};

export const DEFAULT_DEVELOPER_PREFS: DeveloperPreferencesDto = {
  developerModeEnabled: false,
  diagnosticLogLevel: 'info',
};

const VALID_START_ROUTES = new Set([
  '/overview',
  '/process',
  '/monitor',
  '/frp',
  '/api',
  '/clipboard',
  '/launcher',
  '/capture',
]);

const VALID_UI_FONTS = new Set<UiFontPreset>(['system', 'segoe', 'yahei']);
const VALID_MONO_FONTS = new Set<MonoFontPreset>(['cascadia', 'jetbrains', 'consolas', 'system']);
const VALID_UI_SCALES = new Set<UiFontScale>([90, 100, 110, 120]);
const VALID_CLOSE_BEHAVIORS = new Set<CloseBehaviorMode>(['ask', 'minimize-to-tray', 'exit']);
const VALID_DND_MODES = new Set<DndMode>(['off', 'on', 'scheduled']);

function sanitizeCloseBehaviorClient(raw: unknown): CloseBehaviorMode {
  return typeof raw === 'string' && VALID_CLOSE_BEHAVIORS.has(raw as CloseBehaviorMode)
    ? (raw as CloseBehaviorMode)
    : 'ask';
}

function sanitizeDndModeClient(raw: unknown): DndMode {
  return typeof raw === 'string' && VALID_DND_MODES.has(raw as DndMode) ? (raw as DndMode) : 'off';
}

function sanitizeHourClient(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.min(23, Math.max(0, Math.round(raw)))
    : fallback;
}

function sanitizeRangeClient(raw: unknown, min: number, max: number, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.min(max, Math.max(min, Math.round(raw)))
    : fallback;
}

export function sanitizeStartRouteClient(raw: string | undefined): string {
  if (!raw) return '/overview';
  const trimmed = raw.trim();
  return VALID_START_ROUTES.has(trimmed) ? trimmed : '/overview';
}

export function sanitizeUiFontScaleClient(raw: number | undefined): UiFontScale {
  if (typeof raw === 'number' && VALID_UI_SCALES.has(raw as UiFontScale)) {
    return raw as UiFontScale;
  }
  return 100;
}

export function sanitizeEditorFontSizeClient(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return 13;
  }
  return Math.min(20, Math.max(11, Math.round(raw)));
}

function createWindowSenderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `set-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const SENSITIVE_KEY_MARKERS = [
  'password',
  'passwd',
  'token',
  'secret',
  'authorization',
  'api_key',
  'apikey',
  'credential',
];

export function isSensitiveKeyName(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_KEY_MARKERS.some((marker) => lower.includes(marker));
}

export function stripSensitiveKeysClient(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripSensitiveKeysClient);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (!isSensitiveKeyName(k)) {
        out[k] = stripSensitiveKeysClient(v);
      }
    }
    return out;
  }
  return value;
}

function syncAppearanceDom(
  appearance: AppearancePreferencesDto,
  accessibility: AccessibilityPreferencesDto,
): void {
  applyAppearanceToDocument({
    accentColor: appearance.accentColor,
    uiFontPreset: appearance.uiFontPreset,
    uiFontScale: appearance.uiFontScale,
    monoFontPreset: appearance.monoFontPreset,
    editorFontSize: appearance.editorFontSize,
    enhancedFocusRing: accessibility.enhancedFocusRing,
  });
}

function readMirroredSettings(): Omit<SettingsStateDto, 'revision' | 'originWindow'> {
  const defaults: Omit<SettingsStateDto, 'revision' | 'originWindow'> = {
    schemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
    general: DEFAULT_GENERAL_PREFS,
    appearance: DEFAULT_APPEARANCE_PREFS,
    localeFormat: DEFAULT_LOCALE_FORMAT_PREFS,
    accessibility: DEFAULT_ACCESSIBILITY_PREFS,
    developer: DEFAULT_DEVELOPER_PREFS,
    shortcuts: DEFAULT_SHORTCUT_PREFS,
    notifications: DEFAULT_NOTIFICATION_PREFS,
    tasks: DEFAULT_TASK_PREFS,
    moduleSettings: {},
    migration: {
      schemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
      migrated: false,
      fromVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
      warnings: [],
    },
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(SETTINGS_MIRROR_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<SettingsStateDto>;
    return {
      schemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
      general: {
        ...DEFAULT_GENERAL_PREFS,
        ...(parsed.general ?? {}),
        defaultStartRoute: sanitizeStartRouteClient(parsed.general?.defaultStartRoute),
        lastVisitedRoute: parsed.general?.lastVisitedRoute
          ? sanitizeStartRouteClient(parsed.general.lastVisitedRoute)
          : undefined,
        closeBehavior: sanitizeCloseBehaviorClient(parsed.general?.closeBehavior),
      },
      appearance: {
        accentColor: normalizeAccentColor(parsed.appearance?.accentColor),
        uiFontPreset:
          parsed.appearance?.uiFontPreset && VALID_UI_FONTS.has(parsed.appearance.uiFontPreset)
            ? parsed.appearance.uiFontPreset
            : 'system',
        uiFontScale: sanitizeUiFontScaleClient(parsed.appearance?.uiFontScale),
        monoFontPreset:
          parsed.appearance?.monoFontPreset &&
          VALID_MONO_FONTS.has(parsed.appearance.monoFontPreset)
            ? parsed.appearance.monoFontPreset
            : 'cascadia',
        editorFontSize: sanitizeEditorFontSizeClient(parsed.appearance?.editorFontSize),
      },
      localeFormat: {
        ...DEFAULT_LOCALE_FORMAT_PREFS,
        ...(parsed.localeFormat ?? {}),
      },
      accessibility: {
        ...DEFAULT_ACCESSIBILITY_PREFS,
        ...(parsed.accessibility ?? {}),
      },
      developer: {
        ...DEFAULT_DEVELOPER_PREFS,
        ...(parsed.developer ?? {}),
      },
      shortcuts: {
        bindings:
          parsed.shortcuts?.bindings && typeof parsed.shortcuts.bindings === 'object'
            ? parsed.shortcuts.bindings
            : {},
      },
      notifications: {
        ...DEFAULT_NOTIFICATION_PREFS,
        ...(parsed.notifications ?? {}),
        dndMode: sanitizeDndModeClient(parsed.notifications?.dndMode),
        dndStartHour: sanitizeHourClient(parsed.notifications?.dndStartHour, 22),
        dndEndHour: sanitizeHourClient(parsed.notifications?.dndEndHour, 8),
        retentionDays: sanitizeRangeClient(parsed.notifications?.retentionDays, 1, 90, 7),
        moduleOverrides:
          parsed.notifications?.moduleOverrides &&
          typeof parsed.notifications.moduleOverrides === 'object'
            ? parsed.notifications.moduleOverrides
            : {},
      },
      tasks: {
        ...DEFAULT_TASK_PREFS,
        ...(parsed.tasks ?? {}),
        maxHistory: sanitizeRangeClient(parsed.tasks?.maxHistory, 10, 500, 100),
      },
      moduleSettings:
        parsed.moduleSettings && typeof parsed.moduleSettings === 'object'
          ? (stripSensitiveKeysClient(parsed.moduleSettings) as Record<string, unknown>)
          : {},
      migration: defaults.migration,
    };
  } catch {
    return defaults;
  }
}

function writeMirroredSettings(state: Omit<SettingsStateDto, 'revision' | 'originWindow'>): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(SETTINGS_MIRROR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors.
  }
}

function postBrowserSettingsBroadcast(senderId: string, state: SettingsStateDto): void {
  if (typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(SETTINGS_BROADCAST_CHANNEL);
    const payload: SettingsBroadcastMessage = { senderId, state };
    channel.postMessage(payload);
    channel.close();
  } catch {
    // Ignore unavailable BroadcastChannel.
  }
}

interface SettingsStoreState {
  readonly schemaVersion: number;
  readonly general: GeneralPreferencesDto;
  readonly appearance: AppearancePreferencesDto;
  readonly localeFormat: LocaleFormatPreferencesDto;
  readonly accessibility: AccessibilityPreferencesDto;
  readonly developer: DeveloperPreferencesDto;
  readonly shortcuts: ShortcutPreferencesDto;
  readonly notifications: NotificationPreferencesDto;
  readonly tasks: TaskPreferencesDto;
  readonly moduleSettings: Readonly<Record<string, unknown>>;
  readonly migration: SettingsMigrationInfoDto;
  readonly revision: number;
  readonly initialized: boolean;
  readonly saving: boolean;
  readonly lastError: AppError | null;
  readonly senderId: string;

  initializeSettings: () => Promise<void>;
  updateGeneral: (patch: UpdateGeneralSettingsRequest) => Promise<void>;
  updateAppearance: (patch: UpdateAppearanceSettingsRequest) => Promise<void>;
  updateLocaleFormat: (patch: UpdateLocaleFormatSettingsRequest) => Promise<void>;
  updateAccessibility: (patch: UpdateAccessibilitySettingsRequest) => Promise<void>;
  updateDeveloper: (patch: UpdateDeveloperSettingsRequest) => Promise<void>;
  updateShortcuts: (patch: UpdateShortcutSettingsRequest) => Promise<void>;
  updateNotifications: (patch: UpdateNotificationSettingsRequest) => Promise<void>;
  updateTasks: (patch: UpdateTaskSettingsRequest) => Promise<void>;
  updateModuleConfig: (moduleId: string, value: unknown) => Promise<void>;
  resetCategory: (category: ResetSettingsCategory) => Promise<void>;
  applyRemoteSettingsState: (dto: SettingsStateDto, currentWindowLabel?: string) => void;
  clearError: () => void;
}

const initialMirror = readMirroredSettings();

export const useSettingsStore = create<SettingsStoreState>((set, get) => {
  const applyDto = (dto: SettingsStateDto) => {
    set({
      schemaVersion: dto.schemaVersion,
      general: dto.general,
      appearance: dto.appearance,
      localeFormat: dto.localeFormat,
      accessibility: dto.accessibility,
      developer: dto.developer,
      shortcuts: dto.shortcuts ?? DEFAULT_SHORTCUT_PREFS,
      notifications: dto.notifications ?? DEFAULT_NOTIFICATION_PREFS,
      tasks: dto.tasks ?? DEFAULT_TASK_PREFS,
      moduleSettings: dto.moduleSettings,
      migration: dto.migration,
      revision: dto.revision,
      initialized: true,
      saving: false,
      lastError: null,
    });
    writeMirroredSettings({
      schemaVersion: dto.schemaVersion,
      general: dto.general,
      appearance: dto.appearance,
      localeFormat: dto.localeFormat,
      accessibility: dto.accessibility,
      developer: dto.developer,
      shortcuts: dto.shortcuts ?? DEFAULT_SHORTCUT_PREFS,
      notifications: dto.notifications ?? DEFAULT_NOTIFICATION_PREFS,
      tasks: dto.tasks ?? DEFAULT_TASK_PREFS,
      moduleSettings: dto.moduleSettings,
      migration: dto.migration,
    });
    syncAppearanceDom(dto.appearance, dto.accessibility);
  };

  const commitBrowserSnapshot = (
    partial: Partial<
      Pick<
        SettingsStoreState,
        | 'general'
        | 'appearance'
        | 'localeFormat'
        | 'accessibility'
        | 'developer'
        | 'shortcuts'
        | 'notifications'
        | 'tasks'
        | 'moduleSettings'
      >
    >,
  ) => {
    const cur = get();
    const nextDto: SettingsStateDto = {
      schemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
      general: partial.general ?? cur.general,
      appearance: partial.appearance ?? cur.appearance,
      localeFormat: partial.localeFormat ?? cur.localeFormat,
      accessibility: partial.accessibility ?? cur.accessibility,
      developer: partial.developer ?? cur.developer,
      shortcuts: partial.shortcuts ?? cur.shortcuts,
      notifications: partial.notifications ?? cur.notifications,
      tasks: partial.tasks ?? cur.tasks,
      moduleSettings: partial.moduleSettings ?? cur.moduleSettings,
      migration: cur.migration,
      revision: cur.revision + 1,
    };
    applyDto(nextDto);
    postBrowserSettingsBroadcast(cur.senderId, nextDto);
  };

  return {
    ...initialMirror,
    revision: 0,
    initialized: false,
    saving: false,
    lastError: null,
    senderId: createWindowSenderId(),

    initializeSettings: async () => {
      if (!isTauriRuntime()) {
        const snapshot = readMirroredSettings();
        syncAppearanceDom(snapshot.appearance, snapshot.accessibility);
        set({
          ...snapshot,
          revision: Math.max(get().revision, 1),
          initialized: true,
          lastError: null,
        });
        return;
      }

      try {
        const dto = await invokeSettingsGetState();
        applyDto(dto);
      } catch (error) {
        syncAppearanceDom(get().appearance, get().accessibility);
        set({
          initialized: true,
          lastError: normalizeAppError(error),
        });
      }
    },

    updateGeneral: async (patch) => {
      if (!isTauriRuntime()) {
        const cur = get().general;
        const next: GeneralPreferencesDto = {
          defaultStartRoute:
            patch.defaultStartRoute !== undefined
              ? sanitizeStartRouteClient(patch.defaultStartRoute)
              : cur.defaultStartRoute,
          restoreLastWorkspace: patch.restoreLastWorkspace ?? cur.restoreLastWorkspace,
          lastVisitedRoute:
            patch.lastVisitedRoute === null
              ? undefined
              : patch.lastVisitedRoute !== undefined
                ? sanitizeStartRouteClient(patch.lastVisitedRoute)
                : cur.lastVisitedRoute,
          recordRecentModules: patch.recordRecentModules ?? cur.recordRecentModules,
          restoreWindowBounds: patch.restoreWindowBounds ?? cur.restoreWindowBounds,
          restoreWindowMaximized: patch.restoreWindowMaximized ?? cur.restoreWindowMaximized,
          launchOnBoot: patch.launchOnBoot ?? cur.launchOnBoot,
          startMinimized: patch.startMinimized ?? cur.startMinimized,
          startInTray: patch.startInTray ?? cur.startInTray,
          closeBehavior:
            patch.closeBehavior !== undefined
              ? sanitizeCloseBehaviorClient(patch.closeBehavior)
              : cur.closeBehavior,
          trayEnabled: patch.trayEnabled ?? cur.trayEnabled,
          backgroundPromptShown: patch.backgroundPromptShown ?? cur.backgroundPromptShown,
        };
        commitBrowserSnapshot({ general: next });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateGeneral(patch);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    updateAppearance: async (patch) => {
      if (!isTauriRuntime()) {
        const cur = get().appearance;
        const next: AppearancePreferencesDto = {
          accentColor:
            patch.accentColor !== undefined
              ? (normalizeAccentColor(patch.accentColor) as AccentColorValue)
              : cur.accentColor,
          uiFontPreset:
            patch.uiFontPreset && VALID_UI_FONTS.has(patch.uiFontPreset)
              ? patch.uiFontPreset
              : cur.uiFontPreset,
          uiFontScale:
            patch.uiFontScale !== undefined
              ? sanitizeUiFontScaleClient(patch.uiFontScale)
              : cur.uiFontScale,
          monoFontPreset:
            patch.monoFontPreset && VALID_MONO_FONTS.has(patch.monoFontPreset)
              ? patch.monoFontPreset
              : cur.monoFontPreset,
          editorFontSize:
            patch.editorFontSize !== undefined
              ? sanitizeEditorFontSizeClient(patch.editorFontSize)
              : cur.editorFontSize,
        };
        commitBrowserSnapshot({ appearance: next });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateAppearance(patch);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    updateLocaleFormat: async (patch) => {
      if (!isTauriRuntime()) {
        const cur = get().localeFormat;
        commitBrowserSnapshot({
          localeFormat: {
            ...cur,
            ...patch,
          },
        });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateLocaleFormat(patch);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    updateAccessibility: async (patch) => {
      if (!isTauriRuntime()) {
        const cur = get().accessibility;
        commitBrowserSnapshot({
          accessibility: {
            ...cur,
            ...patch,
          },
        });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateAccessibility(patch);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    updateDeveloper: async (patch) => {
      if (!isTauriRuntime()) {
        const cur = get().developer;
        commitBrowserSnapshot({
          developer: {
            ...cur,
            ...patch,
          },
        });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateDeveloper(patch);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    updateShortcuts: async (patch) => {
      if (!isTauriRuntime()) {
        commitBrowserSnapshot({
          shortcuts: {
            bindings: { ...patch.bindings },
          },
        });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateShortcuts(patch);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    updateNotifications: async (patch) => {
      if (!isTauriRuntime()) {
        const cur = get().notifications;
        commitBrowserSnapshot({
          notifications: {
            inAppEnabled: patch.inAppEnabled ?? cur.inAppEnabled,
            windowsNativeEnabled: patch.windowsNativeEnabled ?? cur.windowsNativeEnabled,
            soundEnabled: patch.soundEnabled ?? cur.soundEnabled,
            dndMode:
              patch.dndMode !== undefined ? sanitizeDndModeClient(patch.dndMode) : cur.dndMode,
            dndStartHour:
              patch.dndStartHour !== undefined
                ? sanitizeHourClient(patch.dndStartHour, cur.dndStartHour)
                : cur.dndStartHour,
            dndEndHour:
              patch.dndEndHour !== undefined
                ? sanitizeHourClient(patch.dndEndHour, cur.dndEndHour)
                : cur.dndEndHour,
            retentionDays:
              patch.retentionDays !== undefined
                ? sanitizeRangeClient(patch.retentionDays, 1, 90, cur.retentionDays)
                : cur.retentionDays,
            taskCompletionNotify: patch.taskCompletionNotify ?? cur.taskCompletionNotify,
            moduleOverrides: patch.moduleOverrides ?? cur.moduleOverrides,
          },
        });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateNotifications(patch);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    updateTasks: async (patch) => {
      if (!isTauriRuntime()) {
        const cur = get().tasks;
        commitBrowserSnapshot({
          tasks: {
            notifyOnComplete: patch.notifyOnComplete ?? cur.notifyOnComplete,
            notifyOnFailure: patch.notifyOnFailure ?? cur.notifyOnFailure,
            maxHistory:
              patch.maxHistory !== undefined
                ? sanitizeRangeClient(patch.maxHistory, 10, 500, cur.maxHistory)
                : cur.maxHistory,
          },
        });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateTasks(patch);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    updateModuleConfig: async (moduleId, value) => {
      const sanitized = stripSensitiveKeysClient(value);
      if (!isTauriRuntime()) {
        const nextMap = {
          ...get().moduleSettings,
          [moduleId]: sanitized,
        };
        commitBrowserSnapshot({ moduleSettings: nextMap });
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsUpdateModuleConfig(moduleId, sanitized);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    resetCategory: async (category) => {
      if (!isTauriRuntime()) {
        const cur = get();
        if (category === 'general') {
          commitBrowserSnapshot({ general: DEFAULT_GENERAL_PREFS });
        } else if (category === 'appearance') {
          commitBrowserSnapshot({ appearance: DEFAULT_APPEARANCE_PREFS });
        } else if (category === 'localeFormat') {
          commitBrowserSnapshot({ localeFormat: DEFAULT_LOCALE_FORMAT_PREFS });
        } else if (category === 'accessibility') {
          commitBrowserSnapshot({ accessibility: DEFAULT_ACCESSIBILITY_PREFS });
        } else if (category === 'developer') {
          commitBrowserSnapshot({ developer: DEFAULT_DEVELOPER_PREFS });
        } else if (category === 'shortcuts') {
          commitBrowserSnapshot({ shortcuts: DEFAULT_SHORTCUT_PREFS });
        } else if (category === 'notifications') {
          commitBrowserSnapshot({ notifications: DEFAULT_NOTIFICATION_PREFS });
        } else if (category === 'tasks') {
          commitBrowserSnapshot({ tasks: DEFAULT_TASK_PREFS });
        } else if (category === 'modules') {
          commitBrowserSnapshot({ moduleSettings: {} });
        } else if (category === 'all') {
          commitBrowserSnapshot({
            general: DEFAULT_GENERAL_PREFS,
            appearance: DEFAULT_APPEARANCE_PREFS,
            localeFormat: DEFAULT_LOCALE_FORMAT_PREFS,
            accessibility: DEFAULT_ACCESSIBILITY_PREFS,
            developer: DEFAULT_DEVELOPER_PREFS,
            shortcuts: DEFAULT_SHORTCUT_PREFS,
            notifications: DEFAULT_NOTIFICATION_PREFS,
            tasks: DEFAULT_TASK_PREFS,
            moduleSettings: {},
          });
        } else {
          // Sibling categories are persisted in their respective stores in browser mode
          applyDto({
            schemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
            general: cur.general,
            appearance: cur.appearance,
            localeFormat: cur.localeFormat,
            accessibility: cur.accessibility,
            developer: cur.developer,
            shortcuts: cur.shortcuts,
            notifications: cur.notifications,
            tasks: cur.tasks,
            moduleSettings: cur.moduleSettings,
            migration: cur.migration,
            revision: cur.revision + 1,
          });
        }
        return;
      }

      set({ saving: true, lastError: null });
      try {
        const dto = await invokeSettingsResetCategory(category);
        applyDto(dto);
      } catch (error) {
        set({ saving: false, lastError: normalizeAppError(error) });
      }
    },

    applyRemoteSettingsState: (dto, currentWindowLabel) => {
      if (dto.originWindow && currentWindowLabel && dto.originWindow === currentWindowLabel) {
        return;
      }
      if (dto.revision < get().revision) {
        return;
      }
      applyDto(dto);
    },

    clearError: () => set({ lastError: null }),
  };
});
