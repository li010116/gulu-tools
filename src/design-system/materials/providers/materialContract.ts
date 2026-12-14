import {
  MATERIAL_QUALITY_BUDGETS,
  type MaterialQualityBudget,
  type MaterialQualityMode,
  type MaterialQualityTier,
} from '../tokens/materialTokens';
import { resolveMaterialPreset, type MaterialPresetId } from '../presets/materialPresets';

export type MaterialRenderPath = 'shader' | 'css-glass' | 'solid';

export type MaterialFallbackReason =
  | 'none'
  | 'quality-off'
  | 'quality-low'
  | 'high-contrast'
  | 'forced-colors'
  | 'reduced-transparency'
  | 'low-performance-mode'
  | 'glass-disabled'
  | 'shader-disabled'
  | 'webgl-unavailable'
  | 'webgl-context-lost'
  | 'no-backdrop-texture'
  | 'preset-solid';

export interface MaterialEnvironmentSignals {
  readonly webglSupported: boolean;
  readonly webglContextLost: boolean;
  readonly prefersReducedTransparency: boolean;
  readonly hardwareConcurrency: number;
}

export interface MaterialResolutionInput {
  readonly qualityMode: MaterialQualityMode;
  readonly glassMaterials: boolean;
  readonly shaderEffects: boolean;
  readonly dynamicMaterialLighting: boolean;
  readonly lowPerformanceMode: boolean;
  readonly highContrast: boolean;
  readonly forcedColors: boolean;
  readonly reducedMotion: boolean;
  readonly windowVisible: boolean;
  readonly pauseNonEssentialAnimations: boolean;
  readonly environment: MaterialEnvironmentSignals;
}

export interface MaterialRuntimeState extends MaterialResolutionInput {
  readonly effectiveQuality: MaterialQualityTier;
  readonly budget: MaterialQualityBudget;
  readonly shaderAllowed: boolean;
  readonly dynamicLightingEnabled: boolean;
  readonly fallbackReason: MaterialFallbackReason;
}

let cachedWebglSupport: boolean | null = null;

export function detectWebGLSupport(): boolean {
  if (cachedWebglSupport !== null) {
    return cachedWebglSupport;
  }
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl');
    cachedWebglSupport = Boolean(gl);
    if (gl && 'getExtension' in gl) {
      const loseExt = (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    }
    return cachedWebglSupport;
  } catch {
    cachedWebglSupport = false;
    return false;
  }
}

export function resetWebGLSupportCacheForTests(overrideValue: boolean | null = null): void {
  cachedWebglSupport = overrideValue;
}

export function detectMaterialEnvironment(webglContextLost = false): MaterialEnvironmentSignals {
  const prefersReducedTransparency =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-transparency: reduce)').matches;

  const hardwareConcurrency =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4;

  return {
    webglSupported: detectWebGLSupport(),
    webglContextLost,
    prefersReducedTransparency,
    hardwareConcurrency,
  };
}

/**
 * Resolves effective quality strictly from verifiable runtime & accessibility capabilities.
 * Never guesses quality tiers from raw GPU model name strings.
 */
