import { useContext } from 'react';
import { MotionContext } from '../providers/MotionContext';
import {
  isMotionScopeEnabled,
  type MotionRuntimeState,
  type MotionScope,
} from '../providers/motionContract';

/**
 * Returns the full global Motion runtime preferences and resolved mode.
 */
export function useMotionPreference(): MotionRuntimeState {
  return useContext(MotionContext);
}

/**
 * Returns true whenever OS accessibility or user settings reduce/disable motion.
 */
export function useReducedMotion(): boolean {
  const ctx = useContext(MotionContext);
  return ctx.reducedMotion || ctx.effectiveMode !== 'full';
}

/**
 * Returns live window visibility (`document.visibilityState !== 'hidden'`).
 */
export function useWindowVisibility(): boolean {
  return useContext(MotionContext).windowVisible;
}

/**
 * Evaluates whether animations in the requested semantic scope should currently execute.
 */
export function useAnimationEnabled(scope: MotionScope = 'decorative'): boolean {
  const ctx = useContext(MotionContext);
  return isMotionScopeEnabled(ctx, scope);
}
