import type enUSLauncher from './locales/en-US/launcher.json';
import type enUSCommon from './locales/en-US/common.json';
import type enUSDesignSystem from './locales/en-US/designSystem.json';
import type enUSErrors from './locales/en-US/errors.json';
import type enUSNavigation from './locales/en-US/navigation.json';
import type enUSSettings from './locales/en-US/settings.json';
import type enUSSettingsCenter from './locales/en-US/settingsCenter.json';
import type enUSTheme from './locales/en-US/theme.json';
import type enUSDesktopIntegration from './locales/en-US/desktopIntegration.json';
import type enUSComponentLab from './locales/en-US/componentLab.json';
import type enUSMonitor from './locales/en-US/monitor.json';
import type enUSProcess from './locales/en-US/process.json';
import type enUSFrp from './locales/en-US/frp.json';
import type enUSClipboard from './locales/en-US/clipboard.json';
import type enUSApi from './locales/en-US/api.json';
import type {
  DEFAULT_NAMESPACE,
  I18nNamespace,
  LanguageMode,
  LocaleMetadata,
  SupportedLocale,
  TextDirection,
} from './config';

export type { I18nNamespace, LanguageMode, LocaleMetadata, SupportedLocale, TextDirection };

/** Backwards-compatible alias for LanguageMode. */
export type LocalePreference = LanguageMode;

export type LocaleSyncSource = 'init' | 'local' | 'system' | 'cross-window';

export interface LocaleSnapshot {
  readonly mode: LanguageMode;
  readonly systemLocale: string;
  readonly resolvedLocale: SupportedLocale;
  readonly formattingLocale: string;
  readonly dir: TextDirection;
  readonly revision: number;
}

export interface I18nResourcesSchema {
  api: typeof enUSApi;
  launcher: typeof enUSLauncher;
  readonly common: typeof enUSCommon;
  readonly navigation: typeof enUSNavigation;
  readonly settings: typeof enUSSettings;
  readonly settingsCenter: typeof enUSSettingsCenter;
  readonly errors: typeof enUSErrors;
  readonly theme: typeof enUSTheme;
  readonly designSystem: typeof enUSDesignSystem;
  readonly desktopIntegration: typeof enUSDesktopIntegration;
  readonly componentLab: typeof enUSComponentLab;
  readonly process: typeof enUSProcess;
  readonly monitor: typeof enUSMonitor;
  readonly frp: typeof enUSFrp;
  readonly clipboard: typeof enUSClipboard;
}

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: typeof DEFAULT_NAMESPACE;
    resources: I18nResourcesSchema;
  }
}
