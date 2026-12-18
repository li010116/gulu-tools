import {
  AppWindow,
  CheckCircle2,
  Eye,
  EyeOff,
  Focus,
  Layers,
  Maximize2,
  Minimize2,
  Monitor,
  Move,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { isTauriRuntime, type NativeWindowBackdrop } from '@/shared/ipc';
import { useLayoutStore, useWindowStore } from '@/stores';

const BACKDROP_OPTIONS = ['none', 'mica', 'mica-alt', 'acrylic'] as const;

export function WindowManagerPreviewSection(): ReactElement {
  const { t } = useTranslation(['navigation', 'common']);
  const currentWindow = useWindowStore((s) => s.currentWindow);
  const windows = useWindowStore((s) => s.windows);
  const monitors = useWindowStore((s) => s.monitors);
  const nativeSupport = useWindowStore((s) => s.nativeMaterialSupport);
  const openWindow = useWindowStore((s) => s.openWindow);
  const closeWindow = useWindowStore((s) => s.closeWindow);
  const focusWindow = useWindowStore((s) => s.focusWindow);
  const showWindow = useWindowStore((s) => s.showWindow);
  const hideWindow = useWindowStore((s) => s.hideWindow);
  const minimizeWindow = useWindowStore((s) => s.minimizeWindow);
  const toggleMaximize = useWindowStore((s) => s.toggleMaximize);
  const setAlwaysOnTop = useWindowStore((s) => s.setAlwaysOnTop);
  const setWindowBounds = useWindowStore((s) => s.setWindowBounds);
  const setNativeMaterial = useWindowStore((s) => s.setNativeMaterial);
  const refreshWindowManager = useWindowStore((s) => s.refreshWindowManager);

  const sidebarExpanded = useLayoutStore((s) => s.sidebarExpanded);
  const sidebarWidth = useLayoutStore((s) => s.sidebarWidth);
  const inspectorOpen = useLayoutStore((s) => s.inspectorOpen);
  const inspectorWidth = useLayoutStore((s) => s.inspectorWidth);
  const bottomPanelOpen = useLayoutStore((s) => s.bottomPanelOpen);
  const bottomPanelHeight = useLayoutStore((s) => s.bottomPanelHeight);
  const bottomPanelTab = useLayoutStore((s) => s.bottomPanelTab);
  const layoutRevision = useLayoutStore((s) => s.revision);
  const resetLayout = useLayoutStore((s) => s.resetLayout);

  const [lastActionNote, setLastActionNote] = useState<string | null>(null);
  const desktopRuntime = isTauriRuntime();

  const handleOpenSampleWindow = async (
    kind: 'utility' | 'preview',
    route: string,
    title: string,
    label?: string,
  ): Promise<void> => {
    try {
      const opened = await openWindow({
        kind,
        label,
        route,
        title,
        width: kind === 'preview' ? 680 : 920,
        height: kind === 'preview' ? 640 : 660,
      });
      if (opened) {
        setLastActionNote(`${opened.label} -> ${opened.route}`);
      }
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
  };

  const isBackdropSupported = (backdrop: NativeWindowBackdrop): boolean => {
    if (backdrop === 'none') return true;
    if (backdrop === 'mica') return nativeSupport.micaSupported;
    if (backdrop === 'mica-alt') return nativeSupport.micaAltSupported;
    if (backdrop === 'blur') return nativeSupport.blurSupported;
    return nativeSupport.acrylicSupported;
  };

  return (
    <div className="space-y-(--dt-space-section)">
      {/* Runtime & Current Window Overview */}
      <Panel
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={desktopRuntime ? 'success' : 'warning'}>
              {desktopRuntime
                ? t('navigation:statusBar.desktopMode')
                : t('navigation:statusBar.browserMode')}
            </Badge>
            <Button onClick={() => void refreshWindowManager()} size="sm" variant="outline">
              <RefreshCw className="size-3.5" />
              {t('navigation:windowPreview.refresh')}
            </Button>
          </div>
        }
        title={
          <span className="inline-flex items-center gap-2">
            <AppWindow className="size-4 text-primary" />
            <span>{t('navigation:windowPreview.title')}</span>
          </span>
        }
      >
        <div className="space-y-3">
          <p className="text-(--dt-font-size-caption) text-muted-foreground">
            {desktopRuntime
              ? t('navigation:windowPreview.runtimeDesktopDesc')
              : t('navigation:windowPreview.runtimeBrowserDesc')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() =>
                void handleOpenSampleWindow(
                  'utility',
                  '/utility-window?target=%2Fprocess%3Fport%3D8080',
                  `${t('common:app.name')} — ${t('navigation:routes.process')}`,
                )
              }
              size="sm"
            >
              <AppWindow className="size-3.5" />
              {t('navigation:windowPreview.openUtilitySample')}
            </Button>
            <Button
              onClick={() =>
                void handleOpenSampleWindow(
                  'preview',
                  '/theme-window',
                  `${t('common:app.name')} — ${t('navigation:routes.themeWindow')}`,
                  'theme-sync-preview',
                )
              }
              size="sm"
              variant="outline"
            >
              <Sparkles className="size-3.5" />
              {t('navigation:windowPreview.openThemePreview')}
            </Button>
            <Button
              onClick={() =>
                void handleOpenSampleWindow(
                  'preview',
                  '/i18n-window',
                  `${t('common:app.name')} — ${t('navigation:routes.localeWindow')}`,
                  'locale-sync-preview',
                )
              }
              size="sm"
              variant="outline"
            >
              {t('navigation:windowPreview.openLocalePreview')}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
            <Button
              onClick={() => void setAlwaysOnTop(!currentWindow.alwaysOnTop)}
              size="sm"
              variant={currentWindow.alwaysOnTop ? 'secondary' : 'outline'}
            >
              {currentWindow.alwaysOnTop ? (
                <PinOff className="size-3.5" />
              ) : (
                <Pin className="size-3.5" />
              )}
              {currentWindow.alwaysOnTop
                ? t('navigation:window.unpinTop')
                : t('navigation:window.pinTop')}
            </Button>
            <Button onClick={() => void toggleMaximize()} size="sm" variant="outline">
              <Maximize2 className="size-3.5" />
              {currentWindow.maximized
                ? t('navigation:window.restore')
                : t('navigation:window.maximize')}
            </Button>
            <Button onClick={() => void minimizeWindow()} size="sm" variant="outline">
              <Minimize2 className="size-3.5" />
              {t('navigation:window.minimize')}
            </Button>
            <Button
              onClick={() => void setWindowBounds({ x: 80, y: 80, width: 1180, height: 760 })}
              size="sm"
              variant="outline"
            >
              <Move className="size-3.5" />
              {t('navigation:windowPreview.applyStandardBounds')}
            </Button>
            <Button
              onClick={() =>
                void setWindowBounds({ x: -12000, y: -12000, width: 980, height: 660 })
              }
              size="sm"
              variant="outline"
            >
              {t('navigation:windowPreview.testClampOffscreen')}
            </Button>
            <Button onClick={() => void resetLayout()} size="sm" variant="ghost">
              <RotateCcw className="size-3.5" />
              {t('navigation:workbench.resetLayout')}
            </Button>
          </div>

          {lastActionNote ? (
            <p className="dt-tabular font-mono text-(--dt-font-size-xs) text-muted-foreground">
              {lastActionNote}
            </p>
          ) : null}
        </div>
      </Panel>

      {/* Native Windows DWM Backdrop */}
      <Panel
        actions={
          <Badge className="dt-tabular font-mono" variant="outline">
            {nativeSupport.osLabel} (Build {nativeSupport.windowsBuild})
          </Badge>
        }
        title={
          <span className="inline-flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <span>{t('navigation:windowPreview.nativeBackdropTitle')}</span>
          </span>
        }
      >
        <p className="mb-3 text-(--dt-font-size-caption) text-muted-foreground">
          {t('navigation:windowPreview.nativeBackdropDesc')}
        </p>
        <div className="flex flex-wrap gap-2">
          {BACKDROP_OPTIONS.map((backdrop) => {
            const active = nativeSupport.activeBackdrop === backdrop;
            const supported = isBackdropSupported(backdrop);
            return (
              <Button
                disabled={desktopRuntime && !supported}
                key={backdrop}
                onClick={() => void setNativeMaterial(backdrop)}
                size="sm"
                variant={active ? 'default' : 'outline'}
              >
                {active ? <CheckCircle2 className="size-3.5" /> : null}
                <span>{t(`navigation:windowPreview.backdrops.${backdrop}`)}</span>
                {desktopRuntime && !supported ? (
                  <Badge className="ml-1" size="sm" variant="secondary">
                    {t('navigation:windowPreview.unsupported')}
                  </Badge>
                ) : null}
              </Button>
            );
          })}
        </div>
      </Panel>

      {/* Open Windows Registry */}
      <Panel
        actions={
          <Badge className="dt-tabular font-mono" variant="secondary">
            {windows.length}
          </Badge>
        }
        title={t('navigation:windowPreview.windowsTableTitle')}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('navigation:windowPreview.columns.label')}</TableHead>
              <TableHead>{t('navigation:windowPreview.columns.kind')}</TableHead>
              <TableHead>{t('navigation:windowPreview.columns.route')}</TableHead>
              <TableHead>{t('navigation:windowPreview.columns.bounds')}</TableHead>
              <TableHead>{t('navigation:windowPreview.columns.state')}</TableHead>
              <TableHead className="text-right">
                {t('navigation:windowPreview.columns.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {windows.map((win) => (
              <TableRow key={win.label}>
                <TableCell className="font-mono text-(--dt-font-size-xs) font-medium">
                  {win.label}
                </TableCell>
                <TableCell>
                  <Badge size="sm" variant="outline">
                    {win.kind}
                  </Badge>
                </TableCell>
                <TableCell className="max-w-52 truncate font-mono text-(--dt-font-size-xs) text-muted-foreground">
                  {win.route}
                </TableCell>
                <TableCell className="dt-tabular font-mono text-(--dt-font-size-xs)">
                  {win.bounds.x}, {win.bounds.y} · {win.bounds.width}×{win.bounds.height}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {win.focused ? (
                      <Badge size="sm" variant="info">
                        {t('navigation:windowPreview.badges.focused')}
                      </Badge>
                    ) : null}
                    {win.alwaysOnTop ? (
                      <Badge size="sm" variant="warning">
                        {t('navigation:windowPreview.badges.topmost')}
                      </Badge>
                    ) : null}
                    {win.maximized ? (
                      <Badge size="sm" variant="secondary">
                        {t('navigation:windowPreview.badges.maximized')}
                      </Badge>
                    ) : null}
                    {!win.visible ? (
                      <Badge size="sm" variant="outline">
                        {t('navigation:windowPreview.badges.hidden')}
                      </Badge>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <div className="inline-flex items-center gap-1">
                    <Button
                      aria-label={t('navigation:windowPreview.actions.focus')}
                      onClick={() => void focusWindow(win.label)}
                      size="icon-sm"
                      variant="ghost"
                    >
                      <Focus className="size-3.5" />
                    </Button>
                    <Button
                      aria-label={
                        win.visible
                          ? t('navigation:windowPreview.actions.hide')
                          : t('navigation:windowPreview.actions.show')
                      }
                      disabled={win.label === 'main' && win.visible}
                      onClick={() =>
                        void (win.visible ? hideWindow(win.label) : showWindow(win.label))
                      }
                      size="icon-sm"
                      variant="ghost"
                    >
                      {win.visible ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </Button>
                    {win.label !== 'main' ? (
                      <Button
                        aria-label={t('navigation:window.close')}
                        onClick={() => void closeWindow(win.label)}
                        size="icon-sm"
                        variant="ghost"
                      >
                        <Trash2 className="size-3.5 text-destructive" />
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      {/* Monitors & Layout Snapshot */}
      <div className="grid grid-cols-1 gap-(--dt-space-panel) lg:grid-cols-2">
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Monitor className="size-4 text-primary" />
              <span>{t('navigation:windowPreview.monitorsTitle')}</span>
            </span>
          }
        >
          <div className="space-y-2">
            {monitors.map((mon) => (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-(--dt-radius-md) border border-border/70 bg-muted/25 px-3 py-2 text-(--dt-font-size-caption)"
                key={mon.id}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 font-medium text-foreground">
                    <span>{mon.name}</span>
                    {mon.isPrimary ? (
                      <Badge size="sm" variant="info">
                        {t('navigation:windowPreview.badges.primary')}
                      </Badge>
                    ) : null}
                    {mon.isCurrent ? (
                      <Badge size="sm" variant="success">
                        {t('navigation:windowPreview.badges.current')}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="dt-tabular font-mono text-(--dt-font-size-xs) text-muted-foreground">
                    {mon.workX}, {mon.workY} · {mon.workWidth}×{mon.workHeight}
                  </p>
                </div>
                <Badge className="dt-tabular font-mono" size="sm" variant="outline">
                  {Math.round(mon.scaleFactor * 100)}% DPI
                </Badge>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title={t('navigation:windowPreview.layoutStateTitle')}>
          <dl className="dt-tabular space-y-2 text-(--dt-font-size-caption)">
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">
                {t('navigation:windowPreview.layoutFields.revision')}
              </dt>
              <dd className="font-mono text-foreground">#{layoutRevision}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">
                {t('navigation:windowPreview.layoutFields.sidebar')}
              </dt>
              <dd className="font-mono text-foreground">
                {sidebarExpanded ? 'expanded' : 'collapsed'} ({sidebarWidth}px)
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">
                {t('navigation:windowPreview.layoutFields.inspector')}
              </dt>
              <dd className="font-mono text-foreground">
                {inspectorOpen ? 'open' : 'closed'} ({inspectorWidth}px)
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">
                {t('navigation:windowPreview.layoutFields.bottomPanel')}
              </dt>
              <dd className="font-mono text-foreground">
                {bottomPanelOpen ? 'open' : 'closed'} ({bottomPanelHeight}px · {bottomPanelTab})
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
    </div>
  );
}
