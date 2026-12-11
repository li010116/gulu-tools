export const A11Y_TOKENS = {
  focusRingWidthPx: 2,
  highContrastFocusRingWidthPx: 3,
  focusRingOffsetPx: 1,
  minContrastBody: 4.5,
  minContrastLargeText: 3,
  minContrastUiBorder: 3,
} as const;

export const INTERACTIVE_STATES = [
  'default',
  'hover',
  'pressed',
  'focus',
  'selected',
  'disabled',
  'loading',
  'success',
  'warning',
  'error',
] as const;

export type InteractiveState = (typeof INTERACTIVE_STATES)[number];
