'use client';

import type { ReactElement, ReactNode } from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { useMaterialPreference, type MaterialPresetId } from '@/design-system/materials';
import { cn } from '@/shared/utils/cn';

export interface GlassButtonProps extends ButtonProps {
  readonly preset?: Extract<MaterialPresetId, 'subtle-glass' | 'frosted' | 'floating-glass'>;
}

/**
 * Specialty translucent action button for floating toolbars & hero hubs.
 * Standard CRUD actions and dense forms should keep using `@/components/ui/button`.
 */
export function GlassButton({
  preset = 'subtle-glass',
  variant = 'ghost',
  className,
  ...props
}: GlassButtonProps): ReactElement {
  const runtime = useMaterialPreference();
  const isOpaqueFallback =
    runtime.effectiveQuality === 'off' || runtime.highContrast || runtime.forcedColors;

  return (
    <Button
      className={cn(
        !isOpaqueFallback &&
          preset === 'floating-glass' &&
          'dt-material-floating-glass hover:bg-(--dt-glass-bg)/90',
        !isOpaqueFallback &&
          preset === 'frosted' &&
          'dt-material-frosted hover:bg-(--dt-glass-bg)/90',
        !isOpaqueFallback &&
          preset === 'subtle-glass' &&
          'dt-material-subtle-glass hover:bg-(--dt-glass-bg)/80',
        isOpaqueFallback && 'border border-(--dt-border-strong) bg-card text-foreground',
        className,
      )}
      variant={variant}
      {...props}
    />
  );
}

export interface GlassIconButtonProps extends Omit<GlassButtonProps, 'size' | 'children'> {
  readonly label: string;
  readonly icon: ReactNode;
  readonly size?: 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg';
  readonly tooltip?: boolean;
  readonly portalContainer?: HTMLElement | null;
}

export function GlassIconButton({
  label,
  icon,
  size = 'icon-sm',
  tooltip = true,
  portalContainer,
  ...props
}: GlassIconButtonProps): ReactElement {
  const portalProps = portalContainer ? { container: portalContainer } : undefined;
  const btn = (
    <GlassButton aria-label={label} size={size} {...props}>
      {icon}
    </GlassButton>
  );

  if (!tooltip) {
    return btn;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={btn} />
      <TooltipPopup portalProps={portalProps}>{label}</TooltipPopup>
    </Tooltip>
  );
}
