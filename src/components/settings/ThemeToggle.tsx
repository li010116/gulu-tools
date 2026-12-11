import { Monitor, Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useRef, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  getElementCenterOrigin,
  getNextThemeMode,
  type ResolvedTheme,
  type ThemeMode,
  type ThemeTransitionOrigin,
} from '@/design-system/themes';
import { cn } from '@/shared/utils/cn';

export interface ThemeToggleProps {
  readonly mode: ThemeMode;
  readonly resolvedTheme: ResolvedTheme;
  readonly onSelectMode: (mode: ThemeMode, origin?: ThemeTransitionOrigin) => void;
  readonly size?: ButtonProps['size'];
  readonly variant?: ButtonProps['variant'];
  readonly showLabel?: boolean;
  readonly reducedMotion?: boolean;
  readonly className?: string;
}

function renderModeIcon(mode: ThemeMode): ReactElement {
  if (mode === 'dark') {
    return <Moon aria-hidden="true" strokeWidth={1.75} />;
  }
  if (mode === 'system') {
    return <Monitor aria-hidden="true" strokeWidth={1.75} />;
  }
  return <Sun aria-hidden="true" strokeWidth={1.75} />;
}

/**
 * Compact theme switcher for toolbars and headers.
 * Cycles through Light -> Dark -> System with animated icon feedback, tooltip,
 * density-linked sizing, keyboard accessibility, and View Transition origin tracking.
 */
export function ThemeToggle({
  mode,
  resolvedTheme,
  onSelectMode,
  size = 'sm',
  variant = 'outline',
  showLabel = false,
  reducedMotion = false,
  className,
}: ThemeToggleProps): ReactElement {
  const { t } = useTranslation('theme');
  const buttonRef = useRef<HTMLButtonElement>(null);

  const nextMode = getNextThemeMode(mode);
  const currentLabel = t(`modes.${mode}`);
  const resolvedLabel = t(`modes.${resolvedTheme}`);
  const nextLabel = t(`modes.${nextMode}`);

  const ariaLabel = t('toggle.ariaLabel', {
    current: currentLabel,
    resolved: resolvedLabel,
    next: nextLabel,
  });

  const tooltipText = t('toggle.tooltip', {
    current: currentLabel,
    resolved: resolvedLabel,
    next: nextLabel,
  });

  const handleClick = (): void => {
    const origin = getElementCenterOrigin(buttonRef.current);
    onSelectMode(nextMode, origin);
  };

  return (
    <TooltipProvider delay={200}>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              ref={buttonRef}
              size={
                showLabel ? size : size === 'xs' ? 'icon-xs' : size === 'lg' ? 'icon-lg' : 'icon-sm'
              }
              variant={variant}
              aria-label={ariaLabel}
              className={cn('relative overflow-hidden', className)}
              onClick={handleClick}
            />
          }
        >
          <span className="relative inline-flex size-4 items-center justify-center">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={mode}
                initial={reducedMotion ? false : { opacity: 0, rotate: -35, scale: 0.72 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, rotate: 35, scale: 0.72 }}
                transition={{ duration: reducedMotion ? 0 : 0.16, ease: [0.2, 0, 0, 1] }}
                className="inline-flex items-center justify-center"
              >
                {renderModeIcon(mode)}
              </motion.span>
            </AnimatePresence>
          </span>
          {showLabel && <span>{t('toggle.compactLabel', { current: currentLabel })}</span>}
        </TooltipTrigger>
        <TooltipPopup>{tooltipText}</TooltipPopup>
      </Tooltip>
    </TooltipProvider>
  );
}
