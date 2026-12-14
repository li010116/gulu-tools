import { createContext } from 'react';
import { MATERIAL_QUALITY_BUDGETS } from '../tokens/materialTokens';
import type { MaterialRuntimeState } from './materialContract';

export const DEFAULT_MATERIAL_RUNTIME_STATE: MaterialRuntimeState = {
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
    webglSupported: false,
    webglContextLost: false,
    prefersReducedTransparency: false,
    hardwareConcurrency: 4,
  },
  effectiveQuality: 'low',
  budget: MATERIAL_QUALITY_BUDGETS.low,
  shaderAllowed: false,
  dynamicLightingEnabled: false,
  fallbackReason: 'webgl-unavailable',
};

export const MaterialContext = createContext<MaterialRuntimeState>(DEFAULT_MATERIAL_RUNTIME_STATE);
