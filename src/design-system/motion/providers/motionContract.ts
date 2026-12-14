import type { EffectiveMotionMode, MotionMode } from '../motionTokens';

export type MotionScope = 'essential' | 'decorative' | 'page' | 'data' | 'layout' | 'theme';

export interface MotionResolutionInput {
  readonly motionMode: MotionMode;
  readonly systemReducedMotion: boolean;
  readonly manualReducedMotion: boolean;
  readonly lowPerformanceMode: boolean;
  readonly pageTransitions: boolean;
  readonly dataAnimations: boolean;
  readonly animatedIcons: boolean;
  readonly pauseNonEssentialAnimations: boolean;
  readonly windowVisible: boolean;
}

export interface MotionRuntimeState extends MotionResolutionInput {
  readonly effectiveMode: EffectiveMotionMode;
  readonly reducedMotion: boolean;
}

/**
 * Resolves the authoritative effective motion mode with strict accessibility priority:
 * 1. OS `prefers-reduced-motion` or explicit manual reduced motion NEVER allows `full`
 *    (caps `system` / `full` down to `reduced`, while respecting `off` if explicitly chosen).
 * 2. `lowPerformanceMode` caps `full` down to `reduced`.
 * 3. `system` resolves to `reduced` when OS reduced motion is active, else `full`.
 */
export function resolveEffectiveMotionMode(input: {
  readonly motionMode: MotionMode;
  readonly systemReducedMotion: boolean;
  readonly manualReducedMotion: boolean;
  readonly lowPerformanceMode: boolean;
}): EffectiveMotionMode {
  if (input.motionMode === 'off') {
    return 'off';
  }

  const a11yReduced = input.systemReducedMotion || input.manualReducedMotion;
  if (a11yReduced || input.lowPerformanceMode || input.motionMode === 'reduced') {
    return 'reduced';
  }

  return 'full';
}

export function isMotionScopeEnabled(
  state: MotionRuntimeState,
  scope: MotionScope = 'decorative',
): boolean {
  if (scope === 'essential') {
    // Essential status feedback remains visible statically even when motion is off,
    // and only plays lightweight motion when window is visible and motion is not off/reduced.
    return state.windowVisible && state.effectiveMode === 'full';
  }

  if (!state.windowVisible || state.effectiveMode === 'off') {
    return false;
  }

  if (scope === 'page') {
    return state.pageTransitions;
  }
  if (scope === 'data') {
    return state.dataAnimations;
  }
  if (scope === 'theme') {
    return state.effectiveMode === 'full' && !state.pauseNonEssentialAnimations;
  }
  if (scope === 'layout') {
    return true;
  }

  // `decorative`
  return state.effectiveMode === 'full' && !state.pauseNonEssentialAnimations;
}
