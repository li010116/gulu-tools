export const SUPPORTED_LOCALES = ['zh-CN', 'zh-TW', 'en-US'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const LANGUAGE_MODES = ['system', ...SUPPORTED_LOCALES] as const;
export type LanguageMode = (typeof LANGUAGE_MODES)[number];

export type TextDirection = 'ltr' | 'rtl';

export const FALLBACK_LOCALE: SupportedLocale = 'en-US';
export const DEFAULT_NAMESPACE = 'common' as const;

export const I18N_NAMESPACES = [
  'common',
  'navigation',
  'settings',
  'settingsCenter',
  'errors',
  'theme',
  'designSystem',
  'desktopIntegration',
  'componentLab',
  'process',
  'monitor',
  'frp',
  'clipboard',
  'api',
  'launcher',
] as const;
export type I18nNamespace = (typeof I18N_NAMESPACES)[number];

export const CORE_NAMESPACES: readonly I18nNamespace[] = ['common', 'navigation', 'errors'];

/** Read-only pre-paint mirror key; Rust `storage/settings` is authoritative on desktop. */
export const LOCALE_MIRROR_STORAGE_KEY = 'desktop-tools.locale.mode';
export const LEGACY_LOCALE_STORAGE_KEY = 'desktop-tools.locale';

export interface LocaleMetadata {
  readonly code: SupportedLocale;
  readonly nativeName: string;
  readonly englishName: string;
  readonly dir: TextDirection;
  readonly defaultFormattingLocale: string;
}

export const LOCALE_REGISTRY: Record<SupportedLocale, LocaleMetadata> = {
  'zh-CN': {
    code: 'zh-CN',
    nativeName: '简体中文',
    englishName: 'Simplified Chinese',
    dir: 'ltr',
    defaultFormattingLocale: 'zh-CN',
  },
  'zh-TW': {
    code: 'zh-TW',
    nativeName: '繁體中文',
    englishName: 'Traditional Chinese',
    dir: 'ltr',
    defaultFormattingLocale: 'zh-TW',
  },
  'en-US': {
    code: 'en-US',
    nativeName: 'English',
    englishName: 'English (US)',
    dir: 'ltr',
    defaultFormattingLocale: 'en-US',
  },
} as const;

/**
 * Reserved language slots for future expansion (no incomplete bundles generated yet).
 */
export const PLANNED_LOCALE_EXTENSIONS = [
  { code: 'ja-JP', nativeName: '日本語', dir: 'ltr' },
  { code: 'ko-KR', nativeName: '한국어', dir: 'ltr' },
  { code: 'de-DE', nativeName: 'Deutsch', dir: 'ltr' },
  { code: 'fr-FR', nativeName: 'Français', dir: 'ltr' },
  { code: 'es-ES', nativeName: 'Español', dir: 'ltr' },
  { code: 'ru-RU', nativeName: 'Русский', dir: 'ltr' },
] as const;

export const RTL_LANGUAGE_PREFIXES: readonly string[] = ['ar', 'he', 'fa', 'ur'];
