import type { PropsWithChildren, ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { WindowTitleBar } from '@/components/desktop';
import { DensityToggle, LanguageToggle, ThemeToggle } from '@/components/settings';
import { ScrollArea } from '@/components/ui/scroll-area';
import { startNativeWindowDrag } from '@/shared/window';
import { useDensityStore, useLocaleStore, useThemeStore, useWindowStore } from '@/stores';

export interface UtilityWindowLayoutProps extends PropsWithChildren {
  readonly title: string;
  readonly actionsSlot?: ReactNode;
  readonly showMaximize?: boolean;
  readonly overlay?: boolean;
}

/**
 * Reusable standalone secondary window shell inheriting unified Theme, Locale, Density,
 * Motion, Material, AlwaysOnTop, and native window dragging/controls.
 */
export function UtilityWindowLayout(props: UtilityWindowLayoutProps): ReactElement {
  if (props.overlay) {
    return (
      <main aria-label={props.title} className="h-screen w-screen overflow-hidden select-none">
        {props.children}
      </main>
    );
  }
  return <StandardUtilityWindow {...props} />;
}

function StandardUtilityWindow({
  title,
  actionsSlot,
  showMaximize = true,
  children,
}: UtilityWindowLayoutProps): ReactElement {
  const { t } = useTranslation('common');
  const currentWindow = useWindowStore((s) => s.currentWindow);
  const minimizeWindow = useWindowStore((s) => s.minimizeWindow);
  const toggleMaximize = useWindowStore((s) => s.toggleMaximize);
  const closeWindow = useWindowStore((s) => s.closeWindow);
  const setAlwaysOnTop = useWindowStore((s) => s.setAlwaysOnTop);

  const themeMode = useThemeStore((s) => s.mode);
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const resolvedReducedMotion = useThemeStore((s) => s.resolvedReducedMotion);
  const setThemeMode = useThemeStore((s) => s.setThemeMode);

  const densityMode = useDensityStore((s) => s.mode);
  const setDensityMode = useDensityStore((s) => s.setDensityMode);
  const resetDensityMode = useDensityStore((s) => s.resetDensityMode);

  const languageMode = useLocaleStore((s) => s.mode);
  const resolvedLocale = useLocaleStore((s) => s.resolvedLocale);
  const localeLoading = useLocaleStore((s) => s.loading);
  const setLanguageMode = useLocaleStore((s) => s.setLanguageMode);

  return (
    <div className="dt-shell-root flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <WindowTitleBar
        actionsSlot={
          <div className="flex items-center gap-1">
            {actionsSlot}
            <DensityToggle
              mode={densityMode}
              onResetDefault={() => void resetDensityMode()}
              onSelectMode={(next) => void setDensityMode(next)}
            />
            <LanguageToggle
              loading={localeLoading}
              mode={languageMode}
              onSelectMode={(next) => void setLanguageMode(next)}
              resolvedLocale={resolvedLocale}
            />
            <ThemeToggle
              mode={themeMode}
              onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
              reducedMotion={resolvedReducedMotion}
              resolvedTheme={resolvedTheme}
            />
          </div>
        }
        alwaysOnTop={currentWindow.alwaysOnTop}
        appName={t('app.name')}
        focused={currentWindow.focused}
        maximized={currentWindow.maximized}
        nativeBackdropActive={currentWindow.nativeBackdrop !== 'none'}
        onClose={() => {
          if (typeof window !== 'undefined' && !('__TAURI_INTERNALS__' in window)) {
            window.close();
          } else {
            void closeWindow();
          }
        }}
        onMinimize={() => void minimizeWindow()}
        onStartDrag={() => void startNativeWindowDrag()}
        onToggleAlwaysOnTop={() => void setAlwaysOnTop(!currentWindow.alwaysOnTop)}
        onToggleMaximize={() => void toggleMaximize()}
        showMaximize={showMaximize}
        windowTitle={title}
      />

      <ScrollArea className="min-h-0 flex-1">
        <div className="p-(--dt-space-page)">{children}</div>
      </ScrollArea>
    </div>
  );
}
