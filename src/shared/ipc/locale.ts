import type { LanguageMode } from '@/i18n/config';
import { invokeIpc } from './client';
import type {
  IpcInvokeOptions,
  LocaleStateDto,
  NativeChromeLabelsDto,
  SetLocaleModeRequest,
  SyncSystemLocaleRequest,
} from './types';

export function invokeLocaleGetState(options?: IpcInvokeOptions): Promise<LocaleStateDto> {
  return invokeIpc<LocaleStateDto>('locale_get_state', undefined, options);
}

export function invokeLocaleSetMode(
  mode: LanguageMode,
  options?: IpcInvokeOptions,
): Promise<LocaleStateDto> {
  return invokeIpc<LocaleStateDto, SetLocaleModeRequest>('locale_set_mode', { mode }, options);
}

export function invokeLocaleSyncSystemLocale(
  fallbackLocale?: string,
  options?: IpcInvokeOptions,
): Promise<LocaleStateDto> {
  return invokeIpc<LocaleStateDto, SyncSystemLocaleRequest>(
    'locale_sync_system_locale',
    { fallbackLocale },
    options,
  );
}

export function invokeLocaleGetNativeLabels(
  options?: IpcInvokeOptions,
): Promise<NativeChromeLabelsDto> {
  return invokeIpc<NativeChromeLabelsDto>('locale_get_native_labels', undefined, options);
}

export function invokeLocaleOpenPreviewWindow(options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void>('locale_open_preview_window', undefined, options);
}
