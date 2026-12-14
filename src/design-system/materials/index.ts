export {
  useEffectiveMaterialQuality,
  useMaterialPreference,
  useShaderEnabled,
} from './hooks/useMaterialHooks';
export {
  MATERIAL_PRESETS,
  MATERIAL_PRESET_IDS,
  resolveMaterialPreset,
  type MaterialPresetDefinition,
  type MaterialPresetId,
} from './presets/materialPresets';
export {
  getRegisteredMaterialAdapterIds,
  notifyMaterialAdapters,
  registerMaterialAdapter,
  type MaterialAdapterSnapshot,
  type ThirdPartyMaterialAdapter,
} from './providers/materialAdapters';
export { DEFAULT_MATERIAL_RUNTIME_STATE, MaterialContext } from './providers/MaterialContext';
export {
  MaterialContextProvider,
  type MaterialContextProviderProps,
} from './providers/MaterialContextProvider';
export {
  detectMaterialEnvironment,
  detectWebGLSupport,
  resetWebGLSupportCacheForTests,
  resolveEffectiveMaterialConfig,
  resolveMaterialSurfacePlan,
  type MaterialEnvironmentSignals,
  type MaterialFallbackReason,
  type MaterialRenderPath,
  type MaterialResolutionInput,
  type MaterialRuntimeState,
  type MaterialSurfacePlan,
} from './providers/materialContract';
export {
  LIQUID_GLASS_FRAGMENT_SHADER,
  LIQUID_GLASS_VERTEX_SHADER,
} from './shaders/liquidGlassShader';
export {
  GLASS_SHADER_PRESETS,
  GLASS_SHAPES,
  GLASS_SHAPE_INDEX,
  MATERIAL_QUALITY_BUDGETS,
  MATERIAL_QUALITY_MODES,
  MATERIAL_QUALITY_TIERS,
  MATERIAL_SURFACES,
  type GlassShaderUniforms,
  type GlassShape,
  type MaterialQualityBudget,
  type MaterialQualityMode,
  type MaterialQualityTier,
  type MaterialSurface,
} from './tokens/materialTokens';
