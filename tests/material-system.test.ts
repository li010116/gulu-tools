import { beforeEach, describe, expect, it } from 'vitest';
import {
  GLASS_SHADER_PRESETS,
  GLASS_SHAPES,
  GLASS_SHAPE_INDEX,
  LIQUID_GLASS_FRAGMENT_SHADER,
  LIQUID_GLASS_VERTEX_SHADER,
  MATERIAL_PRESETS,
  MATERIAL_PRESET_IDS,
  MATERIAL_QUALITY_BUDGETS,
  MATERIAL_QUALITY_MODES,
  getRegisteredMaterialAdapterIds,
  notifyMaterialAdapters,
  registerMaterialAdapter,
  resetWebGLSupportCacheForTests,
  resolveEffectiveMaterialConfig,
  resolveMaterialPreset,
  resolveMaterialSurfacePlan,
  type MaterialResolutionInput,
} from '@/design-system/materials';
import { sharedWebGLGlassEngine } from '@/shared/rendering';
import { DEFAULT_EFFECTS_PREFERENCES, EFFECTS_MIRROR_STORAGE_KEY, useEffectsStore } from '@/stores';

function baseMaterialInput(
  overrides: Partial<MaterialResolutionInput> = {},
): MaterialResolutionInput {
  return {
    qualityMode: 'auto',
    glassMaterials: true,
    shaderEffects: true,
    dynamicMaterialLighting: true,
    lowPerformanceMode: false,
    highContrast: false,
    forcedColors: false,
    reducedMotion: false,
    windowVisible: true,
    pauseNonEssentialAnimations: false,
    environment: {
      webglSupported: true,
      webglContextLost: false,
      prefersReducedTransparency: false,
      hardwareConcurrency: 8,
    },
    ...overrides,
  };
}

describe('Material Presets, Uniforms & Shaders (TASK-010)', () => {
  it('defines all 8 presets, 4 shapes, 5 quality modes, and valid GLSL sources', () => {
    expect(MATERIAL_QUALITY_MODES).toEqual(['auto', 'high', 'balanced', 'low', 'off']);
    expect(GLASS_SHAPES).toEqual(['rect', 'rounded-rect', 'capsule', 'circle']);
    expect(GLASS_SHAPE_INDEX.circle).toBe(3);

    for (const presetId of MATERIAL_PRESET_IDS) {
      const lightPreset = resolveMaterialPreset(presetId, 'light');
      const darkPreset = resolveMaterialPreset(presetId, 'dark');
      expect(MATERIAL_PRESETS[presetId]).toBeDefined();
      expect(lightPreset.activeUniforms.uIOR).toBeGreaterThanOrEqual(1);
      expect(darkPreset.activeUniforms.uTintRgb).toHaveLength(3);
    }

    expect(GLASS_SHADER_PRESETS.light.uTintOpacity).toBeGreaterThan(0.4);
    expect(GLASS_SHADER_PRESETS.dark.uTintOpacity).toBeGreaterThan(0.4);
    expect(MATERIAL_QUALITY_BUDGETS.high.sampleCount).toBeGreaterThan(
      MATERIAL_QUALITY_BUDGETS.balanced.sampleCount,
    );

    expect(LIQUID_GLASS_VERTEX_SHADER).toContain('aPosition');
    expect(LIQUID_GLASS_FRAGMENT_SHADER).toContain('uRefractionStrength');
    expect(LIQUID_GLASS_FRAGMENT_SHADER).toContain('uChromaticAberration');
    expect(LIQUID_GLASS_FRAGMENT_SHADER).toContain('uFresnelStrength');
    expect(LIQUID_GLASS_FRAGMENT_SHADER).toContain('evaluateShapeSdf');
  });
});

