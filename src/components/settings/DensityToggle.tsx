import { RotateCcw, Rows2, Rows3, Rows4 } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps } from '@/components/ui/button';
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from '@/components/ui/menu';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DEFAULT_DENSITY_MODE,
  DENSITY_MODES,
  DENSITY_SPECS,
  isDensityMode,
  type DensityMode,
} from '@/design-system/density';
import { cn } from '@/shared/utils/cn';

export interface DensityToggleProps {
  readonly mode: DensityMode;
  readonly onSelectMode: (mode: DensityMode) => void;
  readonly onResetDefault?: () => void;
  readonly size?: ButtonProps['size'];
  readonly variant?: ButtonProps['variant'];
  readonly showLabel?: boolean;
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
 * Compact density switcher built on official coss ui Menu + Button + Tooltip.
 * Suitable for quick-action bars, preview toolbars, and independent utility windows.
 */
export function DensityToggle({
  mode,
  onSelectMode,
  onResetDefault,
  size = 'sm',
  variant = 'outline',
  showLabel = false,
  portalContainer,
  className,
}: DensityToggleProps): ReactElement {
  const { t } = useTranslation('settings');
  const currentModeLabel = t(`density.modes.${mode}`);
  const isDefault = mode === DEFAULT_DENSITY_MODE;
  const portalProps = portalContainer ? { container: portalContainer } : undefined;

  return (
    <TooltipProvider delay={220}>
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger
                render={
                  <Button
                    size={
                      showLabel
                        ? size
                        : size === 'xs'
                          ? 'icon-xs'
                          : size === 'lg'
                            ? 'icon-lg'
                            : 'icon-sm'
                    }
                    variant={variant}
                    aria-label={t('density.toggle.ariaLabel', { mode: currentModeLabel })}
                    className={cn(showLabel && 'gap-1.5', className)}
                  />
                }
              >
                {renderDensityIcon(mode)}
                {showLabel && (
                  <span className="text-(--dt-font-size-caption)">
                    {t(`density.modeShort.${mode}`)}
                  </span>
                )}
              </MenuTrigger>
            }
          />
          <TooltipPopup portalProps={portalProps}>
            {t('density.toggle.tooltip', { mode: currentModeLabel })}
          </TooltipPopup>
        </Tooltip>

        <MenuPopup align="end" portalProps={portalProps}>
          <MenuGroup>
            <MenuGroupLabel>{t('density.toggle.groupLabel')}</MenuGroupLabel>
            <MenuRadioGroup
              value={mode}
              onValueChange={(value) => {
                if (isDensityMode(value)) {
                  onSelectMode(value);
                }
              }}
            >
              {DENSITY_MODES.map((option) => (
                <MenuRadioItem key={option} value={option}>
                  <span className="flex w-full items-center justify-between gap-3">
                    <span>{t(`density.modes.${option}`)}</span>
                    <MenuShortcut className="dt-tabular font-mono">
                      {DENSITY_SPECS[option].tableRowHeight}
                    </MenuShortcut>
                  </span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>

          {onResetDefault && (
            <>
              <MenuSeparator />
              <MenuItem disabled={isDefault} onClick={onResetDefault}>
                <RotateCcw aria-hidden="true" />
                <span>{t('density.reset.action')}</span>
              </MenuItem>
            </>
          )}
        </MenuPopup>
      </Menu>
    </TooltipProvider>
  );
}
