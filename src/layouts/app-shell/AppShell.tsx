import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useActiveBackgroundTasks } from '@/app/lifecycle';
import {
  NAV_GROUPS,
  findModuleByPath,
  getVisibleNavigationItems,
  type ModuleStatusMap,
} from '@/app/navigation';
import {
  AppSidebar,
  BottomPanel,
  InspectorPanel,
  StatusBar,
  WindowTitleBar,
  type SidebarNavItem,
} from '@/components/desktop';
import { AppErrorBoundary } from '@/components/feedback';
import { PageTransition } from '@/components/motion';
import { ThemeToggle } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { ResizablePanel, SplitPane, SplitPaneHandle } from '@/components/ui/resizable';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { invokeGetRuntimeInfo, isTauriRuntime, type RuntimeInfoDto } from '@/shared/ipc';
import { isDndActive } from '@/shared/notifications';
import { isActiveTaskStatus } from '@/shared/tasks';
import { startNativeWindowDrag } from '@/shared/window';
import {
  useDensityStore,
  useLayoutStore,
  useLifecycleStore,
  useLocaleStore,
  useNotificationStore,
  useSettingsStore,
  useShortcutStore,
  useTaskStore,
  useThemeStore,
  useWindowStore,
} from '@/stores';

const EMPTY_MODULE_STATUS: ModuleStatusMap = {};

