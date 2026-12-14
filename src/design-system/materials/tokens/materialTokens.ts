import type { ResolvedTheme } from '@/design-system/themes';

export const MATERIAL_SURFACES = ['solid', 'mica', 'frosted', 'acrylic', 'liquid-glass'] as const;
export type MaterialSurface = (typeof MATERIAL_SURFACES)[number];

/** User-selectable quality mode persisted in settings (`auto` resolves dynamically at runtime). */
export const MATERIAL_QUALITY_MODES = ['auto', 'high', 'balanced', 'low', 'off'] as const;
export type MaterialQualityMode = (typeof MATERIAL_QUALITY_MODES)[number];

/** Concrete resolved quality tiers mapped to CSS tokens and WebGL budgets. */
export const MATERIAL_QUALITY_TIERS = ['off', 'low', 'balanced', 'high'] as const;
export type MaterialQualityTier = (typeof MATERIAL_QUALITY_TIERS)[number];

export const GLASS_SHAPES = ['rect', 'rounded-rect', 'capsule', 'circle'] as const;
export type GlassShape = (typeof GLASS_SHAPES)[number];

export const GLASS_SHAPE_INDEX: Record<GlassShape, number> = {
  rect: 0,
  'rounded-rect': 1,
  capsule: 2,
  circle: 3,
};

/**
 * Typed GLSL Shader uniform specification actually consumed by `liquidGlassShader.ts`.
 * Every field maps 1:1 to a live shader uniform — zero unused placeholder uniforms.
 */
export interface GlassShaderUniforms {
  /** Gaussian / Poisson blur radius in logical pixels [0..36]. */
  readonly uBlurRadius: number;
  /** Screen-space edge refraction displacement amplitude [0..0.05]. */
  readonly uRefractionStrength: number;
  /** Optical index of refraction (typical glass: 1.05 – 1.65). */
  readonly uIOR: number;
  /** Edge bevel distortion multiplier [0..2.5]. */
  readonly uDistortionStrength: number;
  /** Apparent glass rim depth / thickness in logical pixels [4..48]. */
  readonly uGlassDepth: number;
  /** RGB tint normalized [0..1]. */
  readonly uTintRgb: readonly [number, number, number];
  /** Surface tint opacity [0..1] ensuring legible foreground contrast. */
  readonly uTintOpacity: number;
  /** Backdrop color saturation multiplier [0.5..2.0]. */
  readonly uSaturation: number;
  /** Backdrop brightness multiplier [0.6..1.4]. */
  readonly uBrightness: number;
  /** Backdrop contrast multiplier [0.7..1.4]. */
  readonly uContrast: number;
  /** Specular top/edge reflection intensity [0..1]. */
  readonly uSpecularStrength: number;
  /** Grazing-angle Schlick Fresnel intensity [0..1.5]. */
  readonly uFresnelStrength: number;
  /** Surface roughness affecting highlight spread [0.05..1.0]. */
  readonly uRoughness: number;
  /** Rim highlight thickness in logical pixels [0.5..4]. */
  readonly uEdgeHighlightPx: number;
  /** Static subtle film grain to reduce gradient banding [0..0.05]. */
  readonly uNoiseGrain: number;
  /** Edge RGB chromatic dispersion [0..0.006]; automatically 0 on low/high-contrast. */
  readonly uChromaticAberration: number;
}

export interface MaterialQualityBudget {
  readonly tier: MaterialQualityTier;
  readonly shaderEnabled: boolean;
  readonly cssBackdropBlurPx: number;
  readonly renderScale: number;
  readonly sampleCount: number;
  readonly maxFps: number;
  readonly maxContexts: number;
}

export const MATERIAL_QUALITY_BUDGETS: Record<MaterialQualityTier, MaterialQualityBudget> = {
  off: {
    tier: 'off',
    shaderEnabled: false,
    cssBackdropBlurPx: 0,
    renderScale: 0,
    sampleCount: 0,
    maxFps: 0,
    maxContexts: 0,
  },
  low: {
    tier: 'low',
    shaderEnabled: false,
    cssBackdropBlurPx: 10,
    renderScale: 0.5,
    sampleCount: 1,
    maxFps: 30,
    maxContexts: 1,
  },
  balanced: {
    tier: 'balanced',
    shaderEnabled: true,
    cssBackdropBlurPx: 16,
    renderScale: 0.75,
    sampleCount: 5,
    maxFps: 60,
    maxContexts: 1,
  },
  high: {
    tier: 'high',
    shaderEnabled: true,
    cssBackdropBlurPx: 22,
    renderScale: 1,
    sampleCount: 9,
    maxFps: 60,
    maxContexts: 1,
  },
} as const;

export const GLASS_SHADER_PRESETS: Record<ResolvedTheme, GlassShaderUniforms> = {
  light: {
    uBlurRadius: 16,
    uRefractionStrength: 0.016,
    uIOR: 1.28,
    uDistortionStrength: 1.0,
    uGlassDepth: 18,
    uTintRgb: [0.975, 0.984, 0.996],
    uTintOpacity: 0.62,
    uSaturation: 1.22,
    uBrightness: 1.03,
    uContrast: 1.02,
    uSpecularStrength: 0.48,
    uFresnelStrength: 0.55,
    uRoughness: 0.24,
    uEdgeHighlightPx: 1.25,
    uNoiseGrain: 0.01,
    uChromaticAberration: 0.0014,
  },
  dark: {
    uBlurRadius: 18,
    uRefractionStrength: 0.02,
    uIOR: 1.32,
    uDistortionStrength: 1.05,
    uGlassDepth: 20,
    uTintRgb: [0.095, 0.115, 0.155],
    uTintOpacity: 0.58,
    uSaturation: 1.28,
    uBrightness: 0.96,
    uContrast: 1.04,
    uSpecularStrength: 0.36,
    uFresnelStrength: 0.44,
    uRoughness: 0.28,
    uEdgeHighlightPx: 1.1,
    uNoiseGrain: 0.014,
    uChromaticAberration: 0.0016,
  },
} as const;
