import type { DensityMode } from '@/design-system/density';
import type { MaterialQualityMode } from '@/design-system/materials';
import type { MotionMode } from '@/design-system/motion';
import type {
  AccentColorValue,
  ContrastPreference,
  MonoFontPreset,
  ReducedMotionPreference,
  ResolvedTheme,
  ThemeMode,
  UiFontPreset,
  UiFontScale,
} from '@/design-system/themes';
import type { LanguageMode, SupportedLocale } from '@/i18n/config';

export interface IpcInvokeOptions {
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly requestId?: string;
}

export interface PingRequest {
  readonly message: string;
}

export interface PingResponse {
  readonly echo: string;
  readonly timestampMs: number;
}

export interface RuntimeInfoDto {
  readonly appName: string;
  readonly appVersion: string;
  readonly tauriVersion: string;
  readonly os: string;
  readonly arch: string;
}

export interface ThemeStateDto {
  readonly mode: ThemeMode;
  readonly systemTheme: ResolvedTheme;
  readonly resolvedTheme: ResolvedTheme;
  readonly revision: number;
  readonly originWindow?: string;
}

export interface SetThemeModeRequest {
  readonly mode: ThemeMode;
}

export interface SyncSystemThemeRequest {
  readonly systemTheme: ResolvedTheme;
}

export interface LocaleStateDto {
  readonly mode: LanguageMode;
  readonly systemLocale: string;
  readonly resolvedLocale: SupportedLocale;
  readonly formattingLocale: string;
  readonly revision: number;
  readonly originWindow?: string;
}

export interface SetLocaleModeRequest {
  readonly mode: LanguageMode;
}

export interface SyncSystemLocaleRequest {
  readonly fallbackLocale?: string;
}

export interface NativeChromeLabelsDto {
  readonly mainWindowTitle: string;
  readonly themePreviewWindowTitle: string;
  readonly localePreviewWindowTitle: string;
  readonly trayShowWindow: string;
  readonly trayQuit: string;
  readonly nativeNotificationReady: string;
}

export interface DensityStateDto {
  readonly mode: DensityMode;
  readonly revision: number;
  readonly originWindow?: string;
}

export interface SetDensityModeRequest {
  readonly mode: DensityMode;
}

export interface EffectsPreferencesDto {
  readonly motionMode: MotionMode;
  readonly pageTransitions: boolean;
  readonly dataAnimations: boolean;
  readonly animatedIcons: boolean;
  readonly pauseNonEssentialAnimations: boolean;
  readonly glassIcons: boolean;
  readonly lowPerformanceMode: boolean;
  readonly glassMaterials: boolean;
  readonly shaderEffects: boolean;
  readonly materialQuality: MaterialQualityMode;
  readonly dynamicMaterialLighting: boolean;
}

export interface EffectsStateDto extends EffectsPreferencesDto {
  readonly revision: number;
  readonly originWindow?: string;
}

export interface UpdateEffectsRequest {
  readonly patch: {
    readonly motionMode?: MotionMode;
    readonly pageTransitions?: boolean;
    readonly dataAnimations?: boolean;
    readonly animatedIcons?: boolean;
    readonly pauseNonEssentialAnimations?: boolean;
    readonly glassIcons?: boolean;
    readonly lowPerformanceMode?: boolean;
    readonly glassMaterials?: boolean;
    readonly shaderEffects?: boolean;
    readonly materialQuality?: MaterialQualityMode;
    readonly dynamicMaterialLighting?: boolean;
  };
}

export type WindowKind =
  | 'main'
  | 'utility'
  | 'launcher'
  | 'clipboard'
  | 'capture-overlay'
  | 'recording-control'
  | 'floating-monitor'
  | 'preview'
  | 'developer';

export type NativeWindowBackdrop = 'none' | 'mica' | 'mica-alt' | 'acrylic' | 'blur';

export interface WindowLogicalBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface MonitorInfoDto {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly workX: number;
  readonly workY: number;
  readonly workWidth: number;
  readonly workHeight: number;
  readonly scaleFactor: number;
  readonly isPrimary: boolean;
  readonly isCurrent: boolean;
}

export interface NativeMaterialSupportDto {
  readonly osLabel: string;
  readonly windowsBuild: number;
  readonly micaSupported: boolean;
  readonly micaAltSupported: boolean;
  readonly acrylicSupported: boolean;
  readonly blurSupported: boolean;
  readonly activeBackdrop: NativeWindowBackdrop;
}

