export const MOTION_DURATION_MS = {
  instant: 80,
  fast: 140,
  normal: 200,
  slow: 280,
} as const;

export const MOTION_EASING = {
  standard: [0.2, 0, 0, 1] as const,
  decelerate: [0, 0, 0, 1] as const,
  accelerate: [0.3, 0, 1, 1] as const,
} as const;

export const MOTION_TRANSITIONS = {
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
} as const;
