import type { i18n as I18nInstance } from 'i18next';
import { APP_ERROR_CODES, AppError } from '@/shared/errors';
import {
  FALLBACK_LOCALE,
  I18N_NAMESPACES,
  type I18nNamespace,
  type SupportedLocale,
} from './config';

// Fallback core bundles imported eagerly so the app can never white-screen on dynamic import failure.
import enUSCommon from './locales/en-US/common.json';
import enUSErrors from './locales/en-US/errors.json';
import enUSNavigation from './locales/en-US/navigation.json';
import zhCNCommon from './locales/zh-CN/common.json';
import zhCNErrors from './locales/zh-CN/errors.json';
import zhCNNavigation from './locales/zh-CN/navigation.json';

type JsonBundle = Record<string, unknown>;
type BundleLoader = () => Promise<{ default: JsonBundle }>;

const DYNAMIC_LOADERS: Record<SupportedLocale, Record<I18nNamespace, BundleLoader>> = {
  'zh-CN': {
    common: async () => ({ default: zhCNCommon }),
    navigation: async () => ({ default: zhCNNavigation }),
    settings: () => import('./locales/zh-CN/settings.json'),
    settingsCenter: () => import('./locales/zh-CN/settingsCenter.json'),
    errors: async () => ({ default: zhCNErrors }),
    theme: () => import('./locales/zh-CN/theme.json'),
    designSystem: () => import('./locales/zh-CN/designSystem.json'),
    desktopIntegration: () => import('./locales/zh-CN/desktopIntegration.json'),
    componentLab: () => import('./locales/zh-CN/componentLab.json'),
    process: () => import('./locales/zh-CN/process.json'),
    monitor: () => import('./locales/zh-CN/monitor.json'),
    frp: () => import('./locales/zh-CN/frp.json'),
    clipboard: () => import('./locales/zh-CN/clipboard.json'),
    api: () => import('./locales/zh-CN/api.json'),
    launcher: () => import('./locales/zh-CN/launcher.json'),
  },
  'zh-TW': {
    common: () => import('./locales/zh-TW/common.json'),
    navigation: () => import('./locales/zh-TW/navigation.json'),
    settings: () => import('./locales/zh-TW/settings.json'),
    settingsCenter: () => import('./locales/zh-TW/settingsCenter.json'),
    errors: () => import('./locales/zh-TW/errors.json'),
    theme: () => import('./locales/zh-TW/theme.json'),
    designSystem: () => import('./locales/zh-TW/designSystem.json'),
    desktopIntegration: () => import('./locales/zh-TW/desktopIntegration.json'),
    componentLab: () => import('./locales/zh-TW/componentLab.json'),
    process: () => import('./locales/zh-TW/process.json'),
    monitor: () => import('./locales/zh-TW/monitor.json'),
    frp: () => import('./locales/zh-TW/frp.json'),
    clipboard: () => import('./locales/zh-TW/clipboard.json'),
    api: () => import('./locales/zh-TW/api.json'),
    launcher: () => import('./locales/zh-TW/launcher.json'),
  },
  'en-US': {
    common: async () => ({ default: enUSCommon }),
    navigation: async () => ({ default: enUSNavigation }),
    settings: () => import('./locales/en-US/settings.json'),
    settingsCenter: () => import('./locales/en-US/settingsCenter.json'),
    errors: async () => ({ default: enUSErrors }),
    theme: () => import('./locales/en-US/theme.json'),
    designSystem: () => import('./locales/en-US/designSystem.json'),
    desktopIntegration: () => import('./locales/en-US/desktopIntegration.json'),
    componentLab: () => import('./locales/en-US/componentLab.json'),
    process: () => import('./locales/en-US/process.json'),
    monitor: () => import('./locales/en-US/monitor.json'),
    frp: () => import('./locales/en-US/frp.json'),
    clipboard: () => import('./locales/en-US/clipboard.json'),
    api: () => import('./locales/en-US/api.json'),
    launcher: () => import('./locales/en-US/launcher.json'),
  },
};

export const INITIAL_CORE_RESOURCES = {
  'en-US': {
    common: enUSCommon,
    navigation: enUSNavigation,
    errors: enUSErrors,
  },
  'zh-CN': {
    common: zhCNCommon,
    navigation: zhCNNavigation,
    errors: zhCNErrors,
  },
} as const;

const inFlightLoads = new Map<string, Promise<void>>();
const loadedBundleKeys = new Set<string>([
  'en-US:common',
  'en-US:navigation',
  'en-US:errors',
  'zh-CN:common',
  'zh-CN:navigation',
  'zh-CN:errors',
]);

function bundleKey(locale: SupportedLocale, ns: I18nNamespace): string {
  return `${locale}:${ns}`;
}

export function isNamespaceLoaded(locale: SupportedLocale, ns: I18nNamespace): boolean {
  return loadedBundleKeys.has(bundleKey(locale, ns));
}

export function getLoadedNamespacesForLocale(locale: SupportedLocale): readonly I18nNamespace[] {
  return I18N_NAMESPACES.filter((ns) => isNamespaceLoaded(locale, ns));
}

/**
 * Loads a single locale/namespace resource bundle on demand with deduplication and safe error wrapping.
 */
export async function loadNamespaceBundle(
  instance: I18nInstance,
  locale: SupportedLocale,
  ns: I18nNamespace,
): Promise<void> {
  const key = bundleKey(locale, ns);
  if (loadedBundleKeys.has(key) && instance.hasResourceBundle(locale, ns)) {
    return;
  }

  const existing = inFlightLoads.get(key);
  if (existing) {
    return existing;
  }

  const loader = DYNAMIC_LOADERS[locale][ns];
  const loadPromise = (async () => {
    try {
      const mod = await loader();
      instance.addResourceBundle(locale, ns, mod.default, true, true);
      loadedBundleKeys.add(key);
      instance.emit('loaded', { [locale]: { [ns]: true } });
    } catch (error) {
      throw new AppError({
        code: APP_ERROR_CODES.STORAGE_ERROR,
        messageKey: 'errors:i18n.loadFailed',
        params: { locale, namespace: ns },
        retryable: true,
        cause: error,
      });
    } finally {
      inFlightLoads.delete(key);
    }
  })();

  inFlightLoads.set(key, loadPromise);
  return loadPromise;
}

/**
 * Ensures requested namespaces are loaded for both the active locale and fallback locale (`en-US`).
 */
export async function ensureLocaleNamespaces(
  instance: I18nInstance,
  locale: SupportedLocale,
  namespaces: readonly I18nNamespace[] = I18N_NAMESPACES,
): Promise<void> {
  const localesToLoad: SupportedLocale[] =
    locale === FALLBACK_LOCALE ? [FALLBACK_LOCALE] : [FALLBACK_LOCALE, locale];

  const tasks: Array<Promise<void>> = [];
  for (const targetLocale of localesToLoad) {
    for (const ns of namespaces) {
      tasks.push(loadNamespaceBundle(instance, targetLocale, ns));
    }
  }

  await Promise.all(tasks);
}
