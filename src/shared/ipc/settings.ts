import { invokeIpc } from './client';
import type {
  CleanupResultDto,
  ExportDialogResultDto,
  ImportApplyMode,
  ImportFilePickResultDto,
  ImportPreviewResultDto,
  IpcInvokeOptions,
  ResetSettingsCategory,
  SettingsStateDto,
  StorageDiagnosticsDto,
  StorageDirKind,
  UpdateAccessibilitySettingsRequest,
  UpdateAppearanceSettingsRequest,
  UpdateDeveloperSettingsRequest,
  UpdateGeneralSettingsRequest,
  UpdateLocaleFormatSettingsRequest,
  UpdateNotificationSettingsRequest,
  UpdateShortcutSettingsRequest,
  UpdateTaskSettingsRequest,
} from './types';

export function invokeSettingsGetState(options?: IpcInvokeOptions): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto>('settings_get_state', undefined, options);
}

export function invokeSettingsUpdateGeneral(
  patch: UpdateGeneralSettingsRequest,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly patch: UpdateGeneralSettingsRequest }>(
    'settings_update_general',
    { patch },
    options,
  );
}

export function invokeSettingsUpdateAppearance(
  patch: UpdateAppearanceSettingsRequest,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly patch: UpdateAppearanceSettingsRequest }>(
    'settings_update_appearance',
    { patch },
    options,
  );
}

export function invokeSettingsUpdateLocaleFormat(
  patch: UpdateLocaleFormatSettingsRequest,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly patch: UpdateLocaleFormatSettingsRequest }>(
    'settings_update_locale_format',
    { patch },
    options,
  );
}

export function invokeSettingsUpdateAccessibility(
  patch: UpdateAccessibilitySettingsRequest,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly patch: UpdateAccessibilitySettingsRequest }>(
    'settings_update_accessibility',
    { patch },
    options,
  );
}

export function invokeSettingsUpdateDeveloper(
  patch: UpdateDeveloperSettingsRequest,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly patch: UpdateDeveloperSettingsRequest }>(
    'settings_update_developer',
    { patch },
    options,
  );
}

export function invokeSettingsUpdateShortcuts(
  patch: UpdateShortcutSettingsRequest,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly patch: UpdateShortcutSettingsRequest }>(
    'settings_update_shortcuts',
    { patch },
    options,
  );
}

export function invokeSettingsUpdateNotifications(
  patch: UpdateNotificationSettingsRequest,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly patch: UpdateNotificationSettingsRequest }>(
    'settings_update_notifications',
    { patch },
    options,
  );
}

export function invokeSettingsUpdateTasks(
  patch: UpdateTaskSettingsRequest,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly patch: UpdateTaskSettingsRequest }>(
    'settings_update_tasks',
    { patch },
    options,
  );
}

export function invokeSettingsUpdateModuleConfig(
  moduleId: string,
  value: unknown,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly moduleId: string; readonly value: unknown }>(
    'settings_update_module_config',
    { moduleId, value },
    options,
  );
}

export function invokeSettingsResetCategory(
  category: ResetSettingsCategory,
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<SettingsStateDto, { readonly category: ResetSettingsCategory }>(
    'settings_reset_category',
    { category },
    options,
  );
}

export function invokeSettingsGetStorageInfo(
  options?: IpcInvokeOptions,
): Promise<StorageDiagnosticsDto> {
  return invokeIpc<StorageDiagnosticsDto>('settings_get_storage_info', undefined, options);
}

export function invokeSettingsOpenStorageDir(
  kind: StorageDirKind,
  options?: IpcInvokeOptions,
): Promise<void> {
  return invokeIpc<void, { readonly kind: StorageDirKind }>(
    'settings_open_storage_dir',
    { kind },
    options,
  );
}

export function invokeSettingsClearStorageDir(
  kind: StorageDirKind,
  options?: IpcInvokeOptions,
): Promise<CleanupResultDto> {
  return invokeIpc<CleanupResultDto, { readonly kind: StorageDirKind }>(
    'settings_clear_storage_dir',
    { kind },
    options,
  );
}

export function invokeSettingsBuildExportBundle(
  options?: IpcInvokeOptions,
): Promise<[string, string[]]> {
  return invokeIpc<[string, string[]]>('settings_build_export_bundle', undefined, options);
}

export function invokeSettingsExportWithDialog(
  dialogTitle: string,
  defaultFileName: string,
  options?: IpcInvokeOptions,
): Promise<ExportDialogResultDto> {
  return invokeIpc<
    ExportDialogResultDto,
    { readonly dialogTitle: string; readonly defaultFileName: string }
  >('settings_export_with_dialog', { dialogTitle, defaultFileName }, options);
}

export function invokeSettingsPreviewImportBundle(
  rawJson: string,
  options?: IpcInvokeOptions,
): Promise<ImportPreviewResultDto> {
  return invokeIpc<ImportPreviewResultDto, { readonly rawJson: string }>(
    'settings_preview_import_bundle',
    { rawJson },
    options,
  );
}

export function invokeSettingsPickImportFileWithDialog(
  dialogTitle: string,
  options?: IpcInvokeOptions,
): Promise<ImportFilePickResultDto> {
  return invokeIpc<ImportFilePickResultDto, { readonly dialogTitle: string }>(
    'settings_pick_import_file_with_dialog',
    { dialogTitle },
    options,
  );
}

export function invokeSettingsApplyImportBundle(
  rawJson: string,
  mode: ImportApplyMode,
  categories?: readonly string[],
  options?: IpcInvokeOptions,
): Promise<SettingsStateDto> {
  return invokeIpc<
    SettingsStateDto,
    {
      readonly rawJson: string;
      readonly mode: ImportApplyMode;
      readonly categories?: readonly string[];
    }
  >('settings_apply_import_bundle', { rawJson, mode, categories }, options);
}
