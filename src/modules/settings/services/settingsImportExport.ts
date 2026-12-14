import {
  invokeSettingsApplyImportBundle,
  invokeSettingsBuildExportBundle,
  invokeSettingsExportWithDialog,
  invokeSettingsPickImportFileWithDialog,
  invokeSettingsPreviewImportBundle,
  isTauriRuntime,
  type ExportDialogResultDto,
  type ImportApplyMode,
  type ImportPreviewResultDto,
} from '@/shared/ipc';
import {
  CURRENT_SETTINGS_SCHEMA_VERSION,
  DEFAULT_ACCESSIBILITY_PREFS,
  DEFAULT_APPEARANCE_PREFS,
  DEFAULT_DEVELOPER_PREFS,
  DEFAULT_GENERAL_PREFS,
  DEFAULT_LOCALE_FORMAT_PREFS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_SHORTCUT_PREFS,
  DEFAULT_TASK_PREFS,
  stripSensitiveKeysClient,
  useDensityStore,
  useEffectsStore,
  useLayoutStore,
  useLocaleStore,
  useSettingsStore,
  useThemeStore,
} from '@/stores';

export const CLIENT_BUNDLE_FORMAT = 'desktop-tools.settings-bundle';

export interface ClientExportBundle {
  readonly format: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly exportedAtMs: number;
  readonly excludedFields: readonly string[];
  readonly settings: {
    readonly schemaVersion: number;
    readonly themeMode: string;
    readonly languageMode: string;
    readonly densityMode: string;
    readonly effects: unknown;
    readonly layout: unknown;
    readonly general: unknown;
    readonly appearance: unknown;
    readonly localeFormat: unknown;
    readonly accessibility: unknown;
    readonly developer: unknown;
    readonly shortcuts?: unknown;
    readonly notifications?: unknown;
    readonly tasks?: unknown;
    readonly moduleSettings: Record<string, unknown>;
  };
}

export function buildClientExportBundleJson(): {
  readonly json: string;
  readonly excludedFields: readonly string[];
} {
  const settings = useSettingsStore.getState();
  const theme = useThemeStore.getState();
  const locale = useLocaleStore.getState();
  const density = useDensityStore.getState();
  const effects = useEffectsStore.getState();
  const layout = useLayoutStore.getState();

  const excludedFields: string[] = [
    'general.lastVisitedRoute',
    'windowPlacement.mainBounds',
    'windowPlacement.utilityBounds',
  ];

  const cleanModuleSettings = stripSensitiveKeysClient(settings.moduleSettings) as Record<
    string,
    unknown
  >;

  const bundle: ClientExportBundle = {
    format: CLIENT_BUNDLE_FORMAT,
    schemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
    appVersion: '0.1.0',
    exportedAtMs: Date.now(),
    excludedFields,
    settings: {
      schemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
      themeMode: theme.mode,
      languageMode: locale.mode,
      densityMode: density.mode,
      effects: {
        motionMode: effects.motionMode,
        pageTransitions: effects.pageTransitions,
        dataAnimations: effects.dataAnimations,
        animatedIcons: effects.animatedIcons,
        pauseNonEssentialAnimations: effects.pauseNonEssentialAnimations,
        glassIcons: effects.glassIcons,
        lowPerformanceMode: effects.lowPerformanceMode,
        glassMaterials: effects.glassMaterials,
        shaderEffects: effects.shaderEffects,
        materialQuality: effects.materialQuality,
        dynamicMaterialLighting: effects.dynamicMaterialLighting,
      },
      layout: {
        version: 1,
        sidebarExpanded: layout.sidebarExpanded,
        sidebarWidth: layout.sidebarWidth,
        inspectorOpen: layout.inspectorOpen,
        inspectorWidth: layout.inspectorWidth,
        bottomPanelOpen: layout.bottomPanelOpen,
        bottomPanelHeight: layout.bottomPanelHeight,
        bottomPanelTab: layout.bottomPanelTab,
        moduleLayouts: layout.moduleLayouts,
      },
      general: {
        ...settings.general,
        lastVisitedRoute: undefined,
      },
      appearance: settings.appearance,
      localeFormat: settings.localeFormat,
      accessibility: settings.accessibility,
      developer: settings.developer,
      shortcuts: settings.shortcuts,
      notifications: settings.notifications,
      tasks: settings.tasks,
      moduleSettings: cleanModuleSettings,
    },
  };

  return {
    json: JSON.stringify(bundle, null, 2),
    excludedFields,
  };
}

export function previewClientImportBundle(rawJson: string): ImportPreviewResultDto {
  if (rawJson.length > 2 * 1024 * 1024) {
    throw new Error('Bundle exceeds 2 MiB limit.');
  }
  const parsed = JSON.parse(rawJson) as Partial<ClientExportBundle>;
  if (!parsed || typeof parsed !== 'object' || parsed.format !== CLIENT_BUNDLE_FORMAT) {
    throw new Error('Unsupported settings bundle format.');
  }
  if (!parsed.settings || typeof parsed.settings !== 'object') {
    throw new Error('Missing settings payload.');
  }

  const formatVersion = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;
  const categories = Object.keys(parsed.settings);
  const warnings: string[] = [];
  if (formatVersion > CURRENT_SETTINGS_SCHEMA_VERSION) {
    warnings.push('errors:settings.futureSchemaDowngraded');
  }

  return {
    valid: true,
    formatVersion,
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : 'unknown',
    migratedFromVersion:
      formatVersion < CURRENT_SETTINGS_SCHEMA_VERSION ? formatVersion : undefined,
    categories,
    excludedFields: Array.isArray(parsed.excludedFields) ? parsed.excludedFields : [],
    warnings,
  };
}

