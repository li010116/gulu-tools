import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyAppearanceToDocument,
  isValidHexAccent,
  normalizeAccentColor,
} from '@/design-system/themes';
import { initI18n } from '@/i18n';
import {
  CORE_SETTINGS_CATALOG,
  SETTINGS_CATEGORIES,
  applyImportBundleJson,
  buildClientExportBundleJson,
  getAllRegisteredSettings,
  getRegisteredModuleContributions,
  previewClientImportBundle,
  registerModuleSettings,
  searchRegisteredSettings,
} from '@/modules/settings';
import {
  DEFAULT_APPEARANCE_PREFS,
  DEFAULT_GENERAL_PREFS,
  stripSensitiveKeysClient,
  useSettingsStore,
} from '@/stores';

describe('Settings Registry & Extensibility Protocol', () => {
  it('registers all planned categories and core settings descriptors', () => {
    expect(SETTINGS_CATEGORIES.length).toBeGreaterThanOrEqual(14);
    expect(CORE_SETTINGS_CATALOG.some((s) => s.key === 'appearance.accentColor')).toBe(true);
    expect(CORE_SETTINGS_CATALOG.some((s) => s.key === 'general.defaultStartRoute')).toBe(true);
  });

  it('allows future business modules to contribute typed settings dynamically', () => {
    registerModuleSettings({
      moduleId: 'process',
      titleKey: 'navigation:routes.process',
      descriptionKey: 'navigation:descriptions.process',
      targetTask: 'TASK-015',
      implemented: true,
      settings: [
        {
          key: 'process.refreshIntervalMs',
          category: 'modules',
          moduleId: 'process',
          titleKey: 'navigation:routes.process',
          descriptionKey: 'navigation:descriptions.process',
          valueType: 'number',
          defaultValue: 2000,
          applyMode: 'instant',
          exportable: true,
          resettable: true,
          keywords: ['refresh', 'polling'],
        },
      ],
    });

    const contributions = getRegisteredModuleContributions();
    expect(contributions.some((c) => c.moduleId === 'process' && c.implemented)).toBe(true);
    expect(getAllRegisteredSettings().some((s) => s.key === 'process.refreshIntervalMs')).toBe(
      true,
    );
  });
});

describe('Settings Search & Localization Matching', () => {
  it('searches registered settings by key, keyword, and localized label', () => {
    initI18n();
    const accentMatches = searchRegisteredSettings('accent');
    expect(accentMatches.some((m) => m.item.key === 'appearance.accentColor')).toBe(true);

    const micaMatches = searchRegisteredSettings('mica');
    expect(micaMatches.some((m) => m.item.key === 'window.nativeBackdrop')).toBe(true);

    expect(searchRegisteredSettings('')).toEqual([]);
  });
});

describe('Settings Store, Sanitization, Export/Import & Appearance Tokens', () => {
  beforeEach(async () => {
    await useSettingsStore.getState().resetCategory('all');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates accent colors and applies appearance tokens safely without crashing', () => {
    expect(isValidHexAccent('#1f6feb')).toBe(true);
    expect(isValidHexAccent('red')).toBe(false);
    expect(normalizeAccentColor('#2563eb')).toBe('#2563EB');
    expect(normalizeAccentColor('invalid')).toBe('cobalt');

    const dataset: Record<string, string | undefined> = {};
    const props = new Map<string, string>();
    vi.stubGlobal('document', {
      documentElement: {
        dataset,
        style: {
          setProperty: (k: string, v: string) => props.set(k, v),
          removeProperty: (k: string) => props.delete(k),
        },
      },
    });

    applyAppearanceToDocument({
      accentColor: '#2563EB',
      uiFontPreset: 'segoe',
      uiFontScale: 110,
      monoFontPreset: 'jetbrains',
      editorFontSize: 15,
      enhancedFocusRing: true,
    });
    expect(dataset.accent).toBe('custom');
    expect(dataset.enhancedFocus).toBe('true');
    expect(props.get('--dt-brand-primary')).toBe('#2563EB');
    expect(props.get('--dt-user-font-scale')).toBe('1.1');
  });

  it('strips sensitive keys and preserves defaults on invalid values', async () => {
    const cleaned = stripSensitiveKeysClient({
      endpoint: 'http://localhost:8080',
      apiKey: 'secret-value',
      nested: { token: 'abc', retries: 3 },
    }) as Record<string, unknown>;
    expect(cleaned.apiKey).toBeUndefined();
    expect((cleaned.nested as Record<string, unknown>).token).toBeUndefined();
    expect((cleaned.nested as Record<string, unknown>).retries).toBe(3);

    const store = useSettingsStore.getState();
    await store.updateGeneral({ defaultStartRoute: 'https://malicious.local' });
    expect(useSettingsStore.getState().general.defaultStartRoute).toBe(
      DEFAULT_GENERAL_PREFS.defaultStartRoute,
    );

    await store.updateAppearance({ uiFontScale: 120, editorFontSize: 99, accentColor: 'emerald' });
    expect(useSettingsStore.getState().appearance.uiFontScale).toBe(120);
    expect(useSettingsStore.getState().appearance.editorFontSize).toBe(20);
    expect(useSettingsStore.getState().appearance.accentColor).toBe('emerald');

    await store.resetCategory('appearance');
    expect(useSettingsStore.getState().appearance).toEqual(DEFAULT_APPEARANCE_PREFS);
  });

  it('exports sanitized bundle, validates/rejects malformed JSON, and applies import cleanly', async () => {
    await useSettingsStore.getState().updateAppearance({ accentColor: 'teal', uiFontScale: 110 });
    await useSettingsStore
      .getState()
      .updateModuleConfig('api', { timeoutMs: 4500, authToken: 'must-strip' });

    const { json, excludedFields } = buildClientExportBundleJson();
    expect(excludedFields).toContain('general.lastVisitedRoute');
    expect(json).not.toContain('must-strip');

    const preview = previewClientImportBundle(json);
    expect(preview.valid).toBe(true);
    expect(preview.categories).toContain('appearance');

    expect(() => previewClientImportBundle('{"format":"unknown"}')).toThrow();
    expect(() => previewClientImportBundle('{bad json')).toThrow();

    await useSettingsStore.getState().resetCategory('appearance');
    expect(useSettingsStore.getState().appearance.accentColor).toBe('cobalt');

    await applyImportBundleJson(json, 'merge', ['appearance']);
    expect(useSettingsStore.getState().appearance.accentColor).toBe('teal');
    expect(useSettingsStore.getState().appearance.uiFontScale).toBe(110);
  });

  it('rejects stale remote revision updates', () => {
    const curRev = useSettingsStore.getState().revision;
    const prevAccent = useSettingsStore.getState().appearance.accentColor;
    useSettingsStore.getState().applyRemoteSettingsState({
      schemaVersion: 2,
      general: DEFAULT_GENERAL_PREFS,
      appearance: { ...DEFAULT_APPEARANCE_PREFS, accentColor: 'rose' },
      localeFormat: useSettingsStore.getState().localeFormat,
      accessibility: useSettingsStore.getState().accessibility,
      developer: useSettingsStore.getState().developer,
      shortcuts: useSettingsStore.getState().shortcuts,
      notifications: useSettingsStore.getState().notifications,
      tasks: useSettingsStore.getState().tasks,
      moduleSettings: {},
      migration: useSettingsStore.getState().migration,
      revision: Math.max(0, curRev - 1),
    });
    expect(useSettingsStore.getState().appearance.accentColor).toBe(prevAccent);
  });
});
