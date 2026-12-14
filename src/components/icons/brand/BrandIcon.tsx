'use client';

import type { ReactElement } from 'react';
import { resolveIconSizePx } from '@/design-system/tokens';
import { cn } from '@/shared/utils/cn';
import { useIconConfig } from '../IconConfigContext';
import type { BrandIconName, IconSizeInput } from '../types';
import { BRAND_ICON_SPECS } from './brandData';

export interface BrandIconProps {
  readonly brand: BrandIconName;
  readonly size?: IconSizeInput;
  /** Keep official brand hue (automatically overridden to currentColor in forced-colors/high-contrast). */
  readonly preserveColor?: boolean;
  readonly label?: string;
  readonly className?: string;
}

/**
 * Third-party & developer platform brand icon preserving authentic geometry.
 */
export function BrandIcon({
  brand,
  size = 'lg',
  preserveColor = false,
  label,
  className,
}: BrandIconProps): ReactElement {
  const config = useIconConfig();
  const spec = BRAND_ICON_SPECS[brand];
  const px = size === 'density' ? 18 : resolveIconSizePx(size);

  const useBrandColor =
    preserveColor &&
    !config.forcedColors &&
    !(config.resolvedTheme === 'dark' && brand === 'github');

  return (
    <svg
      aria-hidden={label ? undefined : true}
      aria-label={label || undefined}
      className={cn('inline-block shrink-0 align-middle', className)}
      data-brand={brand}
      data-slot="brand-icon"
      fill={spec.strokeOnly ? 'none' : useBrandColor ? spec.brandColor : 'currentColor'}
      height={px}
      role={label ? 'img' : undefined}
      stroke={spec.strokeOnly ? (useBrandColor ? spec.brandColor : 'currentColor') : undefined}
      strokeLinecap={spec.strokeOnly ? 'round' : undefined}
      strokeLinejoin={spec.strokeOnly ? 'round' : undefined}
      strokeWidth={spec.strokeOnly ? 1.8 : undefined}
      viewBox="0 0 24 24"
      width={px}
    >
      {spec.paths.map((d, index) => (
        <path d={d} key={`${brand}-${String(index)}`} />
      ))}
    </svg>
  );
}
