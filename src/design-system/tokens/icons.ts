import type { DensityMode } from '@/design-system/density';

export const ICON_SIZES = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 24,
  '2xl': 32,
  '3xl': 40,
} as const;

export type IconSizeToken = keyof typeof ICON_SIZES;

export const ICON_STROKE = {
  dense: 1.6,
  default: 1.75,
  emphasized: 2,
} as const;

export type IconStrokeToken = keyof typeof ICON_STROKE;

/** Minimum pixel size for multi-layer SVG glass icons; smaller sizes automatically simplify. */
export const ICON_GLASS_MIN_FULL_SIZE = 20;

export const ICON_DENSITY_DEFAULT_PX: Record<DensityMode, number> = {
  compact: 14,
  standard: 16,
  comfortable: 18,
};

export function resolveIconSizePx(size: IconSizeToken | number | undefined): number {
  if (typeof size === 'number' && Number.isFinite(size) && size > 0) {
    return size;
  }
  if (typeof size === 'string' && size in ICON_SIZES) {
    return ICON_SIZES[size as IconSizeToken];
  }
  return ICON_SIZES.md;
}
