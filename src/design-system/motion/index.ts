export {
  useAnimationEnabled,
  useMotionPreference,
  useReducedMotion,
  useWindowVisibility,
} from './hooks/useMotionHooks';
export {
  MOTION_DURATION_MS,
  MOTION_EASING,
  MOTION_MODES,
  MOTION_SPRINGS,
  MOTION_TRANSITIONS,
  type EffectiveMotionMode,
  type MotionDurationToken,
  type MotionEasingToken,
  type MotionMode,
  type MotionSemanticKey,
  type MotionSpringSpec,
  type MotionSpringToken,
} from './motionTokens';
export {
  MOTION_PRESETS,
  resolveMotionPreset,
  type MotionPresetName,
  type MotionPresetSpec,
} from './presets/motionPresets';
export {
  getRegisteredMotionAdapterIds,
  notifyMotionAdapters,
  registerMotionAdapter,
  type MotionAdapterSnapshot,
  type ThirdPartyMotionAdapter,
} from './providers/motionAdapters';
export { DEFAULT_MOTION_RUNTIME_STATE, MotionContext } from './providers/MotionContext';
export {
  MotionContextProvider,
  type MotionContextProviderProps,
} from './providers/MotionContextProvider';
export {
  isMotionScopeEnabled,
  resolveEffectiveMotionMode,
  type MotionResolutionInput,
  type MotionRuntimeState,
  type MotionScope,
} from './providers/motionContract';
