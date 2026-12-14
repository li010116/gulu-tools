import { Check } from 'lucide-react';
import { useRef, type MouseEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { RadioGroupPrimitive, RadioPrimitive } from '@/components/ui/radio-group';
import {
  THEME_MODES,
  getElementCenterOrigin,
  isThemeMode,
  type ResolvedTheme,
  type ThemeMode,
  type ThemeTransitionOrigin,
} from '@/design-system/themes';
import { cn } from '@/shared/utils/cn';

export interface ThemePreviewProps {
  readonly mode: ThemeMode;
  readonly resolvedTheme: ResolvedTheme;
  readonly onSelectMode: (mode: ThemeMode, origin?: ThemeTransitionOrigin) => void;
  readonly className?: string;
}

/**
 * Miniature desktop workbench thumbnail rendered strictly from live Design System tokens
 * (`[data-theme="light"]` / `[data-theme="dark"]`). Adapted from Devl Appearance Settings.
 */
function DesktopThemeThumbnail({ variant }: { readonly variant: ResolvedTheme }): ReactElement {
  return (
    <span
      data-theme={variant}
      className={cn(
        'flex size-full gap-1.5 bg-(--dt-surface-canvas) p-1.5 text-foreground select-none',
        variant === 'dark' && 'dark',
      )}
    >
      {/* Simulated sidebar */}
      <span className="flex w-[27%] flex-col gap-1.5 px-1 py-1">
        <span className="size-2.5 rounded-xs bg-(--dt-action-primary-bg)" />
        <span className="h-2.5 w-full rounded-xs bg-(--dt-surface-base) shadow-2xs ring-1 ring-(--dt-border-subtle)" />
        <span className="h-1.5 w-3/4 rounded-full bg-foreground/15" />
        <span className="h-1.5 w-4/5 rounded-full bg-foreground/15" />
        <span className="mt-auto h-1.5 w-2/3 rounded-full bg-foreground/12" />
      </span>

      {/* Simulated inset floating workbench */}
      <span className="flex flex-1 flex-col gap-1.5 rounded-sm border border-border bg-card p-2 shadow-2xs">
        <span className="flex items-center justify-between gap-2">
          <span className="h-2 w-2/5 rounded-full bg-foreground/60" />
          <span className="h-2.5 w-1/4 rounded-xs bg-(--dt-action-primary-bg)" />
        </span>

        <span className="flex flex-1 flex-col justify-center gap-1.5 border-t border-(--dt-border-subtle) pt-1.5">
          {[0, 1, 2].map((row) => (
            <span
              key={row}
              className="flex items-center gap-1.5 border-b border-(--dt-border-subtle) pb-1 last:border-b-0 last:pb-0"
            >
              <span
                className={cn(
                  'size-1.5 shrink-0 rounded-full',
                  row === 0 ? 'bg-success' : row === 1 ? 'bg-info' : 'bg-warning',
                )}
              />
              <span
                className={cn('h-1.5 rounded-full bg-foreground/22', row === 1 ? 'w-1/2' : 'w-3/4')}
              />
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

/**
 * Visual theme card picker inspired by Devl Appearance Settings, built on coss ui RadioGroup
 * primitives and consuming real Design Tokens for Light, Dark, and split-view System previews.
 */
export function ThemePreview({
  mode,
  resolvedTheme,
  onSelectMode,
  className,
}: ThemePreviewProps): ReactElement {
  const { t } = useTranslation('theme');
  const pendingOriginRef = useRef<ThemeTransitionOrigin | undefined>(undefined);

  const handleCardPointerDown = (event: MouseEvent<HTMLElement>): void => {
    pendingOriginRef.current = getElementCenterOrigin(event.currentTarget);
  };

  return (
    <RadioGroupPrimitive
      aria-label={t('selector.previewAriaLabel')}
      className={cn('grid grid-cols-1 gap-3 sm:grid-cols-3', className)}
      value={mode}
      onValueChange={(value) => {
        if (isThemeMode(value)) {
          const origin = pendingOriginRef.current;
          pendingOriginRef.current = undefined;
          onSelectMode(value, origin);
        }
      }}
    >
      {THEME_MODES.map((option) => {
        const isSelected = option === mode;
        return (
          <RadioPrimitive.Root
            key={option}
            value={option}
            onMouseDown={handleCardPointerDown}
            className={cn(
              'group flex min-w-0 cursor-pointer flex-col gap-2 rounded-lg border bg-card p-2.5 text-left outline-none transition-[border-color,box-shadow] duration-(--dt-duration-fast)',
              'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
              isSelected
                ? 'border-primary ring-1 ring-primary'
                : 'border-border hover:border-(--dt-border-strong)',
            )}
          >
            <span className="relative block aspect-[16/10] w-full overflow-hidden rounded-md border border-border">
              {option === 'system' ? (
                <>
                  <span className="absolute inset-0">
                    <DesktopThemeThumbnail variant="light" />
                  </span>
                  <span className="absolute inset-0 [clip-path:inset(0_0_0_50%)]">
                    <DesktopThemeThumbnail variant="dark" />
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-(--dt-border-strong)"
                  />
                </>
              ) : (
                <DesktopThemeThumbnail variant={option} />
              )}

              <RadioPrimitive.Indicator
                keepMounted={false}
                className="absolute top-1.5 right-1.5 flex size-4.5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs"
              >
                <Check className="size-3" strokeWidth={2.75} aria-hidden="true" />
              </RadioPrimitive.Indicator>
            </span>

            <span className="space-y-0.5 px-0.5">
              <span className="flex items-center justify-between gap-2">
                <span className="text-(--dt-font-size-body) font-medium text-foreground">
                  {t(`modes.${option}`)}
                </span>
                {option === 'system' && (
                  <Badge variant="outline" size="sm">
                    {t('selector.systemResolvedBadge', {
                      resolved: t(`modes.${resolvedTheme}`),
                    })}
                  </Badge>
                )}
              </span>
              <span className="block text-(--dt-font-size-caption) leading-snug text-muted-foreground">
                {t(`modeDescriptions.${option}`)}
              </span>
            </span>
          </RadioPrimitive.Root>
        );
      })}
    </RadioGroupPrimitive>
  );
}
