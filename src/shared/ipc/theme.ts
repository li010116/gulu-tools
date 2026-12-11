import type { ResolvedTheme, ThemeMode } from '@/design-system/themes';
import { invokeIpc } from './client';
import type {
  IpcInvokeOptions,
  SetThemeModeRequest,
  SyncSystemThemeRequest,
  ThemeStateDto,
} from './types';

export function invokeThemeGetState(options?: IpcInvokeOptions): Promise<ThemeStateDto> {
  return invokeIpc<ThemeStateDto>('theme_get_state', undefined, options);
}

export function invokeThemeSetMode(
  mode: ThemeMode,
  options?: IpcInvokeOptions,
): Promise<ThemeStateDto> {
  return invokeIpc<ThemeStateDto, SetThemeModeRequest>('theme_set_mode', { mode }, options);
}

export function invokeThemeSyncSystemTheme(
  systemTheme: ResolvedTheme,
  options?: IpcInvokeOptions,
): Promise<ThemeStateDto> {
  return invokeIpc<ThemeStateDto, SyncSystemThemeRequest>(
    'theme_sync_system_theme',
    { systemTheme },
    options,
  );
}

export function invokeThemeOpenPreviewWindow(options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void>('theme_open_preview_window', undefined, options);
}
