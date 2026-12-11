import { Globe, TerminalSquare } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { AppErrorBoundary } from '@/components/feedback';
import { DensityToggle, LanguageToggle, ThemeToggle } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LANGUAGE_MODES, LOCALE_REGISTRY, type LanguageMode } from '@/i18n';
import { useDensityStore, useLocaleStore, useThemeStore } from '@/stores';
import { BootstrapOverviewPage } from '../pages/BootstrapOverviewPage';
import { DesignSystemPreviewPage } from '../pages/design-system/DesignSystemPreviewPage';
import { IpcVerifyPage } from '../pages/IpcVerifyPage';
import { LocaleSyncWindowPage } from '../pages/LocaleSyncWindowPage';
import { ThemeSyncWindowPage } from '../pages/ThemeSyncWindowPage';

function BootstrapShell(): ReactElement {
  const { t } = useTranslation(['common', 'navigation', 'settings']);
  const location = useLocation();

  const languageMode = useLocaleStore((state) => state.mode);
  const resolvedLocale = useLocaleStore((state) => state.resolvedLocale);
  const localeLoading = useLocaleStore((state) => state.loading);
  const setLanguageMode = useLocaleStore((state) => state.setLanguageMode);

  const themeMode = useThemeStore((state) => state.mode);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const resolvedReducedMotion = useThemeStore((state) => state.resolvedReducedMotion);
  const setThemeMode = useThemeStore((state) => state.setThemeMode);

  const densityMode = useDensityStore((state) => state.mode);
  const setDensityMode = useDensityStore((state) => state.setDensityMode);
  const resetDensityMode = useDensityStore((state) => state.resetDensityMode);

  const getLocaleLabel = (option: LanguageMode): string => {
    if (option === 'system') {
      return t('settings:language.followSystemWithResolved', {
        resolved: LOCALE_REGISTRY[resolvedLocale].nativeName,
      });
    }
    return LOCALE_REGISTRY[option].nativeName;
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-(--dt-space-inline) px-(--dt-space-page) py-(--dt-space-panel)">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <TerminalSquare className="size-5 text-foreground" aria-hidden="true" />
              <h1 className="text-base font-semibold tracking-tight">
                {t('common:app.name')} — {t('common:app.bootstrapTitle')}
              </h1>
            </div>
            <p className="text-xs text-muted-foreground">{t('common:app.bootstrapSubtitle')}</p>
          </div>

          <nav
            aria-label={t('navigation:aria.primaryNav')}
            className="flex flex-wrap items-center gap-2"
          >
            <Button
              size="sm"
              variant={location.pathname === '/' ? 'default' : 'ghost'}
              render={<NavLink to="/" end />}
            >
              {t('navigation:routes.overview')}
            </Button>
            <Button
              size="sm"
              variant={location.pathname === '/ipc' ? 'default' : 'ghost'}
              render={<NavLink to="/ipc" />}
            >
              {t('navigation:routes.ipc')}
            </Button>
            <Button
              size="sm"
              variant={location.pathname === '/design-system' ? 'default' : 'ghost'}
              render={<NavLink to="/design-system" />}
            >
              {t('navigation:routes.designSystem')}
            </Button>
            <Badge
              variant="outline"
              className="font-mono"
              aria-label={t('navigation:aria.activeRoute')}
            >
              {location.pathname}
            </Badge>
            <DensityToggle
              mode={densityMode}
              onSelectMode={(next) => void setDensityMode(next)}
              onResetDefault={() => void resetDensityMode()}
            />
            <LanguageToggle
              mode={languageMode}
              resolvedLocale={resolvedLocale}
              loading={localeLoading}
              onSelectMode={(next) => void setLanguageMode(next)}
            />
            <ThemeToggle
              mode={themeMode}
              resolvedTheme={resolvedTheme}
              reducedMotion={resolvedReducedMotion}
              onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
            />
          </nav>
        </div>

        <div className="border-t bg-muted/40">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-(--dt-space-inline) px-(--dt-space-page) py-(--dt-control-py-md)">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Globe className="size-3.5" aria-hidden="true" />
                {t('common:language.label')}
              </span>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label={t('common:language.label')}
              >
                {LANGUAGE_MODES.map((option) => (
                  <Button
                    key={option}
                    size="xs"
                    disabled={localeLoading}
                    variant={languageMode === option ? 'default' : 'outline'}
                    aria-pressed={languageMode === option}
                    onClick={() => void setLanguageMode(option)}
                  >
                    {getLocaleLabel(option)}
                  </Button>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t('common:language.persistedHint')}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl p-(--dt-space-page)">
        <AppErrorBoundary resetKey={location.pathname}>
          <Outlet />
        </AppErrorBoundary>
      </main>
    </div>
  );
}

export function AppRouter(): ReactElement {
  return (
    <Routes>
      <Route path="/theme-window" element={<ThemeSyncWindowPage />} />
      <Route path="/i18n-window" element={<LocaleSyncWindowPage />} />
      <Route element={<BootstrapShell />}>
        <Route index element={<BootstrapOverviewPage />} />
        <Route path="ipc" element={<IpcVerifyPage />} />
        <Route path="design-system" element={<DesignSystemPreviewPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
