import { Monitor, Moon, Sun } from 'lucide-react';
import type { MouseEvent, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SegmentedControl,
  SegmentedControlItem,
  type SegmentedControlSize,
} from '@/components/ui/segmented-control';
import {
  THEME_MODES,
  getElementCenterOrigin,
  type ThemeMode,
  type ThemeTransitionOrigin,
} from '@/design-system/themes';
import { cn } from '@/shared/utils/cn';

export interface ThemeSelectorProps {
  readonly mode: ThemeMode;
  readonly onSelectMode: (mode: ThemeMode, origin?: ThemeTransitionOrigin) => void;
  readonly size?: SegmentedControlSize;
  readonly className?: string;
}

function getModeIcon(mode: ThemeMode): ReactElement {
  if (mode === 'dark') {
    return <Moon aria-hidden="true" strokeWidth={1.75} />;
  }
  if (mode === 'system') {
    return <Monitor aria-hidden="true" strokeWidth={1.75} />;
  }
  return <Sun aria-hidden="true" strokeWidth={1.75} />;
}

/**
 * Tri-state theme selector built on official coss ui SegmentedControl.
 * Intended for settings panels and preference bars.
 */
export function ThemeSelector({
  mode,
  onSelectMode,
  size = 'default',
  className,
}: ThemeSelectorProps): ReactElement {
  const { t } = useTranslation('theme');

  const handleItemClick = (targetMode: ThemeMode, event: MouseEvent<HTMLButtonElement>): void => {
    const origin = getElementCenterOrigin(event.currentTarget);
    onSelectMode(targetMode, origin);
  };

  return (
    <SegmentedControl
      aria-label={t('selector.ariaLabel')}
      role="radiogroup"
      size={size}
      className={cn('w-fit', className)}
    >
      {THEME_MODES.map((option) => {
        const selected = option === mode;
        return (
          <SegmentedControlItem
            key={option}
            aria-checked={selected}
            data-checked={selected ? '' : undefined}
            data-active={selected ? '' : undefined}
            role="radio"
            onClick={(event) => handleItemClick(option, event)}
          >
            {getModeIcon(option)}
            <span>{t(`modes.${option}`)}</span>
          </SegmentedControlItem>
        );
      })}
    </SegmentedControl>
  );
}
