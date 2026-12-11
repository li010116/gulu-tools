import type { LocaleSnapshot, SupportedLocale } from '../types';

export const RESERVED_LOCALE_ADAPTER_TARGETS = [
  'monaco-editor',
  'echarts',
  'tanstack-table',
  'jiggicons',
  'xterm',
  'date-picker',
] as const;

export type ReservedLocaleAdapterTarget = (typeof RESERVED_LOCALE_ADAPTER_TARGETS)[number];

export type AdapterLocalizationStrategy = 'live-update' | 'scoped-reinit';

export interface ThirdPartyLocaleAdapter {
  readonly id: string;
  readonly strategy: AdapterLocalizationStrategy;
  readonly onLocaleChange: (snapshot: LocaleSnapshot) => void;
}

export interface ReservedLocaleAdapterSpec {
  readonly monacoLocale: {
    readonly code: 'zh-cn' | 'zh-tw' | 'en';
    readonly strategy: 'scoped-reinit';
  };
  readonly echartsLocale: {
    readonly code: 'ZH' | 'EN';
    readonly strategy: 'live-update';
  };
  readonly tanstackTableLocale: {
    readonly code: SupportedLocale;
    readonly strategy: 'live-update';
  };
  readonly jiggiconsLocale: {
    readonly code: SupportedLocale;
    readonly strategy: 'live-update';
  };
  readonly xtermLocale: {
    readonly code: SupportedLocale;
    readonly strategy: 'live-update';
  };
  readonly datePickerLocale: {
    readonly formattingLocale: string;
    readonly strategy: 'live-update';
  };
}

const registeredLocaleAdapters = new Map<string, ThirdPartyLocaleAdapter>();

export function registerLocaleAdapter(adapter: ThirdPartyLocaleAdapter): () => void {
  registeredLocaleAdapters.set(adapter.id, adapter);
  return () => {
    const existing = registeredLocaleAdapters.get(adapter.id);
    if (existing === adapter) {
      registeredLocaleAdapters.delete(adapter.id);
    }
  };
}

export function notifyLocaleAdapters(snapshot: LocaleSnapshot): void {
  for (const adapter of registeredLocaleAdapters.values()) {
    try {
      adapter.onLocaleChange(snapshot);
    } catch {
      // Isolate third-party adapter failures so language switching never crashes the UI.
    }
  }
}

export function getRegisteredLocaleAdapterIds(): readonly string[] {
  return Array.from(registeredLocaleAdapters.keys());
}

/**
 * Maps Desktop Tools locales to future specialized library localization codes
 * without prematurely installing those libraries.
 */
export function resolveReservedLocaleAdapters(
  resolvedLocale: SupportedLocale,
  formattingLocale: string,
): ReservedLocaleAdapterSpec {
  const monacoCode =
    resolvedLocale === 'zh-CN' ? 'zh-cn' : resolvedLocale === 'zh-TW' ? 'zh-tw' : 'en';
  const echartsCode = resolvedLocale === 'en-US' ? 'EN' : 'ZH';

  return {
    monacoLocale: {
      code: monacoCode,
      strategy: 'scoped-reinit',
    },
    echartsLocale: {
      code: echartsCode,
      strategy: 'live-update',
    },
    tanstackTableLocale: {
      code: resolvedLocale,
      strategy: 'live-update',
    },
    jiggiconsLocale: {
      code: resolvedLocale,
      strategy: 'live-update',
    },
    xtermLocale: {
      code: resolvedLocale,
      strategy: 'live-update',
    },
    datePickerLocale: {
      formattingLocale,
      strategy: 'live-update',
    },
  };
}