export interface WindowStateDto {
  readonly label: string;
  readonly kind: WindowKind;
  readonly title: string;
  readonly route: string;
  readonly visible: boolean;
  readonly focused: boolean;
  readonly maximized: boolean;
  readonly minimized: boolean;
  readonly alwaysOnTop: boolean;
  readonly decorations: boolean;
  readonly nativeBackdrop: NativeWindowBackdrop;
  readonly bounds: WindowLogicalBounds;
  readonly monitorId?: string;
}

export interface WindowLifecyclePayload {
  readonly label: string;
  readonly kind: WindowKind;
  readonly state?: WindowStateDto;
}

export interface OpenWindowRequest {
  readonly kind: WindowKind;
  readonly label?: string;
  readonly route: string;
  readonly title?: string;
  readonly width?: number;
  readonly height?: number;
  readonly alwaysOnTop?: boolean;
  readonly decorations?: boolean;
  readonly nativeBackdrop?: NativeWindowBackdrop;
}

export interface SetWindowBoundsRequest {
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutStateDto {
  readonly version: number;
  readonly sidebarExpanded: boolean;
  readonly sidebarWidth: number;
  readonly inspectorOpen: boolean;
  readonly inspectorWidth: number;
  readonly bottomPanelOpen: boolean;
  readonly bottomPanelHeight: number;
  readonly bottomPanelTab: string;
  readonly moduleLayouts: Record<string, unknown>;
  readonly revision: number;
  readonly originWindow?: string;
}

export interface UpdateLayoutRequest {
  readonly sidebarExpanded?: boolean;
  readonly sidebarWidth?: number;
  readonly inspectorOpen?: boolean;
  readonly inspectorWidth?: number;
  readonly bottomPanelOpen?: boolean;
  readonly bottomPanelHeight?: number;
  readonly bottomPanelTab?: string;
}

export type DiagnosticLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type DateFormatMode = 'locale' | 'iso' | 'short' | 'medium' | 'long';
export type TimeFormatMode = 'locale' | '12h' | '24h';
export type FileSizeStandardPref = 'binary' | 'decimal';
export type NetworkRateUnitPref = 'bit' | 'byte';

export type CloseBehaviorMode = 'ask' | 'minimize-to-tray' | 'exit';
export type DndMode = 'off' | 'on' | 'scheduled';

export interface GeneralPreferencesDto {
  readonly defaultStartRoute: string;
  readonly restoreLastWorkspace: boolean;
  readonly lastVisitedRoute?: string;
  readonly recordRecentModules: boolean;
  readonly restoreWindowBounds: boolean;
  readonly restoreWindowMaximized: boolean;
  readonly launchOnBoot: boolean;
  readonly startMinimized: boolean;
  readonly startInTray: boolean;
  readonly closeBehavior: CloseBehaviorMode;
  readonly trayEnabled: boolean;
  readonly backgroundPromptShown: boolean;
}

export interface AppearancePreferencesDto {
  readonly accentColor: AccentColorValue;
  readonly uiFontPreset: UiFontPreset;
  readonly uiFontScale: UiFontScale;
  readonly monoFontPreset: MonoFontPreset;
  readonly editorFontSize: number;
}

export interface LocaleFormatPreferencesDto {
  readonly dateFormat: DateFormatMode;
  readonly timeFormat: TimeFormatMode;
  readonly fileSizeStandard: FileSizeStandardPref;
  readonly networkRateUnit: NetworkRateUnitPref;
  readonly numberGrouping: boolean;
}

export interface AccessibilityPreferencesDto {
  readonly contrastPreference: ContrastPreference;
  readonly reducedMotionPreference: ReducedMotionPreference;
  readonly enhancedFocusRing: boolean;
}

export interface DeveloperPreferencesDto {
  readonly developerModeEnabled: boolean;
  readonly diagnosticLogLevel: DiagnosticLogLevel;
}

export interface SettingsMigrationInfoDto {
  readonly schemaVersion: number;
  readonly migrated: boolean;
  readonly fromVersion: number;
  readonly warnings: readonly string[];
}

export interface ShortcutBindingPrefDto {
  readonly accelerator?: string;
  readonly enabled: boolean;
}

export interface ShortcutPreferencesDto {
  readonly bindings: Readonly<Record<string, ShortcutBindingPrefDto>>;
}

export interface NotificationPreferencesDto {
  readonly inAppEnabled: boolean;
  readonly windowsNativeEnabled: boolean;
  readonly soundEnabled: boolean;
  readonly dndMode: DndMode;
  readonly dndStartHour: number;
  readonly dndEndHour: number;
  readonly retentionDays: number;
  readonly taskCompletionNotify: boolean;
  readonly moduleOverrides: Readonly<Record<string, boolean>>;
}

export interface TaskPreferencesDto {
  readonly notifyOnComplete: boolean;
  readonly notifyOnFailure: boolean;
  readonly maxHistory: number;
}

export interface SettingsStateDto {
  readonly schemaVersion: number;
  readonly general: GeneralPreferencesDto;
  readonly appearance: AppearancePreferencesDto;
  readonly localeFormat: LocaleFormatPreferencesDto;
  readonly accessibility: AccessibilityPreferencesDto;
  readonly developer: DeveloperPreferencesDto;
  readonly shortcuts: ShortcutPreferencesDto;
  readonly notifications: NotificationPreferencesDto;
  readonly tasks: TaskPreferencesDto;
  readonly moduleSettings: Readonly<Record<string, unknown>>;
  readonly migration: SettingsMigrationInfoDto;
  readonly revision: number;
  readonly originWindow?: string;
}

export interface UpdateGeneralSettingsRequest {
  readonly defaultStartRoute?: string;
  readonly restoreLastWorkspace?: boolean;
  readonly lastVisitedRoute?: string | null;
  readonly recordRecentModules?: boolean;
  readonly restoreWindowBounds?: boolean;
  readonly restoreWindowMaximized?: boolean;
  readonly launchOnBoot?: boolean;
  readonly startMinimized?: boolean;
  readonly startInTray?: boolean;
  readonly closeBehavior?: CloseBehaviorMode;
  readonly trayEnabled?: boolean;
  readonly backgroundPromptShown?: boolean;
}

export interface UpdateShortcutSettingsRequest {
  readonly bindings: Readonly<Record<string, ShortcutBindingPrefDto>>;
}

export interface UpdateNotificationSettingsRequest {
  readonly inAppEnabled?: boolean;
  readonly windowsNativeEnabled?: boolean;
  readonly soundEnabled?: boolean;
  readonly dndMode?: DndMode;
  readonly dndStartHour?: number;
  readonly dndEndHour?: number;
  readonly retentionDays?: number;
  readonly taskCompletionNotify?: boolean;
  readonly moduleOverrides?: Readonly<Record<string, boolean>>;
}

export interface UpdateTaskSettingsRequest {
  readonly notifyOnComplete?: boolean;
  readonly notifyOnFailure?: boolean;
  readonly maxHistory?: number;
}

export interface UpdateAppearanceSettingsRequest {
  readonly accentColor?: AccentColorValue;
  readonly uiFontPreset?: UiFontPreset;
  readonly uiFontScale?: UiFontScale;
  readonly monoFontPreset?: MonoFontPreset;
  readonly editorFontSize?: number;
}

export interface UpdateLocaleFormatSettingsRequest {
  readonly dateFormat?: DateFormatMode;
  readonly timeFormat?: TimeFormatMode;
  readonly fileSizeStandard?: FileSizeStandardPref;
  readonly networkRateUnit?: NetworkRateUnitPref;
  readonly numberGrouping?: boolean;
}

export interface UpdateAccessibilitySettingsRequest {
  readonly contrastPreference?: ContrastPreference;
  readonly reducedMotionPreference?: ReducedMotionPreference;
  readonly enhancedFocusRing?: boolean;
}

export interface UpdateDeveloperSettingsRequest {
  readonly developerModeEnabled?: boolean;
  readonly diagnosticLogLevel?: DiagnosticLogLevel;
}

export type StorageDirKind = 'config' | 'data' | 'cache' | 'logs';

export interface StorageDirectoryEntryDto {
  readonly kind: StorageDirKind;
  readonly path: string;
  readonly exists: boolean;
  readonly bytes: number;
  readonly fileCount: number;
}

export interface StorageDiagnosticsDto {
  readonly settingsFilePath: string;
  readonly settingsFileBytes: number;
  readonly directories: readonly StorageDirectoryEntryDto[];
}

export interface CleanupResultDto {
  readonly kind: StorageDirKind;
  readonly removedFiles: number;
  readonly skippedFiles: number;
  readonly freedBytes: number;
}

export interface ExportDialogResultDto {
  readonly saved: boolean;
  readonly fileName?: string;
  readonly excludedFields: readonly string[];
}

export interface ImportPreviewResultDto {
  readonly valid: boolean;
  readonly formatVersion: number;
  readonly appVersion: string;
  readonly migratedFromVersion?: number;
  readonly categories: readonly string[];
  readonly excludedFields: readonly string[];
  readonly warnings: readonly string[];
}

export interface ImportFilePickResultDto {
  readonly picked: boolean;
  readonly fileName?: string;
  readonly rawJson?: string;
  readonly preview?: ImportPreviewResultDto;
}

export type ImportApplyMode = 'replace' | 'merge';

export type ResetSettingsCategory =
  | 'general'
  | 'appearance'
  | 'localeFormat'
  | 'effects'
  | 'window'
  | 'accessibility'
  | 'developer'
  | 'shortcuts'
  | 'notifications'
  | 'tasks'
  | 'modules'
  | 'all';

export interface GlobalShortcutStatusDto {
  readonly id: string;
  readonly commandId: string;
  readonly accelerator?: string;
  readonly enabled: boolean;
  readonly registered: boolean;
  readonly implemented: boolean;
  readonly errorReason?: string;
}

export interface GlobalShortcutUpdateResultDto {
  readonly status: GlobalShortcutStatusDto;
  readonly reverted: boolean;
  readonly allStatuses: readonly GlobalShortcutStatusDto[];
}

export interface ShortcutTriggeredPayload {
  readonly id: string;
  readonly commandId: string;
  readonly accelerator: string;
}

export interface TrayStatusDto {
  readonly active: boolean;
  readonly supported: boolean;
  readonly lastError?: string;
}

export interface AutostartStatusDto {
  readonly supported: boolean;
  readonly osEnabled: boolean;
  readonly userPreference: boolean;
  readonly mismatch: boolean;
  readonly errorReason?: string;
}

export interface NotificationCapabilitiesDto {
  readonly nativeSupported: boolean;
  readonly permissionState: string;
  readonly supportsActionButtons: boolean;
  readonly supportsSound: boolean;
}

export interface NativeNotificationResultDto {
  readonly delivered: boolean;
  readonly reason?: string;
}

export type TaskRunStatus =
  | 'queued'
  | 'running'
  | 'pausing'
  | 'paused'
  | 'cancelling'
  | 'cancelled'
  | 'completed'
  | 'failed'
  | 'interrupted';

export interface TaskItemSnapshotDto {
  readonly id: string;
  readonly moduleId: string;
  readonly title: string;
  readonly description: string;
  readonly kind: string;
  readonly status: TaskRunStatus;
  readonly current: number;
  readonly total?: number;
  readonly indeterminate: boolean;
  readonly errorMessage?: string;
  readonly canCancel: boolean;
  readonly canPause: boolean;
  readonly canRetry: boolean;
  readonly isDevSample: boolean;
  readonly commandId?: string;
  readonly createdAtMs: number;
  readonly startedAtMs?: number;
  readonly updatedAtMs: number;
  readonly completedAtMs?: number;
}

export type ServiceRunStatus = 'stopped' | 'starting' | 'running' | 'degraded' | 'error';

export interface ServiceStatusSnapshotDto {
  readonly id: string;
  readonly moduleId: string;
  readonly name: string;
  readonly status: ServiceRunStatus;
  readonly detail?: string;
  readonly updatedAtMs: number;
}

export interface TaskCenterSnapshotDto {
  readonly tasks: readonly TaskItemSnapshotDto[];
  readonly services: readonly ServiceStatusSnapshotDto[];
}

export interface SingleInstancePayloadDto {
  readonly args: readonly string[];
  readonly wakeMain: boolean;
}

export interface ExitConfirmationPayloadDto {
  readonly closeBehavior: CloseBehaviorMode;
  readonly trayActive: boolean;
  readonly activeTaskCount: number;
  readonly canHideToTray: boolean;
}

export interface LifecycleStatusDto {
  readonly singleInstanceActive: boolean;
  readonly launchArgs: readonly string[];
  readonly trayActive: boolean;
  readonly activeTaskCount: number;
}
