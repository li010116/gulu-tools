import { Rows2, Rows3, Rows4 } from 'lucide-react';
import type { KeyboardEvent, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SegmentedControl,
  SegmentedControlItem,
  type SegmentedControlSize,
} from '@/components/ui/segmented-control';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { DENSITY_MODES, DENSITY_SPECS, type DensityMode } from '@/design-system/density';
import { cn } from '@/shared/utils/cn';

export interface DensitySelectorProps {
  readonly mode: DensityMode;
  readonly onSelectMode: (mode: DensityMode) => void;
  readonly size?: SegmentedControlSize;
  readonly portalContainer?: HTMLElement | null;
  readonly className?: string;
}

function renderDensityIcon(mode: DensityMode): ReactElement {
  if (mode === 'compact') {
    return <Rows4 aria-hidden="true" strokeWidth={1.75} />;
  }
  if (mode === 'comfortable') {
    return <Rows2 aria-hidden="true" strokeWidth={1.75} />;
  }
  return <Rows3 aria-hidden="true" strokeWidth={1.75} />;
}

/**
 * Tri-state interface density selector built on official coss ui SegmentedControl & Tooltip.
 * Supports keyboard arrow navigation, ARIA radiogroup semantics, and all three desktop densities.
 */
export function DensitySelector({
  mode,
  onSelectMode,
  size = 'default',
  portalContainer,
  className,
}: DensitySelectorProps): ReactElement {
  const { t } = useTranslation('settings');
  const portalProps = portalContainer ? { container: portalContainer } : undefined;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number): void => {
    let nextIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % DENSITY_MODES.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + DENSITY_MODES.length) % DENSITY_MODES.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = DENSITY_MODES.length - 1;
    }

    if (nextIndex >= 0) {
      event.preventDefault();
      const targetMode = DENSITY_MODES[nextIndex];
      if (targetMode) {
        onSelectMode(targetMode);
      }
      const parent = event.currentTarget.parentElement;
      const buttons = parent?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
      buttons?.[nextIndex]?.focus();
    }
  };

  return (
    <TooltipProvider delay={220}>
      <SegmentedControl
        aria-label={t('density.selector.ariaLabel')}
        role="radiogroup"
        size={size}
        className={cn('w-fit', className)}
      >
        {DENSITY_MODES.map((option, index) => {
          const selected = option === mode;
          const spec = DENSITY_SPECS[option];
          return (
            <Tooltip key={option}>
              <TooltipTrigger
                render={
                  <SegmentedControlItem
                    aria-checked={selected}
                    data-checked={selected ? '' : undefined}
                    data-active={selected ? '' : undefined}
                    role="radio"
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onSelectMode(option)}
                    onKeyDown={(event) => handleKeyDown(event, index)}
                  >
                    {renderDensityIcon(option)}
                    <span>{t(`density.modes.${option}`)}</span>
                  </SegmentedControlItem>
                }
              />
              <TooltipPopup portalProps={portalProps}>
                {t('density.selector.tooltip', {
                  mode: t(`density.modes.${option}`),
                  controlHeight: spec.controlHeightMd,
                  rowHeight: spec.tableRowHeight,
                })}
              </TooltipPopup>
            </Tooltip>
          );
        })}
      </SegmentedControl>
    </TooltipProvider>
  );
}