export function resolveEffectiveMaterialConfig(input: MaterialResolutionInput): {
  readonly effectiveQuality: MaterialQualityTier;
  readonly budget: MaterialQualityBudget;
  readonly shaderAllowed: boolean;
  readonly dynamicLightingEnabled: boolean;
  readonly fallbackReason: MaterialFallbackReason;
} {
  if (input.forcedColors) {
    return {
      effectiveQuality: 'off',
      budget: MATERIAL_QUALITY_BUDGETS.off,
      shaderAllowed: false,
      dynamicLightingEnabled: false,
      fallbackReason: 'forced-colors',
    };
  }
  if (input.highContrast) {
    return {
      effectiveQuality: 'off',
      budget: MATERIAL_QUALITY_BUDGETS.off,
      shaderAllowed: false,
      dynamicLightingEnabled: false,
      fallbackReason: 'high-contrast',
    };
  }
  if (!input.glassMaterials) {
    return {
      effectiveQuality: 'off',
      budget: MATERIAL_QUALITY_BUDGETS.off,
      shaderAllowed: false,
      dynamicLightingEnabled: false,
      fallbackReason: 'glass-disabled',
    };
  }
  if (input.environment.prefersReducedTransparency) {
    return {
      effectiveQuality: 'off',
      budget: MATERIAL_QUALITY_BUDGETS.off,
      shaderAllowed: false,
      dynamicLightingEnabled: false,
      fallbackReason: 'reduced-transparency',
    };
  }
  if (input.qualityMode === 'off') {
    return {
      effectiveQuality: 'off',
      budget: MATERIAL_QUALITY_BUDGETS.off,
      shaderAllowed: false,
      dynamicLightingEnabled: false,
      fallbackReason: 'quality-off',
    };
  }

  let effectiveQuality: MaterialQualityTier;
  if (input.qualityMode === 'auto') {
    if (
      !input.environment.webglSupported ||
      input.lowPerformanceMode ||
      input.environment.hardwareConcurrency <= 2
    ) {
      effectiveQuality = 'low';
    } else {
      effectiveQuality = 'balanced';
    }
  } else {
    effectiveQuality = input.qualityMode;
  }

  if (
    input.lowPerformanceMode &&
    (effectiveQuality === 'high' || effectiveQuality === 'balanced')
  ) {
    effectiveQuality = 'low';
  }

  const budget = MATERIAL_QUALITY_BUDGETS[effectiveQuality];
  let fallbackReason: MaterialFallbackReason = 'none';
  let shaderAllowed = budget.shaderEnabled && input.shaderEffects;

  if (input.lowPerformanceMode) {
    fallbackReason = 'low-performance-mode';
    shaderAllowed = false;
  } else if (effectiveQuality === 'low') {
    fallbackReason = 'quality-low';
    shaderAllowed = false;
  } else if (!input.shaderEffects) {
    fallbackReason = 'shader-disabled';
    shaderAllowed = false;
  } else if (!input.environment.webglSupported) {
    fallbackReason = 'webgl-unavailable';
    shaderAllowed = false;
  } else if (input.environment.webglContextLost) {
    fallbackReason = 'webgl-context-lost';
    shaderAllowed = false;
  }

  const dynamicLightingEnabled =
    input.dynamicMaterialLighting &&
    !input.reducedMotion &&
    !input.pauseNonEssentialAnimations &&
    input.windowVisible;

  return {
    effectiveQuality,
    budget,
    shaderAllowed,
    dynamicLightingEnabled,
    fallbackReason,
  };
}

export interface MaterialSurfacePlan {
  readonly renderPath: MaterialRenderPath;
  readonly resolvedPresetId: MaterialPresetId;
  readonly cssClassName: string;
  readonly fallbackReason: MaterialFallbackReason;
}

/**
 * Resolves the concrete rendering cascade (`GLSL Liquid Glass -> CSS Glass -> Solid Material`)
 * for a given surface preset and whether a controllable backdrop texture is provided.
 */
export function resolveMaterialSurfacePlan(
  presetId: MaterialPresetId,
  runtime: Pick<
    MaterialRuntimeState,
    | 'effectiveQuality'
    | 'shaderAllowed'
    | 'fallbackReason'
    | 'highContrast'
    | 'forcedColors'
    | 'lowPerformanceMode'
  >,
  hasBackdropTexture: boolean,
): MaterialSurfacePlan {
  if (runtime.forcedColors || runtime.highContrast) {
    const preset = resolveMaterialPreset('high-contrast', 'light');
    return {
      renderPath: 'solid',
      resolvedPresetId: 'high-contrast',
      cssClassName: preset.cssClassName,
      fallbackReason: runtime.forcedColors ? 'forced-colors' : 'high-contrast',
    };
  }

  if (runtime.effectiveQuality === 'off') {
    const preset = resolveMaterialPreset('solid', 'light');
    return {
      renderPath: 'solid',
      resolvedPresetId: 'solid',
      cssClassName: preset.cssClassName,
      fallbackReason: runtime.fallbackReason === 'none' ? 'quality-off' : runtime.fallbackReason,
    };
  }

  const preset = resolveMaterialPreset(presetId, 'light');
  if (!preset.supportsShaderRefraction && preset.surface === 'solid') {
    return {
      renderPath: 'solid',
      resolvedPresetId: preset.id,
      cssClassName: preset.cssClassName,
      fallbackReason: 'preset-solid',
    };
  }

  if (preset.supportsShaderRefraction && runtime.shaderAllowed && hasBackdropTexture) {
    return {
      renderPath: 'shader',
      resolvedPresetId: preset.id,
      cssClassName: preset.cssClassName,
      fallbackReason: 'none',
    };
  }

  // CSS fallback stage (`Frosted` / `Acrylic`)
  const cssFallback = resolveMaterialPreset(preset.cssFallbackId, 'light');
  const reason: MaterialFallbackReason = !preset.supportsShaderRefraction
    ? 'none'
    : !runtime.shaderAllowed
      ? runtime.fallbackReason
      : 'no-backdrop-texture';

  return {
    renderPath: cssFallback.surface === 'solid' ? 'solid' : 'css-glass',
    resolvedPresetId: cssFallback.id,
    cssClassName: cssFallback.cssClassName,
    fallbackReason: reason,
  };
}
