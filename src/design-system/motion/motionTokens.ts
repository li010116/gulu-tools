import type { Transition } from 'motion/react';

export const MOTION_MODES = ['system', 'full', 'reduced', 'off'] as const;
export type MotionMode = (typeof MOTION_MODES)[number];
export type EffectiveMotionMode = 'full' | 'reduced' | 'off';

export const MOTION_DURATION_MS = {
  instant: 80,
  fast: 140,
  normal: 200,
  medium: 240,
  slow: 280,
} as const;

export type MotionDurationToken = keyof typeof MOTION_DURATION_MS;

export const MOTION_EASING = {
  linear: [0, 0, 1, 1] as const,
  easeIn: [0.4, 0, 1, 1] as const,
  easeOut: [0, 0, 0.2, 1] as const,
  easeInOut: [0.4, 0, 0.2, 1] as const,
  standard: [0.2, 0, 0, 1] as const,
  emphasized: [0.22, 1, 0.36, 1] as const,
  decelerate: [0, 0, 0, 1] as const,
  accelerate: [0.3, 0, 1, 1] as const,
} as const;

export type MotionEasingToken = keyof typeof MOTION_EASING;

export interface MotionSpringSpec {
  readonly type: 'spring';
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly bounce: number;
  readonly velocity?: number;
}

export const MOTION_SPRINGS = {
  snappy: {
    type: 'spring',
    stiffness: 460,
    damping: 32,
    mass: 0.85,
    bounce: 0.12,
  },
  gentle: {
    type: 'spring',
    stiffness: 320,
    damping: 28,
    mass: 1,
    bounce: 0.1,
  },
  responsive: {
    type: 'spring',
    stiffness: 520,
    damping: 38,
    mass: 0.8,
    bounce: 0.05,
  },
  tactile: {
    type: 'spring',
    stiffness: 440,
    damping: 26,
    mass: 0.9,
    bounce: 0.18,
  },
} as const satisfies Record<string, MotionSpringSpec>;

export type MotionSpringToken = keyof typeof MOTION_SPRINGS;

export const MOTION_TRANSITIONS = {
  // Legacy aliases preserved for TASK-003 compatibility
  micro: {
    duration: MOTION_DURATION_MS.fast / 1000,
    ease: MOTION_EASING.standard,
  },
  panel: {
    duration: MOTION_DURATION_MS.normal / 1000,
    ease: MOTION_EASING.decelerate,
  },
  overlay: {
    duration: MOTION_DURATION_MS.normal / 1000,
    ease: MOTION_EASING.standard,
  },

  // 15 Semantic Motion Presets
  hover: {
    duration: MOTION_DURATION_MS.instant / 1000,
    ease: MOTION_EASING.standard,
  },
  press: {
    duration: MOTION_DURATION_MS.instant / 1000,
    ease: MOTION_EASING.accelerate,
  },
  focus: {
    duration: MOTION_DURATION_MS.instant / 1000,
    ease: MOTION_EASING.easeOut,
  },
  selection: MOTION_SPRINGS.responsive,
  enter: {
    duration: MOTION_DURATION_MS.normal / 1000,
    ease: MOTION_EASING.decelerate,
  },
  exit: {
    duration: MOTION_DURATION_MS.fast / 1000,
    ease: MOTION_EASING.accelerate,
  },
  expand: {
    duration: MOTION_DURATION_MS.normal / 1000,
    ease: MOTION_EASING.emphasized,
  },
  collapse: {
    duration: MOTION_DURATION_MS.fast / 1000,
    ease: MOTION_EASING.accelerate,
  },
  dialog: {
    duration: MOTION_DURATION_MS.normal / 1000,
    ease: MOTION_EASING.emphasized,
  },
  popover: {
    duration: MOTION_DURATION_MS.fast / 1000,
    ease: MOTION_EASING.decelerate,
  },
  tooltip: {
    duration: MOTION_DURATION_MS.instant / 1000,
    ease: MOTION_EASING.easeOut,
  },
  navigation: {
    duration: MOTION_DURATION_MS.normal / 1000,
    ease: MOTION_EASING.standard,
  },
  layout: MOTION_SPRINGS.snappy,
  feedback: {
    duration: MOTION_DURATION_MS.medium / 1000,
    ease: MOTION_EASING.emphasized,
  },
  themeTransition: {
    duration: MOTION_DURATION_MS.slow / 1000,
    ease: MOTION_EASING.emphasized,
  },
} as const satisfies Record<string, Transition>;

export type MotionSemanticKey = keyof typeof MOTION_TRANSITIONS;
