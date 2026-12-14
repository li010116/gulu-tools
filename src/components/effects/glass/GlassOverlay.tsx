'use client';

import type { ReactElement } from 'react';
import { cn } from '@/shared/utils/cn';
import { GlassSurface, type GlassSurfaceProps } from './GlassSurface';

export interface GlassOverlayProps extends GlassSurfaceProps {
  readonly interactiveOverlay?: boolean;
}

/**
 * Foundation overlay layer backed by `GlassSurface` for controlled-backdrop floating dialogs and demos.
 * Does NOT implement OS desktop screenshot capture (reserved for TASK-011+).
 */
export function GlassOverlay({
  preset = 'frosted',
  interactiveOverlay = true,
  className,
  ...rest
}: GlassOverlayProps): ReactElement {
  return (
    <GlassSurface
      className={cn(!interactiveOverlay && 'pointer-events-none', className)}
      interactive={interactiveOverlay}
      preset={preset}
      {...rest}
    />
  );
}
