import type { TargetAndTransition, Transition } from 'motion/react';
import {
  MOTION_DURATION_MS,
  MOTION_EASING,
  MOTION_TRANSITIONS,
  type EffectiveMotionMode,
} from '../motionTokens';

export type MotionPresetName =
  | 'fade'
  | 'page'
  | 'panelExpand'
  | 'listItem'
  | 'dialogSurface'
  | 'popoverSurface'
  | 'feedbackPulse';

export interface MotionPresetSpec {
  readonly initial: TargetAndTransition;
  readonly animate: TargetAndTransition;
  readonly exit: TargetAndTransition;
  readonly transition: Transition;
  readonly exitTransition: Transition;
}

const INSTANT_TRANSITION: Transition = { duration: 0 };

const REDUCED_FADE_TRANSITION: Transition = {
  duration: MOTION_DURATION_MS.fast / 1000,
  ease: MOTION_EASING.standard,
};

export const MOTION_PRESETS: Record<MotionPresetName, MotionPresetSpec> = {
  fade: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: MOTION_TRANSITIONS.enter,
    exitTransition: MOTION_TRANSITIONS.exit,
  },
  page: {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -4 },
    transition: MOTION_TRANSITIONS.navigation,
    exitTransition: MOTION_TRANSITIONS.exit,
  },
  panelExpand: {
    initial: { opacity: 0, height: 0 },
    animate: { opacity: 1, height: 'auto' },
    exit: { opacity: 0, height: 0 },
    transition: MOTION_TRANSITIONS.expand,
    exitTransition: MOTION_TRANSITIONS.collapse,
  },
  listItem: {
    initial: { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -2 },
    transition: MOTION_TRANSITIONS.enter,
    exitTransition: MOTION_TRANSITIONS.exit,
  },
  dialogSurface: {
    initial: { opacity: 0, scale: 0.97 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.98 },
    transition: MOTION_TRANSITIONS.dialog,
    exitTransition: MOTION_TRANSITIONS.exit,
  },
  popoverSurface: {
    initial: { opacity: 0, scale: 0.98 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.98 },
    transition: MOTION_TRANSITIONS.popover,
    exitTransition: MOTION_TRANSITIONS.exit,
  },
  feedbackPulse: {
    initial: { opacity: 0.85, scale: 0.98 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0 },
    transition: MOTION_TRANSITIONS.feedback,
    exitTransition: MOTION_TRANSITIONS.exit,
  },
};

/**
 * Resolves a semantic motion preset under the active `EffectiveMotionMode`:
 * - `full`: full calibrated transform + opacity + spring
 * - `reduced`: opacity-only short fade (strips translation/scale)
 * - `off`: zero-duration instant state swap
 */
export function resolveMotionPreset(
  preset: MotionPresetName,
  effectiveMode: EffectiveMotionMode,
): MotionPresetSpec {
  const base = MOTION_PRESETS[preset];
  if (effectiveMode === 'off') {
    return {
      initial: { opacity: 1 },
      animate: { opacity: 1 },
      exit: { opacity: 1 },
      transition: INSTANT_TRANSITION,
      exitTransition: INSTANT_TRANSITION,
    };
  }
  if (effectiveMode === 'reduced') {
    return {
      initial: preset === 'panelExpand' ? { opacity: 0, height: 0 } : { opacity: 0 },
      animate: preset === 'panelExpand' ? { opacity: 1, height: 'auto' } : { opacity: 1 },
      exit: preset === 'panelExpand' ? { opacity: 0, height: 0 } : { opacity: 0 },
      transition: REDUCED_FADE_TRANSITION,
      exitTransition: REDUCED_FADE_TRANSITION,
    };
  }
  return base;
}
