import { useContext } from 'react';
import { MaterialContext } from '../providers/MaterialContext';
import type { MaterialRuntimeState } from '../providers/materialContract';
import type { MaterialQualityTier } from '../tokens/materialTokens';

export function useMaterialPreference(): MaterialRuntimeState {
  return useContext(MaterialContext);
}

export function useEffectiveMaterialQuality(): MaterialQualityTier {
  return useContext(MaterialContext).effectiveQuality;
}

export function useShaderEnabled(): boolean {
  const ctx = useContext(MaterialContext);
  return ctx.shaderAllowed && ctx.windowVisible;
}
