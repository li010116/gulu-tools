import type { DensityMode } from '@/design-system/density';
import type { MaterialQualityMode } from '@/design-system/materials';
import type { MotionMode } from '@/design-system/motion';
import type { ResolvedTheme, ThemeMode } from '@/design-system/themes';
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
