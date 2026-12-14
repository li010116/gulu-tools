import type { ResolvedTheme } from '@/design-system/themes';
import {
  GLASS_SHADER_PRESETS,
  type GlassShaderUniforms,
  type GlassShape,
  type MaterialSurface,
} from '../tokens/materialTokens';

export const MATERIAL_PRESET_IDS = [
  'solid',
  'frosted',
  'acrylic',
  'liquid-glass',
  'subtle-glass',
  'floating-glass',
  'high-contrast',
  'performance-fallback',
] as const;
export type MaterialPresetId = (typeof MATERIAL_PRESET_IDS)[number];

export interface MaterialPresetDefinition {
  readonly id: MaterialPresetId;
  readonly surface: MaterialSurface;
  readonly cssClassName: string;
  readonly supportsShaderRefraction: boolean;
  readonly defaultShape: GlassShape;
  readonly defaultRadiusPx: number;
  readonly borderWidthPx: number;
  readonly edgeSoftnessPx: number;
  readonly cssFallbackId: MaterialPresetId;
  readonly opaqueFallbackId: MaterialPresetId;
  readonly uniforms: Record<ResolvedTheme, GlassShaderUniforms>;
}

const SOLID_UNIFORMS: Record<ResolvedTheme, GlassShaderUniforms> = {
  light: {
    ...GLASS_SHADER_PRESETS.light,
    uBlurRadius: 0,
    uRefractionStrength: 0,
    uIOR: 1.0,
    uDistortionStrength: 0,
    uGlassDepth: 0,
    uTintOpacity: 1.0,
    uSaturation: 1.0,
    uBrightness: 1.0,
    uContrast: 1.0,
    uSpecularStrength: 0,
    uFresnelStrength: 0,
    uNoiseGrain: 0,
    uChromaticAberration: 0,
  },
  dark: {
    ...GLASS_SHADER_PRESETS.dark,
    uBlurRadius: 0,
    uRefractionStrength: 0,
    uIOR: 1.0,
    uDistortionStrength: 0,
    uGlassDepth: 0,
    uTintOpacity: 1.0,
    uSaturation: 1.0,
    uBrightness: 1.0,
    uContrast: 1.0,
    uSpecularStrength: 0,
    uFresnelStrength: 0,
    uNoiseGrain: 0,
    uChromaticAberration: 0,
  },
};

