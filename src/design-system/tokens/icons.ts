export const ICON_SIZES = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 24,
} as const;

export type IconSizeToken = keyof typeof ICON_SIZES;

export const ICON_STROKE = {
  default: 1.75,
  dense: 1.6,
  emphasized: 2,
} as const;
