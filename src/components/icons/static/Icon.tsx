'use client';

import type { LucideIcon, LucideProps } from 'lucide-react';
import type { ComponentType, CSSProperties, ReactElement } from 'react';
import { ICON_STROKE, resolveIconSizePx } from '@/design-system/tokens';
import { cn } from '@/shared/utils/cn';
import type { StaticIconBaseProps } from '../types';
import { ICON_TONE_CLASSES } from './tones';

export interface IconProps
  extends
    StaticIconBaseProps,
    Omit<LucideProps, 'size' | 'stroke' | 'strokeWidth' | 'color' | 'children' | 'className'> {
  /** Lucide icon component or custom SVG component accepting LucideProps. */
  readonly icon: LucideIcon | ComponentType<LucideProps>;
}

/**
 * Unified static icon wrapper preserving tree-shaking, Design Token sizes,
 * semantic tone inheritance, high-contrast compatibility, and ARIA accessibility.
 */
export function Icon({
  icon: IconComponent,
  size = 'md',
  stroke = 'default',
  tone = 'default',
  disabled = false,
  label,
  className,
  style,
  ...props
}: IconProps): ReactElement {
  const isDensityBound = size === 'density';
  const resolvedPx = isDensityBound ? undefined : resolveIconSizePx(size);
  const strokeWidth = typeof stroke === 'number' ? stroke : ICON_STROKE[stroke];

  const mergedStyle: CSSProperties | undefined = isDensityBound
    ? {
        width: 'var(--dt-nav-icon-size)',
        height: 'var(--dt-nav-icon-size)',
        ...style,
      }
    : style;

  return (
    <IconComponent
      aria-hidden={label ? undefined : true}
      aria-label={label || undefined}
      className={cn(
        'inline-block shrink-0 align-middle transition-colors duration-(--dt-duration-fast) motion-reduce:transition-none',
        ICON_TONE_CLASSES[tone],
        disabled && 'opacity-45',
        className,
      )}
      data-slot="icon"
      role={label ? 'img' : undefined}
      size={resolvedPx ?? 16}
      strokeWidth={strokeWidth}
      style={mergedStyle}
      {...props}
    />
  );
}