export function AppShell(): ReactElement {
  const { t } = useTranslation(['common', 'navigation', 'settings', 'theme']);
  const location = useLocation();
  const navigate = useNavigate();

  const currentWindow = useWindowStore((s) => s.currentWindow);
  const minimizeWindow = useWindowStore((s) => s.minimizeWindow);
  const toggleMaximize = useWindowStore((s) => s.toggleMaximize);
  const closeWindow = useWindowStore((s) => s.closeWindow);
  const setAlwaysOnTop = useWindowStore((s) => s.setAlwaysOnTop);
  const openWindow = useWindowStore((s) => s.openWindow);

  const sidebarExpanded = useLayoutStore((s) => s.sidebarExpanded);
  const sidebarWidth = useLayoutStore((s) => s.sidebarWidth);
  const inspectorOpen = useLayoutStore((s) => s.inspectorOpen);
  const inspectorWidth = useLayoutStore((s) => s.inspectorWidth);
  const bottomPanelOpen = useLayoutStore((s) => s.bottomPanelOpen);
  const bottomPanelHeight = useLayoutStore((s) => s.bottomPanelHeight);
  const bottomPanelTab = useLayoutStore((s) => s.bottomPanelTab);
  const pinnedModuleIds = useLayoutStore((s) => s.pinnedModuleIds);
  const updateLayout = useLayoutStore((s) => s.updateLayout);
  const recordModuleVisit = useLayoutStore((s) => s.recordModuleVisit);
  const togglePinnedModule = useLayoutStore((s) => s.togglePinnedModule);

  const themeMode = useThemeStore((s) => s.mode);
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const resolvedReducedMotion = useThemeStore((s) => s.resolvedReducedMotion);
  const setThemeMode = useThemeStore((s) => s.setThemeMode);

  const densityMode = useDensityStore((s) => s.mode);
  const resolvedLocale = useLocaleStore((s) => s.resolvedLocale);

  const developerModeEnabled = useSettingsStore((s) => s.developer.developerModeEnabled);
  const recordRecentModules = useSettingsStore((s) => s.general.recordRecentModules);
  const restoreLastWorkspace = useSettingsStore((s) => s.general.restoreLastWorkspace);
  const updateGeneralSettings = useSettingsStore((s) => s.updateGeneral);

  const activeTasks = useActiveBackgroundTasks();
  const managedTasks = useTaskStore((s) => s.tasks);
  const notificationItems = useNotificationStore((s) => s.items);
  const notificationPrefs = useSettingsStore((s) => s.notifications);
  const globalShortcutStatuses = useShortcutStore((s) => s.globalStatuses);
  const setCommandPaletteOpen = useLifecycleStore((s) => s.setCommandPaletteOpen);
  const setNotificationCenterOpen = useLifecycleStore((s) => s.setNotificationCenterOpen);
  const setTaskCenterOpen = useLifecycleStore((s) => s.setTaskCenterOpen);

  const activeManagedTaskCount = useMemo(
    () => managedTasks.filter((task) => isActiveTaskStatus(task.status)).length,
    [managedTasks],
  );
  const unreadNotificationCount = useMemo(
    () => notificationItems.filter((item) => !item.read).length,
    [notificationItems],
  );
  const shortcutWarningCount = useMemo(
    () =>
      Object.values(globalShortcutStatuses).filter(
        (status) => status.implemented && status.enabled && !status.registered,
      ).length,
    [globalShortcutStatuses],
  );
  const dndActive = isDndActive(notificationPrefs);

  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeInfoDto | null>(null);
  const [bottomCollapsed, setBottomCollapsed] = useState(false);

  const pendingSidebarWidthRef = useRef(sidebarWidth);
  const pendingInspectorWidthRef = useRef(inspectorWidth);
  const pendingBottomHeightRef = useRef(bottomPanelHeight);

  useEffect(() => {
    pendingSidebarWidthRef.current = sidebarWidth;
    pendingInspectorWidthRef.current = inspectorWidth;
    pendingBottomHeightRef.current = bottomPanelHeight;
  }, [sidebarWidth, inspectorWidth, bottomPanelHeight]);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    void invokeGetRuntimeInfo()
      .then(setRuntimeInfo)
      .catch(() => {
        // Fallback to static package version when runtime metadata is unavailable.
      });
  }, []);

  const visibleNavItems = useMemo(
    () => getVisibleNavigationItems(developerModeEnabled),
    [developerModeEnabled],
  );
  const activeModule = useMemo(
    () => findModuleByPath(location.pathname) ?? visibleNavItems[0],
    [location.pathname, visibleNavItems],
  );

  useEffect(() => {
    if (activeModule?.isBusinessModule) {
      if (recordRecentModules) {
        recordModuleVisit(activeModule.id);
      }
      if (restoreLastWorkspace) {
        void updateGeneralSettings({ lastVisitedRoute: activeModule.path });
      }
    }
  }, [
    activeModule,
    recordModuleVisit,
    recordRecentModules,
    restoreLastWorkspace,
    updateGeneralSettings,
  ]);

  // Sidebar Search / Command Palette entry (`Ctrl+K`) is handled by DesktopIntegrationProvider.

  const sidebarGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        id: group.id,
        label: t(group.labelKey),
      })),
    [t],
  );

  const sidebarItems: readonly SidebarNavItem[] = useMemo(
    () =>
      visibleNavItems.map((item) => ({
        id: item.id,
        group: item.group,
        path: item.path,
        label: t(item.labelKey),
        icon: item.icon,
        supportsUtilityWindow: item.supportsUtilityWindow,
        isBusinessModule: item.isBusinessModule,
        status: EMPTY_MODULE_STATUS[item.id],
      })),
    [t, visibleNavItems],
  );

  const activeModuleLabel = activeModule ? t(activeModule.labelKey) : t('common:app.name');
  const nativeBackdropActive = currentWindow.nativeBackdrop !== 'none';

  const handleOpenModuleInWindow = (item: SidebarNavItem) => {
    void openWindow({
      kind: 'utility',
      route: `/utility-window?target=${encodeURIComponent(item.path)}&title=${encodeURIComponent(item.label)}`,
      title: `${t('common:app.name')} — ${item.label}`,
      width: 960,
      height: 660,
    });
  };

  const bottomTabs = useMemo(
    () => [
      { id: 'output', label: t('navigation:bottomPanel.tabs.output') },
      { id: 'diagnostics', label: t('navigation:bottomPanel.tabs.diagnostics') },
    ],
    [t],
  );

  const sidebarSearchCollapsed = (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={t('navigation:titlebar.commandEntry')}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base)/75 text-muted-foreground outline-none transition-colors duration-(--dt-duration-fast) hover:bg-(--dt-surface-base) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setCommandPaletteOpen(true)}
            type="button"
          >
            <Search className="size-3.5" />
          </button>
        }
      />
      <TooltipPopup side="right">{t('navigation:titlebar.commandEntryHint')}</TooltipPopup>
    </Tooltip>
  );

  const sidebarSearchExpanded = (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={t('navigation:titlebar.commandEntry')}
            className="flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base)/75 px-2.5 text-(--dt-font-size-body) text-muted-foreground outline-none transition-colors duration-(--dt-duration-fast) hover:bg-(--dt-surface-base) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setCommandPaletteOpen(true)}
            type="button"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Search className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{t('navigation:sidebar.searchLabel')}</span>
            </span>
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground/65">Ctrl K</span>
          </button>
        }
      />
      <TooltipPopup side="right">{t('navigation:titlebar.commandEntryHint')}</TooltipPopup>
    </Tooltip>
  );

  return (
    <div
      className="dt-shell-root flex h-screen w-screen flex-col overflow-hidden bg-(--dt-surface-canvas) text-foreground"
      data-shell="desktop-app"
    >
      {/* Slim Windows Custom Title Bar */}
      <WindowTitleBar
        actionsSlot={
          <ThemeToggle
            className="size-7 rounded-sm text-foreground/75 hover:text-foreground"
            mode={themeMode}
            onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
            reducedMotion={resolvedReducedMotion}
            resolvedTheme={resolvedTheme}
            variant="ghost"
          />
        }
        alwaysOnTop={currentWindow.alwaysOnTop}
        appName={t('common:app.name')}
        focused={currentWindow.focused}
        maximized={currentWindow.maximized}
        nativeBackdropActive={nativeBackdropActive}
        onClose={() => void closeWindow()}
        onMinimize={() => void minimizeWindow()}
        onStartDrag={() => void startNativeWindowDrag()}
        onToggleAlwaysOnTop={() => void setAlwaysOnTop(!currentWindow.alwaysOnTop)}
        onToggleMaximize={() => void toggleMaximize()}
      />

      {/* Main Horizontal Workspace Split */}
      <div className="flex min-h-0 flex-1 overflow-hidden pe-2 pb-1">
        {!sidebarExpanded ? (
          <div className="w-14 shrink-0 ps-1">
            <AppSidebar
              activeItemId={activeModule?.id}
              expanded={false}
              groups={sidebarGroups}
              items={sidebarItems}
              nativeBackdropActive={nativeBackdropActive}
              onOpenInWindow={handleOpenModuleInWindow}
              onSelectItem={(item) => navigate(item.path)}
              onToggleExpanded={() => void updateLayout({ sidebarExpanded: true })}
              onTogglePin={togglePinnedModule}
              pinnedIds={pinnedModuleIds}
              searchSlot={sidebarSearchCollapsed}
            />
          </div>
        ) : null}

        <SplitPane
          className="min-w-0 flex-1"
          id="app-shell-horizontal"
          onLayoutChanged={(_layout, meta) => {
            if (!meta.isUserInteraction) {
              return;
            }
            const patch: { sidebarWidth?: number; inspectorWidth?: number } = {};
            if (sidebarExpanded && pendingSidebarWidthRef.current !== sidebarWidth) {
              patch.sidebarWidth = pendingSidebarWidthRef.current;
            }
            if (inspectorOpen && pendingInspectorWidthRef.current !== inspectorWidth) {
              patch.inspectorWidth = pendingInspectorWidthRef.current;
            }
            if (patch.sidebarWidth !== undefined || patch.inspectorWidth !== undefined) {
              void updateLayout(patch);
            }
          }}
          orientation="horizontal"
        >
          {sidebarExpanded ? (
            <>
              <ResizablePanel
                defaultSize={sidebarWidth}
                groupResizeBehavior="preserve-pixel-size"
                id="sidebar"
                maxSize={420}
                minSize={180}
                onResize={(sz) => {
                  pendingSidebarWidthRef.current = Math.round(sz.inPixels);
                }}
              >
                <AppSidebar
                  activeItemId={activeModule?.id}
                  expanded
                  groups={sidebarGroups}
                  items={sidebarItems}
                  nativeBackdropActive={nativeBackdropActive}
                  onOpenInWindow={handleOpenModuleInWindow}
                  onSelectItem={(item) => navigate(item.path)}
                  onToggleExpanded={() => void updateLayout({ sidebarExpanded: false })}
                  onTogglePin={togglePinnedModule}
                  pinnedIds={pinnedModuleIds}
                  searchSlot={sidebarSearchExpanded}
                />
              </ResizablePanel>
              <SplitPaneHandle className="my-3 rounded-full bg-transparent aria-[orientation=vertical]:w-2 hover:bg-foreground/12 data-[separator=active]:bg-foreground/22" />
            </>
          ) : null}

          <ResizablePanel id="workspace-center" minSize={360}>
            <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-(--dt-radius-xl) border border-(--dt-border-default) bg-(--dt-surface-base) shadow-(--dt-shadow-xs)">
              <SplitPane
                className="size-full"
                id="app-shell-vertical"
                onLayoutChanged={(_layout, meta) => {
                  if (!meta.isUserInteraction) {
                    return;
                  }
                  if (
                    bottomPanelOpen &&
                    !bottomCollapsed &&
                    pendingBottomHeightRef.current !== bottomPanelHeight
                  ) {
                    void updateLayout({ bottomPanelHeight: pendingBottomHeightRef.current });
                  }
                }}
                orientation="vertical"
              >
                <ResizablePanel id="workspace-main" minSize={200}>
                  <main className="flex h-full min-h-0 flex-col overflow-hidden bg-(--dt-surface-base)">
                    <AppErrorBoundary resetKey={location.pathname}>
                      <PageTransition
                        className="flex min-h-0 flex-1 flex-col"
                        routeKey={location.pathname}
                      >
                        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                          <Outlet />
                        </div>
                      </PageTransition>
                    </AppErrorBoundary>
                  </main>
                </ResizablePanel>

                {bottomPanelOpen ? (
                  <>
                    <SplitPaneHandle />
                    <ResizablePanel
                      defaultSize={bottomCollapsed ? 32 : bottomPanelHeight}
                      groupResizeBehavior="preserve-pixel-size"
                      id="bottom-panel"
                      maxSize={480}
                      minSize={bottomCollapsed ? 32 : 140}
                      onResize={(sz) => {
                        if (!bottomCollapsed) {
                          pendingBottomHeightRef.current = Math.round(sz.inPixels);
                        }
                      }}
                    >
                      <BottomPanel
                        activeTabId={bottomPanelTab}
                        collapsed={bottomCollapsed}
                        onClose={() => void updateLayout({ bottomPanelOpen: false })}
                        onSelectTab={(tabId) => void updateLayout({ bottomPanelTab: tabId })}
                        onToggleCollapsed={() => setBottomCollapsed((c) => !c)}
                        tabs={bottomTabs}
                      >
                        <div className="space-y-1.5 text-(--dt-font-size-caption) text-muted-foreground">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline">
                              {bottomPanelTab === 'diagnostics'
                                ? t('navigation:bottomPanel.tabs.diagnostics')
                                : t('navigation:bottomPanel.tabs.output')}
                            </Badge>
                            <span>{t('navigation:bottomPanel.shellPlaceholder')}</span>
                          </div>
                        </div>
                      </BottomPanel>
                    </ResizablePanel>
                  </>
                ) : null}
              </SplitPane>
            </div>
          </ResizablePanel>

          {inspectorOpen ? (
            <>
              <SplitPaneHandle className="my-3 rounded-full bg-transparent aria-[orientation=vertical]:w-2 hover:bg-foreground/12 data-[separator=active]:bg-foreground/22" />
              <ResizablePanel
                defaultSize={inspectorWidth}
                groupResizeBehavior="preserve-pixel-size"
                id="inspector"
                maxSize={560}
                minSize={240}
                onResize={(sz) => {
                  pendingInspectorWidthRef.current = Math.round(sz.inPixels);
                }}
              >
                <InspectorPanel
                  className="rounded-(--dt-radius-xl) border border-(--dt-border-default) shadow-(--dt-shadow-xs)"
                  onClose={() => void updateLayout({ inspectorOpen: false })}
                  selectedLabel={location.pathname}
                  status="empty"
                />
              </ResizablePanel>
            </>
          ) : null}
        </SplitPane>
      </div>

      {/* Desktop Status Bar */}
      <StatusBar
        activeModuleLabel={activeModuleLabel}
        appVersion={runtimeInfo?.appVersion ?? '0.1.0'}
        backgroundTaskCount={activeTasks.length + activeManagedTaskCount}
        bottomPanelOpen={bottomPanelOpen}
        densityLabel={t(`settings:density.modes.${densityMode}`)}
        dndActive={dndActive}
        inspectorOpen={inspectorOpen}
        isDesktopRuntime={isTauriRuntime()}
        localeCode={resolvedLocale}
        nativeBackdrop={currentWindow.nativeBackdrop}
        shortcutWarningCount={shortcutWarningCount}
        themeLabel={t(`theme:modes.${themeMode}`)}
        unreadNotificationCount={unreadNotificationCount}
        onOpenNotificationCenter={() => setNotificationCenterOpen(true)}
        onOpenShortcutsSettings={() => navigate('/settings?section=shortcuts')}
        onOpenTaskCenter={() => setTaskCenterOpen(true)}
        onToggleBottomPanel={() => void updateLayout({ bottomPanelOpen: !bottomPanelOpen })}
        onToggleInspector={() => void updateLayout({ inspectorOpen: !inspectorOpen })}
      />
    </div>
  );
}