describe('Material Quality Resolution & Fallback Cascade', () => {
  it('enforces High Contrast, Forced Colors, Reduced Transparency, and Low Performance boundaries', () => {
    const autoHealthy = resolveEffectiveMaterialConfig(baseMaterialInput());
    expect(autoHealthy.effectiveQuality).toBe('balanced');
    expect(autoHealthy.shaderAllowed).toBe(true);
    expect(autoHealthy.dynamicLightingEnabled).toBe(true);
    expect(autoHealthy.fallbackReason).toBe('none');

    const autoLowCore = resolveEffectiveMaterialConfig(
      baseMaterialInput({
        environment: {
          webglSupported: true,
          webglContextLost: false,
          prefersReducedTransparency: false,
          hardwareConcurrency: 2,
        },
      }),
    );
    expect(autoLowCore.effectiveQuality).toBe('low');
    expect(autoLowCore.shaderAllowed).toBe(false);

    const highContrast = resolveEffectiveMaterialConfig(
      baseMaterialInput({ qualityMode: 'high', highContrast: true }),
    );
    expect(highContrast.effectiveQuality).toBe('off');
    expect(highContrast.shaderAllowed).toBe(false);
    expect(highContrast.fallbackReason).toBe('high-contrast');

    const forcedColors = resolveEffectiveMaterialConfig(
      baseMaterialInput({ qualityMode: 'high', forcedColors: true }),
    );
    expect(forcedColors.effectiveQuality).toBe('off');
    expect(forcedColors.fallbackReason).toBe('forced-colors');

    const reducedTransparency = resolveEffectiveMaterialConfig(
      baseMaterialInput({
        qualityMode: 'high',
        environment: {
          webglSupported: true,
          webglContextLost: false,
          prefersReducedTransparency: true,
          hardwareConcurrency: 8,
        },
      }),
    );
    expect(reducedTransparency.effectiveQuality).toBe('off');
    expect(reducedTransparency.fallbackReason).toBe('reduced-transparency');

    const lowPerf = resolveEffectiveMaterialConfig(
      baseMaterialInput({ qualityMode: 'high', lowPerformanceMode: true }),
    );
    expect(lowPerf.effectiveQuality).toBe('low');
    expect(lowPerf.shaderAllowed).toBe(false);
    expect(lowPerf.fallbackReason).toBe('low-performance-mode');

    const reducedMotion = resolveEffectiveMaterialConfig(
      baseMaterialInput({ qualityMode: 'high', reducedMotion: true }),
    );
    expect(reducedMotion.dynamicLightingEnabled).toBe(false);
  });

  it('cascades cleanly from GLSL Liquid Glass -> CSS Glass -> Solid fallback', () => {
    const healthyRuntime = resolveEffectiveMaterialConfig(
      baseMaterialInput({ qualityMode: 'high' }),
    );
    const shaderPlan = resolveMaterialSurfacePlan(
      'liquid-glass',
      { ...healthyRuntime, highContrast: false, forcedColors: false, lowPerformanceMode: false },
      true,
    );
    expect(shaderPlan.renderPath).toBe('shader');
    expect(shaderPlan.fallbackReason).toBe('none');

    const noBackdropPlan = resolveMaterialSurfacePlan(
      'liquid-glass',
      { ...healthyRuntime, highContrast: false, forcedColors: false, lowPerformanceMode: false },
      false,
    );
    expect(noBackdropPlan.renderPath).toBe('css-glass');
    expect(noBackdropPlan.resolvedPresetId).toBe('frosted');
    expect(noBackdropPlan.fallbackReason).toBe('no-backdrop-texture');

    const webglLostRuntime = resolveEffectiveMaterialConfig(
      baseMaterialInput({
        qualityMode: 'high',
        environment: {
          webglSupported: true,
          webglContextLost: true,
          prefersReducedTransparency: false,
          hardwareConcurrency: 8,
        },
      }),
    );
    const lostPlan = resolveMaterialSurfacePlan(
      'liquid-glass',
      {
        ...webglLostRuntime,
        highContrast: false,
        forcedColors: false,
        lowPerformanceMode: false,
      },
      true,
    );
    expect(lostPlan.renderPath).toBe('css-glass');
    expect(lostPlan.fallbackReason).toBe('webgl-context-lost');

    const offRuntime = resolveEffectiveMaterialConfig(baseMaterialInput({ glassMaterials: false }));
    const solidPlan = resolveMaterialSurfacePlan(
      'liquid-glass',
      { ...offRuntime, highContrast: false, forcedColors: false, lowPerformanceMode: false },
      true,
    );
    expect(solidPlan.renderPath).toBe('solid');
    expect(solidPlan.resolvedPresetId).toBe('solid');
    expect(solidPlan.fallbackReason).toBe('glass-disabled');
  });
});

