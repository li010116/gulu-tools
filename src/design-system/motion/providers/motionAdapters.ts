import type { EffectiveMotionMode } from '../motionTokens';

/**
 * Runtime snapshot passed to registered motion consumers such as future TASK-010 GLSL Shader
 * renderers, custom canvas animations, or third-party chart/editor transition bridges.
 */
export interface MotionAdapterSnapshot {
  readonly effectiveMode: EffectiveMotionMode;
  readonly reducedMotion: boolean;
  readonly windowVisible: boolean;
  readonly lowPerformanceMode: boolean;
  readonly pauseNonEssentialAnimations: boolean;
  /** True only when shader / heavy GPU animations are permitted to tick. */
  readonly shaderAnimationsEnabled: boolean;
  readonly revision: number;
}

export interface ThirdPartyMotionAdapter {
  readonly id: string;
  readonly onMotionChange: (snapshot: MotionAdapterSnapshot) => void;
}

const registeredMotionAdapters = new Map<string, ThirdPartyMotionAdapter>();

export function registerMotionAdapter(adapter: ThirdPartyMotionAdapter): () => void {
  registeredMotionAdapters.set(adapter.id, adapter);
  return () => {
    const existing = registeredMotionAdapters.get(adapter.id);
    if (existing === adapter) {
      registeredMotionAdapters.delete(adapter.id);
    }
  };
}

export function notifyMotionAdapters(snapshot: MotionAdapterSnapshot): void {
  for (const adapter of registeredMotionAdapters.values()) {
    try {
      adapter.onMotionChange(snapshot);
    } catch {
      // Isolate third-party adapter failures so global motion updates never break UI.
    }
  }
}

export function getRegisteredMotionAdapterIds(): readonly string[] {
  return Array.from(registeredMotionAdapters.keys());
}
