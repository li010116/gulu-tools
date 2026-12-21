import { getCurrentWindow } from '@tauri-apps/api/window';
import { invokeIpc, isTauriRuntime } from './client';
import type {
  IpcInvokeOptions,
  LayoutStateDto,
  MonitorInfoDto,
  NativeMaterialSupportDto,
  NativeWindowBackdrop,
  OpenWindowRequest,
  SetWindowBoundsRequest,
  UpdateLayoutRequest,
  WindowStateDto,
} from './types';

export function invokeWindowOpen(
  request: OpenWindowRequest,
  options?: IpcInvokeOptions,
): Promise<WindowStateDto> {
  return invokeIpc<WindowStateDto, { readonly request: OpenWindowRequest }>(
    'window_open',
    { request },
    options,
  );
}

export function invokeWindowClose(label?: string, options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { readonly label?: string }>('window_close', { label }, options);
}

export function invokeWindowFocus(label?: string, options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { readonly label?: string }>('window_focus', { label }, options);
}

export function invokeWindowShow(label?: string, options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { readonly label?: string }>('window_show', { label }, options);
}

export function invokeWindowHide(label?: string, options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { readonly label?: string }>('window_hide', { label }, options);
}

export function invokeWindowMinimize(label?: string, options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { readonly label?: string }>('window_minimize', { label }, options);
}

export function invokeWindowToggleMaximize(
  label?: string,
  options?: IpcInvokeOptions,
): Promise<WindowStateDto> {
  return invokeIpc<WindowStateDto, { readonly label?: string }>(
    'window_toggle_maximize',
    { label },
    options,
  );
}

export function invokeWindowSetAlwaysOnTop(
  alwaysOnTop: boolean,
  label?: string,
  options?: IpcInvokeOptions,
): Promise<WindowStateDto> {
  return invokeIpc<WindowStateDto, { readonly label?: string; readonly alwaysOnTop: boolean }>(
    'window_set_always_on_top',
    { label, alwaysOnTop },
    options,
  );
}

export function invokeWindowSetBounds(
  request: SetWindowBoundsRequest,
  options?: IpcInvokeOptions,
): Promise<WindowStateDto> {
  return invokeIpc<WindowStateDto, { readonly request: SetWindowBoundsRequest }>(
    'window_set_bounds',
    { request },
    options,
  );
}

export function invokeWindowGetState(
  label?: string,
  options?: IpcInvokeOptions,
): Promise<WindowStateDto> {
  return invokeIpc<WindowStateDto, { readonly label?: string }>(
    'window_get_state',
    { label },
    options,
  );
}

export function invokeWindowList(options?: IpcInvokeOptions): Promise<WindowStateDto[]> {
  return invokeIpc<WindowStateDto[]>('window_list', undefined, options);
}

export function invokeWindowListMonitors(options?: IpcInvokeOptions): Promise<MonitorInfoDto[]> {
  return invokeIpc<MonitorInfoDto[]>('window_list_monitors', undefined, options);
}

export function invokeWindowGetNativeMaterialSupport(
  options?: IpcInvokeOptions,
): Promise<NativeMaterialSupportDto> {
  return invokeIpc<NativeMaterialSupportDto>(
    'window_get_native_material_support',
    undefined,
    options,
  );
}

export function invokeWindowSetNativeMaterial(
  backdrop: NativeWindowBackdrop,
  label?: string,
  options?: IpcInvokeOptions,
): Promise<NativeMaterialSupportDto> {
  return invokeIpc<
    NativeMaterialSupportDto,
    { readonly label?: string; readonly backdrop: NativeWindowBackdrop }
  >('window_set_native_material', { label, backdrop }, options);
}

export function invokeLayoutGetState(options?: IpcInvokeOptions): Promise<LayoutStateDto> {
  return invokeIpc<LayoutStateDto>('layout_get_state', undefined, options);
}

export function invokeLayoutUpdateState(
  patch: UpdateLayoutRequest,
  options?: IpcInvokeOptions,
): Promise<LayoutStateDto> {
  return invokeIpc<LayoutStateDto, { readonly patch: UpdateLayoutRequest }>(
    'layout_update_state',
    { patch },
    options,
  );
}

export function invokeLayoutUpdateModuleState(
  moduleId: string,
  value: unknown,
  options?: IpcInvokeOptions,
): Promise<LayoutStateDto> {
  return invokeIpc<LayoutStateDto, { readonly moduleId: string; readonly value: unknown }>(
    'layout_update_module_state',
    { moduleId, value },
    options,
  );
}

export function invokeLayoutResetDefault(options?: IpcInvokeOptions): Promise<LayoutStateDto> {
  return invokeIpc<LayoutStateDto>('layout_reset_default', undefined, options);
}

export function invokeWindowSetIgnoreCursorEvents(
  ignore: boolean,
  label?: string,
  options?: IpcInvokeOptions,
): Promise<boolean> {
  return invokeIpc<boolean, { readonly label?: string; readonly ignore: boolean }>(
    'window_set_ignore_cursor_events',
    { label, ignore },
    options,
  );
}

export async function startCurrentWindowDragging(): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  try {
    await getCurrentWindow().startDragging();
  } catch {
    // Ignore transient drag cancellation if pointer releases before native hook engages.
  }
}