export async function exportSettingsToFile(
  dialogTitle: string,
  defaultFileName: string,
): Promise<ExportDialogResultDto> {
  if (isTauriRuntime()) {
    return invokeSettingsExportWithDialog(dialogTitle, defaultFileName);
  }

  const { json, excludedFields } = buildClientExportBundleJson();
  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = defaultFileName;
    link.click();
    URL.revokeObjectURL(url);
  }
  return { saved: true, fileName: defaultFileName, excludedFields };
}

export async function generateExportPreviewJson(): Promise<{
  readonly json: string;
  readonly excludedFields: readonly string[];
}> {
  if (isTauriRuntime()) {
    const [json, excludedFields] = await invokeSettingsBuildExportBundle();
    return { json, excludedFields };
  }
  return buildClientExportBundleJson();
}

export async function previewImportBundleJson(rawJson: string): Promise<ImportPreviewResultDto> {
  if (isTauriRuntime()) {
    return invokeSettingsPreviewImportBundle(rawJson);
  }
  return previewClientImportBundle(rawJson);
}

export async function pickImportSettingsFile(dialogTitle: string) {
  if (isTauriRuntime()) {
    return invokeSettingsPickImportFileWithDialog(dialogTitle);
  }
  return null;
}

export async function applyImportBundleJson(
  rawJson: string,
  mode: ImportApplyMode,
  categories?: readonly string[],
): Promise<void> {
  if (isTauriRuntime()) {
    const nextDto = await invokeSettingsApplyImportBundle(rawJson, mode, categories);
    useSettingsStore.getState().applyRemoteSettingsState(nextDto);
    await Promise.all([
      useThemeStore.getState().initializeTheme(),
      useLocaleStore.getState().initializeLocale(),
      useDensityStore.getState().initializeDensity(),
      useEffectsStore.getState().initializeEffects(),
      useLayoutStore.getState().initializeLayout(),
    ]);
    return;
  }

  previewClientImportBundle(rawJson);
  const parsed = JSON.parse(rawJson) as ClientExportBundle;
  const s = parsed.settings;

  const settingsStore = useSettingsStore.getState();
  const wants = (key: string) =>
    mode === 'replace' || !categories || categories.length === 0 || categories.includes(key);

  if (wants('general') && s.general && typeof s.general === 'object') {
    await settingsStore.updateGeneral({
      ...DEFAULT_GENERAL_PREFS,
      ...(s.general as Record<string, unknown>),
      lastVisitedRoute: null,
    });
  }
  if (wants('appearance')) {
    if (s.appearance && typeof s.appearance === 'object') {
      await settingsStore.updateAppearance({
        ...DEFAULT_APPEARANCE_PREFS,
        ...(s.appearance as Record<string, unknown>),
      });
    }
    if (s.themeMode === 'light' || s.themeMode === 'dark' || s.themeMode === 'system') {
      await useThemeStore.getState().setThemeMode(s.themeMode, { skipAnimation: true });
    }
    if (
      s.densityMode === 'compact' ||
      s.densityMode === 'standard' ||
      s.densityMode === 'comfortable'
    ) {
      await useDensityStore.getState().setDensityMode(s.densityMode);
    }
  }
  if (wants('locale') || wants('localeFormat')) {
    if (s.localeFormat && typeof s.localeFormat === 'object') {
      await settingsStore.updateLocaleFormat({
        ...DEFAULT_LOCALE_FORMAT_PREFS,
        ...(s.localeFormat as Record<string, unknown>),
      });
    }
    if (
      s.languageMode === 'system' ||
      s.languageMode === 'zh-CN' ||
      s.languageMode === 'zh-TW' ||
      s.languageMode === 'en-US'
    ) {
      await useLocaleStore.getState().setLanguageMode(s.languageMode);
    }
  }
  if (wants('effects') && s.effects && typeof s.effects === 'object') {
    await useEffectsStore.getState().updateEffects(s.effects as Record<string, unknown>);
  }
  if (wants('accessibility') && s.accessibility && typeof s.accessibility === 'object') {
    await settingsStore.updateAccessibility({
      ...DEFAULT_ACCESSIBILITY_PREFS,
      ...(s.accessibility as Record<string, unknown>),
    });
  }
  if (wants('developer') && s.developer && typeof s.developer === 'object') {
    await settingsStore.updateDeveloper({
      ...DEFAULT_DEVELOPER_PREFS,
      ...(s.developer as Record<string, unknown>),
    });
  }
  if (wants('shortcuts') && s.shortcuts && typeof s.shortcuts === 'object') {
    const bindings = (s.shortcuts as { bindings?: unknown }).bindings;
    await settingsStore.updateShortcuts({
      bindings:
        bindings && typeof bindings === 'object'
          ? (bindings as typeof DEFAULT_SHORTCUT_PREFS.bindings)
          : DEFAULT_SHORTCUT_PREFS.bindings,
    });
  }
  if (wants('notifications') && s.notifications && typeof s.notifications === 'object') {
    await settingsStore.updateNotifications({
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(s.notifications as Record<string, unknown>),
    });
  }
  if (wants('tasks') && s.tasks && typeof s.tasks === 'object') {
    await settingsStore.updateTasks({
      ...DEFAULT_TASK_PREFS,
      ...(s.tasks as Record<string, unknown>),
    });
  }
}
