import type { ResolvedTheme } from '@/design-system/themes';

export const MATERIAL_SURFACES = ['solid', 'mica', 'acrylic', 'liquid-glass'] as const;
export type MaterialSurface = (typeof MATERIAL_SURFACES)[number];

export const MATERIAL_QUALITY_TIERS = ['off', 'low', 'balanced', 'high'] as const;
export type MaterialQualityTier = (typeof MATERIAL_QUALITY_TIERS)[number];

/**
 * Reserved GLSL Shader uniform specification for future WebGL / Shader glass implementation.
 * Kept strictly declarative in TASK-003 so GPU workloads are never activated prematurely.
 */
export interface GlassShaderUniforms {
  /** Gaussian / Kawase blur radius in logical pixels. */
  readonly uBlurRadius: number;
  /** Screen-space refraction displacement amplitude (0.0 – 0.04). */
  readonly uRefractionStrength: number;
  /** Optical index of refraction (typical glass: 1.12 – 1.52). */
  readonly uIOR: number;
  /** RGB tint normalized [0..1]. */
  readonly uTintRgb: readonly [number, number, number];
  /** Surface tint opacity [0..1] ensuring legible foreground contrast. */
  readonly uTintOpacity: number;
  /** Specular top/edge Fresnel reflection intensity [0..1]. */
  readonly uSpecularStrength: number;
  /** Rim highlight thickness in logical pixels. */
  readonly uEdgeHighlightPx: number;
  /** Subtle tactile film grain to reduce gradient banding [0..0.05]. */
  readonly uNoiseGrain: number;
  /** Subtle edge chromatic dispersion [0..0.004]; disabled on low tier. */
  readonly uChromaticAberration: number;
}

export interface MaterialQualityBudget {
  readonly tier: MaterialQualityTier;
  readonly shaderEnabled: boolean;
  readonly cssBackdropBlurPx: number;
  readonly renderScale: number;
  readonly maxFps: number;
}

export const MATERIAL_QUALITY_BUDGETS: Record<MaterialQualityTier, MaterialQualityBudget> = {
  off: {
    tier: 'off',
    shaderEnabled: false,
    cssBackdropBlurPx: 0,
    renderScale: 0,
    maxFps: 0,
  },
  low: {
    tier: 'low',
    shaderEnabled: false,
    cssBackdropBlurPx: 10,
    renderScale: 0.5,
    maxFps: 30,
  },
  balanced: {
    tier: 'balanced',
    shaderEnabled: true,
    cssBackdropBlurPx: 16,
    renderScale: 0.75,
    maxFps: 60,
  },
  high: {
    tier: 'high',
    shaderEnabled: true,
    cssBackdropBlurPx: 22,
    renderScale: 1,
    maxFps: 60,
  },
} as const;

export const GLASS_SHADER_PRESETS: Record<ResolvedTheme, GlassShaderUniforms> = {
  light: {
    uBlurRadius: 18,
    uRefractionStrength: 0.014,
    uIOR: 1.24,
    uTintRgb: [0.975, 0.982, 0.992],
    uTintOpacity: 0.72,
    uSpecularStrength: 0.42,
    uEdgeHighlightPx: 1,
    uNoiseGrain: 0.012,
    uChromaticAberration: 0.0012,
  },
  dark: {
    uBlurRadius: 20,
    uRefractionStrength: 0.018,
    uIOR: 1.28,
    uTintRgb: [0.105, 0.122, 0.155],
    uTintOpacity: 0.68,
    uSpecularStrength: 0.34,
    uEdgeHighlightPx: 1,
    uNoiseGrain: 0.016,
    uChromaticAberration: 0.0015,
  },
} as const;
