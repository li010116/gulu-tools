import { lazy, Suspense, type ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { isDeveloperRoutesAllowed } from '@/app/navigation';
import { LoadingState } from '@/components/feedback';
import { AppShell } from '@/layouts/app-shell/AppShell';
import { useSettingsStore } from '@/stores';
import { AboutPage } from '../pages/AboutPage';
import { LocaleSyncWindowPage } from '../pages/LocaleSyncWindowPage';
import { ModulePlaceholderPage } from '../pages/ModulePlaceholderPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { OverviewPage } from '../pages/OverviewPage';
import { ThemeSyncWindowPage } from '../pages/ThemeSyncWindowPage';
import { UtilityWindowPage } from '../pages/UtilityWindowPage';

const LazySettingsCenterPage = lazy(async () => {
  const mod = await import('@/modules/settings');
  return { default: mod.SettingsCenterPage };
});

const LazyComponentLabPage = lazy(async () => {
  const mod = await import('@/devtools/component-lab');
  return { default: mod.ComponentLabPage };
});

const LazyProcessPage = lazy(async () => {
  const mod = await import('@/modules/process');
  return { default: mod.ProcessPage };
});

const LazyMonitorPage = lazy(async () => {
  const mod = await import('@/modules/monitor');
  return { default: mod.MonitorPage };
});

const LazyFloatingMonitorPage = lazy(async () => {
  const mod = await import('@/modules/monitor');
  return { default: mod.FloatingMonitorPage };
});

const LazyFrpPage = lazy(async () => {
  const mod = await import('@/modules/frp');
  return { default: mod.FrpPage };
});

const LazyFrpLogWindowPage = lazy(async () => {
  const mod = await import('@/modules/frp');
  return { default: mod.FrpLogWindowPage };
});

const LazyClipboardPage = lazy(async () => {
  const mod = await import('@/modules/clipboard');
  return { default: mod.ClipboardPage };
});

const LazyApiDebuggerPage = lazy(async () => {
  const mod = await import('@/modules/api-debugger');
  return { default: mod.ApiDebuggerPage };
});

const Launcher = lazy(() => import('@/modules/launcher'));
const LazyQuickPasteWindowPage = lazy(async () => {
  const mod = await import('@/modules/clipboard');
  return { default: mod.QuickPasteWindowPage };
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
      <Route
        path="/floating-monitor"
        element={
          <Suspense fallback={<LoadingState />}>
            <LazyFloatingMonitorPage />
          </Suspense>
        }
      />
      <Route
        path="/frp-logs"
        element={
          <Suspense fallback={<LoadingState />}>
            <LazyFrpLogWindowPage />
          </Suspense>
        }
      />
      <Route
        path="/quick-paste"
        element={
          <Suspense fallback={<LoadingState />}>
            <LazyQuickPasteWindowPage />
          </Suspense>
        }
      />

      <Route
        path="/search-overlay"
        element={
          <Suspense fallback={<LoadingState />}>
            <Launcher overlay />
          </Suspense>
        }
      />
      {/* Main Desktop App Shell */}
      <Route element={<AppShell />}>
        <Route index element={<InitialStartRouteRedirect />} />
        <Route path="overview" element={<OverviewPage />} />

        {/* 7 Business Modules (route entry points; TASK-015+ progressive delivery) */}
        <Route
          path="process"
          element={
            <Suspense fallback={<LoadingState />}>
              <LazyProcessPage />
            </Suspense>
          }
        />
        <Route
          path="monitor"
          element={
            <Suspense fallback={<LoadingState />}>
              <LazyMonitorPage />
            </Suspense>
          }
        />
        <Route
          path="frp"
          element={
            <Suspense fallback={<LoadingState />}>
              <LazyFrpPage />
            </Suspense>
          }
        />
        <Route
          path="api"
          element={
            <Suspense fallback={<LoadingState />}>
              <LazyApiDebuggerPage />
            </Suspense>
          }
        />
        <Route
          path="clipboard"
          element={
            <Suspense fallback={<LoadingState />}>
              <LazyClipboardPage />
            </Suspense>
          }
        />
        <Route
          path="launcher"
          element={
            <Suspense fallback={<LoadingState />}>
              <Launcher />
            </Suspense>
          }
        />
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

        {/* Developer Workbench / Component Lab (dev-only unless explicitly unlocked in local settings) */}
        <Route
          path="devtools"
          element={
            <DevOnlyRoute>
              <Suspense fallback={<LoadingState />}>
                <LazyComponentLabPage />
              </Suspense>
            </DevOnlyRoute>
          }
        />
        <Route
          path="design-system"
          element={
            <DevOnlyRoute>
              <Suspense fallback={<LoadingState />}>
                <LazyComponentLabPage initialSection="tokens" />
              </Suspense>
            </DevOnlyRoute>
          }
        />
        <Route
          path="ipc"
          element={
            <DevOnlyRoute>
              <Suspense fallback={<LoadingState />}>
                <LazyComponentLabPage initialSection="desktop" />
              </Suspense>
            </DevOnlyRoute>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
