import { invokeIpc } from './client';
import type {
  AutostartStatusDto,
  GlobalShortcutStatusDto,
  GlobalShortcutUpdateResultDto,
  IpcInvokeOptions,
  LifecycleStatusDto,
  NativeNotificationResultDto,
  NotificationCapabilitiesDto,
  TaskCenterSnapshotDto,
  TaskItemSnapshotDto,
  TrayStatusDto,
} from './types';

export function invokeShortcutListGlobal(
  options?: IpcInvokeOptions,
): Promise<GlobalShortcutStatusDto[]> {
  return invokeIpc<GlobalShortcutStatusDto[]>('shortcut_list_global', undefined, options);
}

export function invokeShortcutUpdateGlobal(
  request: {
    readonly id: string;
    readonly accelerator: string | null;
    readonly enabled: boolean;
  },
  options?: IpcInvokeOptions,
): Promise<GlobalShortcutUpdateResultDto> {
  return invokeIpc<GlobalShortcutUpdateResultDto, { readonly request: typeof request }>(
    'shortcut_update_global',
    { request },
    options,
  );
}

export function invokeTrayGetStatus(options?: IpcInvokeOptions): Promise<TrayStatusDto> {
  return invokeIpc<TrayStatusDto>('tray_get_status', undefined, options);
}

export function invokeTraySetEnabled(
  enabled: boolean,
  options?: IpcInvokeOptions,
): Promise<TrayStatusDto> {
  return invokeIpc<TrayStatusDto, { readonly enabled: boolean }>(
    'tray_set_enabled',
    { enabled },
    options,
  );
}

export function invokeTrayHideMainWindow(options?: IpcInvokeOptions): Promise<boolean> {
  return invokeIpc<boolean>('tray_hide_main_window', undefined, options);
}

export function invokeAutostartGetStatus(options?: IpcInvokeOptions): Promise<AutostartStatusDto> {
  return invokeIpc<AutostartStatusDto>('autostart_get_status', undefined, options);
}

export function invokeAutostartSetEnabled(
  enabled: boolean,
  options?: IpcInvokeOptions,
): Promise<AutostartStatusDto> {
  return invokeIpc<AutostartStatusDto, { readonly enabled: boolean }>(
    'autostart_set_enabled',
    { enabled },
    options,
  );
}

export function invokeNotificationGetCapabilities(
  options?: IpcInvokeOptions,
): Promise<NotificationCapabilitiesDto> {
  return invokeIpc<NotificationCapabilitiesDto>(
    'notification_get_capabilities',
    undefined,
    options,
  );
}

export function invokeNotificationSendNative(
  title: string,
  body: string,
  options?: IpcInvokeOptions,
): Promise<NativeNotificationResultDto> {
  return invokeIpc<NativeNotificationResultDto, { readonly title: string; readonly body: string }>(
    'notification_send_native',
    { title, body },
    options,
  );
}

export function invokeTaskList(options?: IpcInvokeOptions): Promise<TaskCenterSnapshotDto> {
  return invokeIpc<TaskCenterSnapshotDto>('task_list', undefined, options);
}

export function invokeTaskCreateDevSample(
  failMode: boolean,
  indeterminate: boolean,
  options?: IpcInvokeOptions,
): Promise<TaskItemSnapshotDto> {
  return invokeIpc<
    TaskItemSnapshotDto,
    { readonly failMode: boolean; readonly indeterminate: boolean }
  >('task_create_dev_sample', { failMode, indeterminate }, options);
}

export function invokeTaskCancel(
  taskId: string,
  options?: IpcInvokeOptions,
): Promise<TaskItemSnapshotDto> {
  return invokeIpc<TaskItemSnapshotDto, { readonly taskId: string }>(
    'task_cancel',
    { taskId },
    options,
  );
}

export function invokeTaskPause(
  taskId: string,
  options?: IpcInvokeOptions,
): Promise<TaskItemSnapshotDto> {
  return invokeIpc<TaskItemSnapshotDto, { readonly taskId: string }>(
    'task_pause',
    { taskId },
    options,
  );
}

export function invokeTaskResume(
  taskId: string,
  options?: IpcInvokeOptions,
): Promise<TaskItemSnapshotDto> {
  return invokeIpc<TaskItemSnapshotDto, { readonly taskId: string }>(
    'task_resume',
    { taskId },
    options,
  );
}

export function invokeTaskRetry(
  taskId: string,
  options?: IpcInvokeOptions,
): Promise<TaskItemSnapshotDto> {
  return invokeIpc<TaskItemSnapshotDto, { readonly taskId: string }>(
    'task_retry',
    { taskId },
    options,
  );
}

export function invokeTaskClearCompleted(options?: IpcInvokeOptions): Promise<number> {
  return invokeIpc<number>('task_clear_completed', undefined, options);
}

export function invokeAppRequestExit(force: boolean, options?: IpcInvokeOptions): Promise<void> {
  return invokeIpc<void, { readonly force: boolean }>('app_request_exit', { force }, options);
}

export function invokeAppGetLifecycleStatus(
  options?: IpcInvokeOptions,
): Promise<LifecycleStatusDto> {
  return invokeIpc<LifecycleStatusDto>('app_get_lifecycle_status', undefined, options);
}
