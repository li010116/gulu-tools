'use client';

import { Copy, Maximize2, Minimize2, Minus, Pin, PinOff, Square, X } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/shared/utils/cn';

export interface WindowControlButtonProps {
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly className?: string;
}

export function AlwaysOnTopButton({
  active,
  onClick,
  disabled,
  className,
}: WindowControlButtonProps & { readonly active: boolean }): ReactElement {
  const { t } = useTranslation('navigation');
  const label = active ? t('window.unpinTop') : t('window.pinTop');

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            aria-pressed={active}
            className={cn(
              'size-7 rounded-sm text-foreground/75 hover:text-foreground',
              active &&
                'bg-(--dt-surface-base) text-foreground shadow-2xs ring-1 ring-(--dt-border-subtle)',
              className,
            )}
            disabled={disabled}
            onClick={onClick}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            {active ? <Pin className="size-3.5" /> : <PinOff className="size-3.5" />}
          </Button>
        }
      />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

export function FullscreenButton({
  active,
  onClick,
  disabled,
  className,
}: WindowControlButtonProps & { readonly active: boolean }): ReactElement {
  const { t } = useTranslation('navigation');
  const label = active ? t('window.exitFullscreen') : t('window.fullscreen');

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            aria-pressed={active}
            className={cn('size-7 rounded-sm', className)}
            disabled={disabled}
            onClick={onClick}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            {active ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
        }
      />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

export function MinimizeButton({
  onClick,
  disabled,
  className,
}: WindowControlButtonProps): ReactElement {
  const { t } = useTranslation('navigation');
  const label = t('window.minimize');

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={label}
            className={cn(
              'inline-flex h-full w-11 cursor-pointer items-center justify-center text-foreground/80 outline-none transition-colors duration-(--dt-duration-fast) hover:bg-(--dt-surface-hover) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45',
              className,
            )}
            disabled={disabled}
            onClick={onClick}
            type="button"
          >
            <Minus className="size-3.5" strokeWidth={1.75} />
          </button>
        }
      />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

export function MaximizeRestoreButton({
  maximized,
  onClick,
  disabled,
  className,
}: WindowControlButtonProps & { readonly maximized: boolean }): ReactElement {
  const { t } = useTranslation('navigation');
  const label = maximized ? t('window.restore') : t('window.maximize');

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={label}
            className={cn(
              'inline-flex h-full w-11 cursor-pointer items-center justify-center text-foreground/80 outline-none transition-colors duration-(--dt-duration-fast) hover:bg-(--dt-surface-hover) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45',
              className,
            )}
            disabled={disabled}
            onClick={onClick}
            type="button"
          >
            {maximized ? (
              <Copy className="size-3 rotate-90" strokeWidth={1.75} />
            ) : (
              <Square className="size-3" strokeWidth={1.75} />
            )}
          </button>
        }
      />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

export function CloseButton({
  onClick,
  disabled,
  className,
}: WindowControlButtonProps): ReactElement {
  const { t } = useTranslation('navigation');
  const label = t('window.close');

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={label}
            className={cn(
              'inline-flex h-full w-11 cursor-pointer items-center justify-center text-foreground/80 outline-none transition-colors duration-(--dt-duration-fast) hover:bg-[#c42b1c] hover:text-white active:bg-[#b22316] active:text-white focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45',
              className,
            )}
            disabled={disabled}
            onClick={onClick}
            type="button"
          >
            <X className="size-3.5" strokeWidth={1.75} />
          </button>
        }
      />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

export interface WindowControlsProps {
  readonly maximized: boolean;
  readonly canMaximize?: boolean;
  readonly canMinimize?: boolean;
  readonly showClose?: boolean;
  readonly onMinimize: () => void;
  readonly onToggleMaximize: () => void;
  readonly onClose: () => void;
  readonly className?: string;
}

/**
 * Authentic Windows 11 desktop caption control buttons (Minimize / Maximize-Restore / Close).
 * Interactive controls are strictly excluded from drag regions so clicks and tooltips stay responsive.
 */
export function WindowControls({
  maximized,
  canMaximize = true,
  canMinimize = true,
  showClose = true,
  onMinimize,
  onToggleMaximize,
  onClose,
  className,
}: WindowControlsProps): ReactElement {
  return (
    <TooltipProvider delay={300}>
      <div className={cn('flex h-full shrink-0 items-stretch', className)}>
        {canMinimize ? <MinimizeButton onClick={onMinimize} /> : null}
        {canMaximize ? (
          <MaximizeRestoreButton maximized={maximized} onClick={onToggleMaximize} />
        ) : null}
        {showClose ? <CloseButton onClick={onClose} /> : null}
      </div>
    </TooltipProvider>
  );
}
