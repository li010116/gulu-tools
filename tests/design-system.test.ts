import { describe, expect, it } from 'vitest';
import {
  COLOR_GROUPS,
  DENSITY_MODES,
  DENSITY_SPECS,
  ELEVATION_LEVELS,
  GLASS_SHADER_PRESETS,
  ICON_SIZES,
  MATERIAL_QUALITY_BUDGETS,
  MATERIAL_QUALITY_TIERS,
  RADIUS_SCALE,
  SPACING_SCALE,
  TYPOGRAPHY_SCALE,
  Z_INDEX_SCALE,
} from '@/design-system';

describe('Design System token invariants', () => {
  it('defines complete density specs for compact, standard, and comfortable modes', () => {
    expect(DENSITY_MODES).toEqual(['compact', 'standard', 'comfortable']);

    const compactRow = Number.parseInt(DENSITY_SPECS.compact.tableRowHeight, 10);
    const standardRow = Number.parseInt(DENSITY_SPECS.standard.tableRowHeight, 10);
    const comfortableRow = Number.parseInt(DENSITY_SPECS.comfortable.tableRowHeight, 10);

    expect(compactRow).toBeLessThan(standardRow);
    expect(standardRow).toBeLessThan(comfortableRow);
  });

  it('provides strictly ordered z-index layers and 5 elevation levels', () => {
    const layers = Object.values(Z_INDEX_SCALE);
    for (let i = 1; i < layers.length; i += 1) {
      const prev = layers[i - 1];
      const curr = layers[i];
      expect(prev !== undefined && curr !== undefined && curr > prev).toBe(true);
    }

    expect(ELEVATION_LEVELS.map((l) => l.level)).toEqual([0, 1, 2, 3, 4]);
  });

  it('reserves valid GLSL shader presets for light and dark themes and disables GPU shader on off/low tiers', () => {
    for (const theme of ['light', 'dark'] as const) {
      const preset = GLASS_SHADER_PRESETS[theme];
      expect(preset.uBlurRadius).toBeGreaterThan(0);
      expect(preset.uIOR).toBeGreaterThan(1);
      expect(preset.uTintOpacity).toBeGreaterThan(0.5);
      expect(preset.uTintOpacity).toBeLessThanOrEqual(1);
    }

    expect(MATERIAL_QUALITY_TIERS).toEqual(['off', 'low', 'balanced', 'high']);
    expect(MATERIAL_QUALITY_BUDGETS.off.shaderEnabled).toBe(false);
    expect(MATERIAL_QUALITY_BUDGETS.off.cssBackdropBlurPx).toBe(0);
    expect(MATERIAL_QUALITY_BUDGETS.low.shaderEnabled).toBe(false);
    expect(MATERIAL_QUALITY_BUDGETS.balanced.shaderEnabled).toBe(true);
  });

  it('maintains non-empty color, typography, spacing, radius, and icon scales', () => {
    expect(COLOR_GROUPS.length).toBeGreaterThanOrEqual(5);
    expect(TYPOGRAPHY_SCALE.length).toBeGreaterThanOrEqual(7);
    expect(SPACING_SCALE.length).toBeGreaterThanOrEqual(10);
    expect(RADIUS_SCALE.length).toBe(6);
    expect(ICON_SIZES.xs).toBeLessThan(ICON_SIZES.xl);
  });
});
