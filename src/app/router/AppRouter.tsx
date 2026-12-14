import { lazy, Suspense, type ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { isDeveloperRoutesAllowed } from '@/app/navigation';
import { LoadingState } from '@/components/feedback';
import { AppShell } from '@/layouts/app-shell/AppShell';
import { useSettingsStore } from '@/stores';
import { AboutPage } from '../pages/AboutPage';
import { DevToolsHubPage } from '../pages/DevToolsHubPage';
import { IpcVerifyPage } from '../pages/IpcVerifyPage';
import { LocaleSyncWindowPage } from '../pages/LocaleSyncWindowPage';
import { ModulePlaceholderPage } from '../pages/ModulePlaceholderPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { OverviewPage } from '../pages/OverviewPage';
import { ThemeSyncWindowPage } from '../pages/ThemeSyncWindowPage';
import { UtilityWindowPage } from '../pages/UtilityWindowPage';
import { DesignSystemPreviewPage } from '../pages/design-system/DesignSystemPreviewPage';

const LazySettingsCenterPage = lazy(async () => {
  const mod = await import('@/modules/settings');
  return { default: mod.SettingsCenterPage };
});

function DevOnlyRoute({ children }: { readonly children: ReactElement }): ReactElement {
  const developerModeEnabled = useSettingsStore((s) => s.developer.developerModeEnabled);
  if (!isDeveloperRoutesAllowed(developerModeEnabled)) {
    return <Navigate replace to="/overview" />;
  }
  return children;
}

function InitialStartRouteRedirect(): ReactElement {
  const defaultStartRoute = useSettingsStore((s) => s.general.defaultStartRoute);
  const restoreLastWorkspace = useSettingsStore((s) => s.general.restoreLastWorkspace);
  const lastVisitedRoute = useSettingsStore((s) => s.general.lastVisitedRoute);
  const target =
    restoreLastWorkspace && lastVisitedRoute ? lastVisitedRoute : defaultStartRoute || '/overview';
  return <Navigate replace to={target} />;
}

export function AppRouter(): ReactElement {
  return (
    <Routes>
      {/* Standalone independent secondary windows */}
      <Route path="/utility-window" element={<UtilityWindowPage />} />
      <Route path="/theme-window" element={<ThemeSyncWindowPage />} />
      <Route path="/i18n-window" element={<LocaleSyncWindowPage />} />

      {/* Main Desktop App Shell */}
      <Route element={<AppShell />}>
        <Route index element={<InitialStartRouteRedirect />} />
        <Route path="overview" element={<OverviewPage />} />

        {/* 7 Business Modules (route entry points & lifecycle placeholders for TASK-015+) */}
        <Route path="process" element={<ModulePlaceholderPage moduleId="process" />} />
        <Route path="monitor" element={<ModulePlaceholderPage moduleId="monitor" />} />
        <Route path="frp" element={<ModulePlaceholderPage moduleId="frp" />} />
        <Route path="api" element={<ModulePlaceholderPage moduleId="api" />} />
        <Route path="clipboard" element={<ModulePlaceholderPage moduleId="clipboard" />} />
        <Route path="launcher" element={<ModulePlaceholderPage moduleId="launcher" />} />
        <Route path="capture" element={<ModulePlaceholderPage moduleId="capture" />} />

        {/* Application Management */}
        <Route
          path="settings"
          element={
            <Suspense fallback={<LoadingState />}>
              <LazySettingsCenterPage />
            </Suspense>
          }
        />
        <Route path="about" element={<AboutPage />} />

        {/* Developer Workbench (dev-only unless explicitly unlocked in local settings) */}
        <Route
          path="devtools"
          element={
            <DevOnlyRoute>
              <DevToolsHubPage />
            </DevOnlyRoute>
          }
        />
        <Route
          path="design-system"
          element={
            <DevOnlyRoute>
              <div className="p-(--dt-space-page)">
                <DesignSystemPreviewPage />
              </div>
            </DevOnlyRoute>
          }
        />
        <Route
          path="ipc"
          element={
            <DevOnlyRoute>
              <div className="p-(--dt-space-page)">
                <IpcVerifyPage />
              </div>
            </DevOnlyRoute>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
