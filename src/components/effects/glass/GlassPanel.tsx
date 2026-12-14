'use client';

import type { ReactElement, ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';
import { GlassSurface, type GlassSurfaceProps } from './GlassSurface';

export interface GlassPanelProps extends Omit<GlassSurfaceProps, 'title'> {
  readonly title?: ReactNode;
  readonly actions?: ReactNode;
  readonly footer?: ReactNode;
}

/**
 * Floating/inspector utility panel backed by `GlassSurface` (defaults to `acrylic`).
 * Not intended for dense data tables or code editors.
 */
export function GlassPanel({
  title,
  actions,
  footer,
  preset = 'acrylic',
  className,
  children,
  ...rest
}: GlassPanelProps): ReactElement {
  return (
    <GlassSurface className={cn('text-foreground', className)} preset={preset} {...rest}>
      <div className="flex h-full flex-col">
        {title || actions ? (
          <div className="flex items-center justify-between gap-2 border-b border-(--dt-border-subtle) px-(--dt-space-panel) py-2.5">
            {title ? (
              <div className="font-medium text-(--dt-font-size-body)">{title}</div>
            ) : (
              <span />
            )}
            {actions ? <div className="flex items-center gap-1.5">{actions}</div> : null}
          </div>
        ) : null}
        <div className="flex-1 p-(--dt-space-panel)">{children}</div>
        {footer ? (
          <div className="border-t border-(--dt-border-subtle) px-(--dt-space-panel) py-2">
            {footer}
          </div>
        ) : null}
      </div>
    </GlassSurface>
  );
}
