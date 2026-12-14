import { createContext, useContext } from 'react';
import type { IconRuntimeConfig, IconTrigger } from './types';

export const DEFAULT_ICON_RUNTIME_CONFIG: IconRuntimeConfig = {
  animatedIcons: true,
  pauseNonEssentialAnimations: false,
  glassIcons: true,
  lowPerformanceMode: false,
  reducedMotion: false,
  highContrast: false,
  forcedColors: false,
  windowVisible: true,
  resolvedTheme: 'light',
};

export const IconConfigContext = createContext<IconRuntimeConfig>(DEFAULT_ICON_RUNTIME_CONFIG);

export function useIconConfig(): IconRuntimeConfig {
  return useContext(IconConfigContext);
}

/**
 * Evaluates whether an icon animation should play given user accessibility,
 * performance mode, visibility, and trigger semantics.
 */
export function shouldPlayIconAnimation(
  config: IconRuntimeConfig,
  options: {
    readonly trigger: IconTrigger;
    readonly essential?: boolean;
    readonly disabled?: boolean;
    readonly inView?: boolean;
  },
): boolean {
  if (options.disabled) {
    return false;
  }
  if (!config.windowVisible || config.reducedMotion || !config.animatedIcons) {
    return false;
  }
  if (config.lowPerformanceMode && options.trigger === 'loop') {
    return false;
  }
  if (options.trigger === 'loop' && options.inView === false) {
    return false;
  }
  if (config.pauseNonEssentialAnimations && !options.essential) {
    return false;
  }
  return true;
}

export function shouldRenderGlassLayers(
  config: IconRuntimeConfig,
  sizePx: number,
  minFullSize = 20,
): boolean {
  if (
    !config.glassIcons ||
    config.lowPerformanceMode ||
    config.highContrast ||
    config.forcedColors
  ) {
    return false;
  }
  return sizePx >= minFullSize;
}
