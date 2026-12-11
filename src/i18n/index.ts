import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  CORE_NAMESPACES,
  DEFAULT_NAMESPACE,
  FALLBACK_LOCALE,
  I18N_NAMESPACES,
  LANGUAGE_MODES,
  LOCALE_MIRROR_STORAGE_KEY,
  LOCALE_REGISTRY,
  PLANNED_LOCALE_EXTENSIONS,
  SUPPORTED_LOCALES,
  type I18nNamespace,
  type LanguageMode,
  type SupportedLocale,
} from './config';
import {
  INITIAL_CORE_RESOURCES,
  ensureLocaleNamespaces,
  getLoadedNamespacesForLocale,
  isNamespaceLoaded,
  loadNamespaceBundle,
} from './loader';
import {
  applyLocaleToDocument,
  detectRawSystemLocaleTag,
  detectSystemLocale,
  isLanguageMode,
  isSupportedLocale,
  parseLanguageMode,
  readMirroredLanguageMode,
  resolveEffectiveLocale,
  resolveFormattingLocale,
  resolveLocaleTag,
  resolveTextDirection,
  sanitizeLocaleTag,
  writeMirroredLanguageMode,
} from './resolver';
import type {
  LocaleMetadata,
  LocalePreference,
  LocaleSnapshot,
  LocaleSyncSource,
  TextDirection,
} from './types';

let activeLocaleSequence = 0;

export function initI18n(): typeof i18n {
  const initialMode = readMirroredLanguageMode();
  const initialSystemTag = detectRawSystemLocaleTag();
  const initialLocale = resolveEffectiveLocale(initialMode, initialSystemTag);

  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      resources: {
        'en-US': { ...INITIAL_CORE_RESOURCES['en-US'] },
        'zh-CN': { ...INITIAL_CORE_RESOURCES['zh-CN'] },
      },
      lng: initialLocale,
      fallbackLng: FALLBACK_LOCALE,
      defaultNS: DEFAULT_NAMESPACE,
      ns: [...CORE_NAMESPACES],
      interpolation: {
        escapeValue: false,
      },
      returnNull: false,
      react: {
        useSuspense: false,
        bindI18n: 'languageChanged loaded',
        bindI18nStore: 'added removed',
      },
    });
  }

  applyLocaleToDocument(initialLocale, resolveTextDirection(initialLocale));
  return i18n;
}

/**
 * Loads required namespaces on demand and switches the active i18next language safely.
 * Guards against out-of-order async completion during rapid consecutive switches.
 */
export async function applyI18nLanguage(
  targetLocale: SupportedLocale,
  namespaces: readonly I18nNamespace[] = I18N_NAMESPACES,
): Promise<boolean> {
  const seq = ++activeLocaleSequence;
  await ensureLocaleNamespaces(i18n, targetLocale, namespaces);

  if (seq !== activeLocaleSequence) {
    return false;
  }

  if (i18n.language !== targetLocale) {
    await i18n.changeLanguage(targetLocale);
  }
  applyLocaleToDocument(targetLocale, resolveTextDirection(targetLocale));
  return true;
}

/**
 * Ensures specific namespaces are loaded for the current active locale (on-demand module loading).
 */
export async function loadI18nNamespaces(namespaces: readonly I18nNamespace[]): Promise<void> {
  const activeLocale = resolveLocaleTag(i18n.language) ?? FALLBACK_LOCALE;
  await ensureLocaleNamespaces(i18n, activeLocale, namespaces);
}

/**
 * Safe helper for translating dynamic runtime keys (e.g. structured Rust IPC error messageKeys)
 * while preserving strict compile-time typing for static UI translation calls.
 */
export function translateDynamicKey(key: string, options?: Record<string, unknown>): string {
  const translate = i18n.t as unknown as (
    translationKey: string,
    translationOptions?: Record<string, unknown>,
  ) => string;
  return translate(key, options);
}

initI18n();

export {
  i18n,
  CORE_NAMESPACES,
  DEFAULT_NAMESPACE,
  FALLBACK_LOCALE,
  I18N_NAMESPACES,
  LANGUAGE_MODES,
  LOCALE_MIRROR_STORAGE_KEY,
  LOCALE_REGISTRY,
  PLANNED_LOCALE_EXTENSIONS,
  SUPPORTED_LOCALES,
  applyLocaleToDocument,
  detectRawSystemLocaleTag,
  detectSystemLocale,
  ensureLocaleNamespaces,
  getLoadedNamespacesForLocale,
  isLanguageMode,
  isNamespaceLoaded,
  isSupportedLocale,
  loadNamespaceBundle,
  parseLanguageMode,
  readMirroredLanguageMode,
  resolveEffectiveLocale,
  resolveFormattingLocale,
  resolveLocaleTag,
  resolveTextDirection,
  sanitizeLocaleTag,
  writeMirroredLanguageMode,
};
export type {
  I18nNamespace,
  LanguageMode,
  LocaleMetadata,
  LocalePreference,
  LocaleSnapshot,
  LocaleSyncSource,
  SupportedLocale,
  TextDirection,
};