describe('Material Adapters, Engine Telemetry & Persisted Store Sync', () => {
  beforeEach(() => {
    resetWebGLSupportCacheForTests(true);
    sharedWebGLGlassEngine.setSimulatedFailure(false);
    sharedWebGLGlassEngine.setGlobalPaused(false);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(EFFECTS_MIRROR_STORAGE_KEY);
    }
    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.materialQuality;
      delete document.documentElement.dataset.materialPreference;
      delete document.documentElement.dataset.shaderEffects;
    }
    useEffectsStore.setState({
      ...DEFAULT_EFFECTS_PREFERENCES,
      windowVisible: true,
      revision: 0,
      initialized: false,
      lastError: null,
    });
  });

  it('isolates adapter failures and tracks WebGL engine pause/failure telemetry', () => {
    const received: string[] = [];
    const unsubGood = registerMaterialAdapter({
      id: 'mat-good',
      onMaterialChange: (snap) => received.push(snap.effectiveQuality),
    });
    const unsubBad = registerMaterialAdapter({
      id: 'mat-bad',
      onMaterialChange: () => {
        throw new Error('adapter failure');
      },
    });

    expect(getRegisteredMaterialAdapterIds()).toContain('mat-good');
    notifyMaterialAdapters({
      effectiveQuality: 'balanced',
      shaderAllowed: true,
      dynamicLightingEnabled: true,
      windowVisible: true,
      fallbackReason: 'none',
      revision: 4,
    });
    expect(received).toEqual(['balanced']);

    unsubGood();
    unsubBad();

    sharedWebGLGlassEngine.setGlobalPaused(true);
    expect(sharedWebGLGlassEngine.getTelemetry().paused).toBe(true);

    sharedWebGLGlassEngine.setSimulatedFailure(true);
    const failedSnap = sharedWebGLGlassEngine.getTelemetry();
    expect(failedSnap.simulatedFailure).toBe(true);
    expect(failedSnap.webglSupported).toBe(false);

    sharedWebGLGlassEngine.dispose();
    expect(sharedWebGLGlassEngine.getTelemetry().activeContextCount).toBe(0);
  });

  it('persists, applies DOM material attributes, guards stale revisions, and resets', async () => {
    await useEffectsStore.getState().updateEffects({
      materialQuality: 'low',
      shaderEffects: false,
      glassMaterials: true,
      dynamicMaterialLighting: false,
    });

    const state = useEffectsStore.getState();
    expect(state.materialQuality).toBe('low');
    expect(state.shaderEffects).toBe(false);
    expect(state.dynamicMaterialLighting).toBe(false);
    expect(state.revision).toBe(1);

    if (typeof document !== 'undefined') {
      expect(document.documentElement.dataset.materialPreference).toBe('low');
      expect(document.documentElement.dataset.materialQuality).toBe('low');
      expect(document.documentElement.dataset.shaderEffects).toBe('false');
    }

    // Stale revision must be ignored
    useEffectsStore.getState().applyRemoteEffectsState({
      ...DEFAULT_EFFECTS_PREFERENCES,
      materialQuality: 'high',
      revision: 1,
    });
    expect(useEffectsStore.getState().materialQuality).toBe('low');

    // Newer revision applies cleanly
    useEffectsStore.getState().applyRemoteEffectsState({
      ...DEFAULT_EFFECTS_PREFERENCES,
      materialQuality: 'off',
      glassMaterials: false,
      revision: 3,
    });
    expect(useEffectsStore.getState().materialQuality).toBe('off');
    expect(useEffectsStore.getState().glassMaterials).toBe(false);

    await useEffectsStore.getState().resetEffects();
    expect(useEffectsStore.getState().materialQuality).toBe('auto');
    expect(useEffectsStore.getState().glassMaterials).toBe(true);
    expect(useEffectsStore.getState().shaderEffects).toBe(true);
    expect(useEffectsStore.getState().dynamicMaterialLighting).toBe(true);
  });
});
