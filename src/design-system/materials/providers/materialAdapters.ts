import type { MaterialQualityTier } from '../tokens/materialTokens';
import type { MaterialFallbackReason } from './materialContract';

export interface MaterialAdapterSnapshot {
  readonly effectiveQuality: MaterialQualityTier;
  readonly shaderAllowed: boolean;
  readonly dynamicLightingEnabled: boolean;
  readonly windowVisible: boolean;
  readonly fallbackReason: MaterialFallbackReason;
  readonly revision: number;
}

export interface ThirdPartyMaterialAdapter {
  readonly id: string;
  readonly onMaterialChange: (snapshot: MaterialAdapterSnapshot) => void;
}

const registeredMaterialAdapters = new Map<string, ThirdPartyMaterialAdapter>();

export function registerMaterialAdapter(adapter: ThirdPartyMaterialAdapter): () => void {
  registeredMaterialAdapters.set(adapter.id, adapter);
  return () => {
    const existing = registeredMaterialAdapters.get(adapter.id);
    if (existing === adapter) {
      registeredMaterialAdapters.delete(adapter.id);
    }
  };
}

export function notifyMaterialAdapters(snapshot: MaterialAdapterSnapshot): void {
  for (const adapter of registeredMaterialAdapters.values()) {
    try {
      adapter.onMaterialChange(snapshot);
    } catch {
      // Isolate third-party adapter failures so global material updates never crash UI.
    }
  }
}

export function getRegisteredMaterialAdapterIds(): readonly string[] {
  return Array.from(registeredMaterialAdapters.keys());
}
