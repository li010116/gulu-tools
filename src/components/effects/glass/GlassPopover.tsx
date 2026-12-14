'use client';

import type { ReactElement, ReactNode } from 'react';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';
import {
  resolveMaterialSurfacePlan,
  useMaterialPreference,
  type MaterialPresetId,
} from '@/design-system/materials';
import { cn } from '@/shared/utils/cn';

export interface GlassPopoverProps {
  readonly trigger: ReactElement;
  readonly children: ReactNode;
  readonly preset?: Extract<MaterialPresetId, 'frosted' | 'acrylic' | 'subtle-glass'>;
  readonly portalContainer?: HTMLElement | null;
  readonly className?: string;
}

/**
 * Lightweight translucent popover inheriting full Base UI focus management, Escape & keyboard semantics.
 */
export function GlassPopover({
  trigger,
  children,
  preset = 'frosted',
  portalContainer,
  className,
}: GlassPopoverProps): ReactElement {
  const runtime = useMaterialPreference();
  const plan = resolveMaterialSurfacePlan(preset, runtime, false);
  const portalProps = portalContainer ? { container: portalContainer } : undefined;

  return (
    <Popover>
      <PopoverTrigger render={trigger} />
      <PopoverPopup
        className={cn(plan.cssClassName, 'p-(--dt-popover-padding)', className)}
        portalProps={portalProps}
      >
        {children}
      </PopoverPopup>
    </Popover>
  );
}
