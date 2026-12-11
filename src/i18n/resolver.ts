import {
  FALLBACK_LOCALE,
  LANGUAGE_MODES,
  LEGACY_LOCALE_STORAGE_KEY,
  LOCALE_MIRROR_STORAGE_KEY,
  LOCALE_REGISTRY,
  RTL_LANGUAGE_PREFIXES,
  SUPPORTED_LOCALES,
  type LanguageMode,
  type SupportedLocale,
  type TextDirection,
} from './config';

const BCP47_SAFE_PATTERN = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function isLanguageMode(value: unknown): value is LanguageMode {
  return typeof value === 'string' && (LANGUAGE_MODES as readonly string[]).includes(value);
}

export function parseLanguageMode(value: unknown): LanguageMode {
  return isLanguageMode(value) ? value : 'system';
}

export function sanitizeLocaleTag(rawTag?: string | null): string | null {
  if (!rawTag || typeof rawTag !== 'string') {
    return null;
  }
  const normalized = rawTag.trim().replace(/_/g, '-');
  if (!normalized || normalized.length > 35 || !BCP47_SAFE_PATTERN.test(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Resolves any BCP-47 tag into an officially supported UI locale, or `null` if unsupported/invalid.
 */
export function resolveLocaleTag(rawTag?: string | null): SupportedLocale | null {
  const sanitized = sanitizeLocaleTag(rawTag);
  if (!sanitized) {
    return null;
  }

  const lower = sanitized.toLowerCase();
  if (lower === 'zh' || lower.startsWith('zh-')) {
    if (
      lower.includes('-tw') ||
      lower.includes('-hk') ||
      lower.includes('-mo') ||
      lower.includes('-hant')
    ) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }

  if (lower === 'en' || lower.startsWith('en-')) {
    return 'en-US';
  }

  return null;
}

export function detectRawSystemLocaleTag(candidates?: readonly string[]): string {
  const list =
    candidates ??
    (typeof navigator !== 'undefined'
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language]
      : []);

  for (const candidate of list) {
    const valid = sanitizeLocaleTag(candidate);
    if (valid) {
      return valid;
    }
  }

  return FALLBACK_LOCALE;
}

export function detectSystemLocale(candidates?: readonly string[]): SupportedLocale {
  const list =
    candidates ??
    (typeof navigator !== 'undefined'
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language]
      : []);

  for (const tag of list) {
    const matched = resolveLocaleTag(tag);
    if (matched) {
      return matched;
    }
  }

  return FALLBACK_LOCALE;
}

export function resolveEffectiveLocale(
  mode: LanguageMode,
  systemLocaleTag?: string | null,
): SupportedLocale {
  if (mode !== 'system') {
    return mode;
  }
  if (systemLocaleTag) {
    return resolveLocaleTag(systemLocaleTag) ?? FALLBACK_LOCALE;
  }
  return detectSystemLocale();
}

/**
 * Separates UI language from Intl formatting locale so future settings can override
 * date/number region formatting independently without breaking UI translations.
 */
export function resolveFormattingLocale(
  resolvedLocale: SupportedLocale,
  overrideLocale?: string | null,
): string {
  const sanitizedOverride = sanitizeLocaleTag(overrideLocale);
  if (sanitizedOverride) {
    return sanitizedOverride;
  }
  return LOCALE_REGISTRY[resolvedLocale].defaultFormattingLocale;
}

export function resolveTextDirection(localeTag: string): TextDirection {
  const lower = localeTag.trim().toLowerCase();
  const base = lower.split('-')[0] ?? '';
  return RTL_LANGUAGE_PREFIXES.includes(base) ? 'rtl' : 'ltr';
}

export function readMirroredLanguageMode(): LanguageMode {
  if (typeof window === 'undefined') {
    return 'system';
  }
  try {
    const current = window.localStorage.getItem(LOCALE_MIRROR_STORAGE_KEY);
    if (current !== null) {
      return parseLanguageMode(current);
    }
    const legacy = window.localStorage.getItem(LEGACY_LOCALE_STORAGE_KEY);
    if (legacy !== null) {
      return parseLanguageMode(legacy);
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'system';
}

export function writeMirroredLanguageMode(mode: LanguageMode): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(LOCALE_MIRROR_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors in restricted contexts.
  }
}

export function applyLocaleToDocument(locale: SupportedLocale, dir?: TextDirection): void {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  root.lang = locale;
  root.dir = dir ?? resolveTextDirection(locale);
}
