import { createContext } from 'react';
import type { MotionRuntimeState } from './motionContract';

export const DEFAULT_MOTION_RUNTIME_STATE: MotionRuntimeState = {
  motionMode: 'system',
  systemReducedMotion: false,
  manualReducedMotion: false,
  lowPerformanceMode: false,
  pageTransitions: true,
  dataAnimations: true,
  animatedIcons: true,
  pauseNonEssentialAnimations: false,
  windowVisible: true,
  effectiveMode: 'full',
  reducedMotion: false,
};

export const MotionContext = createContext<MotionRuntimeState>(DEFAULT_MOTION_RUNTIME_STATE);
