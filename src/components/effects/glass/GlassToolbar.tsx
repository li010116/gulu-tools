'use client';

import type { ReactElement, ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/shared/utils/cn';
import { GlassSurface, type GlassSurfaceProps } from './GlassSurface';

export interface GlassToolbarProps extends GlassSurfaceProps {
  readonly statusSlot?: ReactNode;
}

/**
 * Floating capsule/rounded toolbar for capture bars, recording controls, and quick actions.
 */
export function GlassToolbar({
  preset = 'floating-glass',
  shape = 'capsule',
  statusSlot,
  className,
  children,
  ...rest
}: GlassToolbarProps): ReactElement {
  return (
    <TooltipProvider delay={200}>
      <GlassSurface
        className={cn('inline-flex w-fit items-center', className)}
        preset={preset}
        shape={shape}
        {...rest}
      >
        <div className="flex h-(--dt-toolbar-h) items-center gap-1.5 px-2.5" role="toolbar">
          {children}
          {statusSlot ? (
            <>
              <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-(--dt-border-default)" />
              <div className="flex items-center gap-1.5 text-(--dt-font-size-caption) text-muted-foreground">
                {statusSlot}
              </div>
            </>
          ) : null}
        </div>
      </GlassSurface>
    </TooltipProvider>
  );
}

export function GlassToolbarSeparator(): ReactElement {
  return <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-(--dt-border-default)" />;
}