export const MATERIAL_PRESETS: Record<MaterialPresetId, MaterialPresetDefinition> = {
  solid: {
    id: 'solid',
    surface: 'solid',
    cssClassName: 'dt-material-solid',
    supportsShaderRefraction: false,
    defaultShape: 'rounded-rect',
    defaultRadiusPx: 8,
    borderWidthPx: 1,
    edgeSoftnessPx: 1,
    cssFallbackId: 'solid',
    opaqueFallbackId: 'solid',
    uniforms: SOLID_UNIFORMS,
  },
  frosted: {
    id: 'frosted',
    surface: 'frosted',
    cssClassName: 'dt-material-frosted',
    supportsShaderRefraction: false,
    defaultShape: 'rounded-rect',
    defaultRadiusPx: 10,
    borderWidthPx: 1,
    edgeSoftnessPx: 1,
    cssFallbackId: 'frosted',
    opaqueFallbackId: 'solid',
    uniforms: {
      light: {
        ...GLASS_SHADER_PRESETS.light,
        uBlurRadius: 14,
        uRefractionStrength: 0.004,
        uDistortionStrength: 0.35,
        uTintOpacity: 0.72,
        uChromaticAberration: 0,
        uFresnelStrength: 0.25,
      },
      dark: {
        ...GLASS_SHADER_PRESETS.dark,
        uBlurRadius: 14,
        uRefractionStrength: 0.005,
        uDistortionStrength: 0.35,
        uTintOpacity: 0.68,
        uChromaticAberration: 0,
        uFresnelStrength: 0.22,
      },
    },
  },
  acrylic: {
    id: 'acrylic',
    surface: 'acrylic',
    cssClassName: 'dt-material-acrylic dt-acrylic-noise',
    supportsShaderRefraction: false,
    defaultShape: 'rounded-rect',
    defaultRadiusPx: 10,
    borderWidthPx: 1,
    edgeSoftnessPx: 1,
    cssFallbackId: 'acrylic',
    opaqueFallbackId: 'solid',
    uniforms: {
      light: {
        ...GLASS_SHADER_PRESETS.light,
        uBlurRadius: 16,
        uRefractionStrength: 0.005,
        uTintOpacity: 0.78,
        uNoiseGrain: 0.018,
        uChromaticAberration: 0,
      },
      dark: {
        ...GLASS_SHADER_PRESETS.dark,
        uBlurRadius: 16,
        uRefractionStrength: 0.006,
        uTintOpacity: 0.74,
        uNoiseGrain: 0.022,
        uChromaticAberration: 0,
      },
    },
  },
  'liquid-glass': {
    id: 'liquid-glass',
    surface: 'liquid-glass',
    cssClassName: 'dt-material-glass',
    supportsShaderRefraction: true,
    defaultShape: 'rounded-rect',
    defaultRadiusPx: 12,
    borderWidthPx: 1.25,
    edgeSoftnessPx: 1.25,
    cssFallbackId: 'frosted',
    opaqueFallbackId: 'solid',
    uniforms: GLASS_SHADER_PRESETS,
  },
  'subtle-glass': {
    id: 'subtle-glass',
    surface: 'frosted',
    cssClassName: 'dt-material-subtle-glass',
    supportsShaderRefraction: true,
    defaultShape: 'capsule',
    defaultRadiusPx: 999,
    borderWidthPx: 1,
    edgeSoftnessPx: 1,
    cssFallbackId: 'subtle-glass',
    opaqueFallbackId: 'solid',
    uniforms: {
      light: {
        ...GLASS_SHADER_PRESETS.light,
        uBlurRadius: 10,
        uRefractionStrength: 0.01,
        uGlassDepth: 12,
        uTintOpacity: 0.54,
        uSpecularStrength: 0.3,
        uFresnelStrength: 0.35,
        uChromaticAberration: 0.0008,
      },
      dark: {
        ...GLASS_SHADER_PRESETS.dark,
        uBlurRadius: 12,
        uRefractionStrength: 0.012,
        uGlassDepth: 14,
        uTintOpacity: 0.5,
        uSpecularStrength: 0.26,
        uFresnelStrength: 0.3,
        uChromaticAberration: 0.0009,
      },
    },
  },
  'floating-glass': {
    id: 'floating-glass',
    surface: 'liquid-glass',
    cssClassName: 'dt-material-floating-glass',
    supportsShaderRefraction: true,
    defaultShape: 'capsule',
    defaultRadiusPx: 14,
    borderWidthPx: 1.25,
    edgeSoftnessPx: 1.25,
    cssFallbackId: 'acrylic',
    opaqueFallbackId: 'solid',
    uniforms: {
      light: {
        ...GLASS_SHADER_PRESETS.light,
        uBlurRadius: 18,
        uRefractionStrength: 0.014,
        uGlassDepth: 16,
        uTintOpacity: 0.72,
        uSpecularStrength: 0.52,
        uFresnelStrength: 0.58,
        uChromaticAberration: 0.0012,
      },
      dark: {
        ...GLASS_SHADER_PRESETS.dark,
        uBlurRadius: 20,
        uRefractionStrength: 0.016,
        uGlassDepth: 18,
        uTintOpacity: 0.7,
        uSpecularStrength: 0.4,
        uFresnelStrength: 0.48,
        uChromaticAberration: 0.0014,
      },
    },
  },
  'high-contrast': {
    id: 'high-contrast',
    surface: 'solid',
    cssClassName: 'dt-material-high-contrast',
    supportsShaderRefraction: false,
    defaultShape: 'rounded-rect',
    defaultRadiusPx: 8,
    borderWidthPx: 1.5,
    edgeSoftnessPx: 0.75,
    cssFallbackId: 'high-contrast',
    opaqueFallbackId: 'high-contrast',
    uniforms: SOLID_UNIFORMS,
  },
  'performance-fallback': {
    id: 'performance-fallback',
    surface: 'solid',
    cssClassName: 'dt-material-solid',
    supportsShaderRefraction: false,
    defaultShape: 'rounded-rect',
    defaultRadiusPx: 8,
    borderWidthPx: 1,
    edgeSoftnessPx: 1,
    cssFallbackId: 'performance-fallback',
    opaqueFallbackId: 'performance-fallback',
    uniforms: SOLID_UNIFORMS,
  },
};

export function resolveMaterialPreset(
  presetId: MaterialPresetId,
  theme: ResolvedTheme,
): MaterialPresetDefinition & { readonly activeUniforms: GlassShaderUniforms } {
  const preset = MATERIAL_PRESETS[presetId] ?? MATERIAL_PRESETS.solid;
  return {
    ...preset,
    activeUniforms: preset.uniforms[theme],
  };
}
