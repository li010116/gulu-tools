import { Globe } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '@/components/ui/menu';
import { Spinner } from '@/components/ui/spinner';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  LANGUAGE_MODES,
  LOCALE_REGISTRY,
  isLanguageMode,
  type LanguageMode,
  type SupportedLocale,
} from '@/i18n';
import { cn } from '@/shared/utils/cn';

export interface LanguageToggleProps {
  readonly mode: LanguageMode;
  readonly resolvedLocale: SupportedLocale;
  readonly onSelectMode: (mode: LanguageMode) => void;
  readonly loading?: boolean;
  readonly size?: ButtonProps['size'];
  readonly variant?: ButtonProps['variant'];
  readonly showCode?: boolean;
  readonly portalContainer?: HTMLElement | null;
  readonly className?: string;
}

/**
 * Compact language switcher built on official coss ui Menu + Button + Tooltip.
 * Ideal for toolbars, quick-action bars, and independent utility windows.
 */
export function LanguageToggle({
  mode,
  resolvedLocale,
  onSelectMode,
  loading = false,
  size = 'sm',
  variant = 'outline',
  showCode = true,
  portalContainer,
  className,
}: LanguageToggleProps): ReactElement {
  const { t } = useTranslation('settings');
  const resolvedNative = LOCALE_REGISTRY[resolvedLocale].nativeName;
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
                      showCode
                        ? size
                        : size === 'xs'
                          ? 'icon-xs'
                          : size === 'lg'
                            ? 'icon-lg'
                            : 'icon-sm'
                    }
                    variant={variant}
                    disabled={loading}
                    aria-label={t('language.toggleAriaLabel', { resolved: resolvedNative })}
                    className={cn('gap-1.5', className)}
                  />
                }
              >
                {loading ? (
                  <Spinner className="size-3.5" />
                ) : (
                  <Globe aria-hidden="true" strokeWidth={1.75} />
                )}
                {showCode && <span className="font-mono text-xs">{resolvedLocale}</span>}
              </MenuTrigger>
            }
          />
          <TooltipPopup portalProps={portalProps}>
            {t('language.toggleTooltip', { resolved: resolvedNative })}
          </TooltipPopup>
        </Tooltip>

        <MenuPopup align="end" portalProps={portalProps}>
          <MenuRadioGroup
            value={mode}
            onValueChange={(value) => {
              if (isLanguageMode(value)) {
                onSelectMode(value);
              }
            }}
          >
            {LANGUAGE_MODES.map((option) => (
              <MenuRadioItem key={option} value={option}>
                {option === 'system'
                  ? t('language.followSystemWithResolved', { resolved: resolvedNative })
                  : LOCALE_REGISTRY[option].nativeName}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
    </TooltipProvider>
  );
}
