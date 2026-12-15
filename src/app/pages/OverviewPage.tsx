import {
  AppWindow,
  ArrowRight,
  ChevronRight,
  Clock,
  ExternalLink,
  Home,
  Pin,
  PinOff,
  RotateCcw,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  findModuleById,
  getVisibleNavigationItems,
  isDeveloperRoutesAllowed,
  navigateToModule,
  type AppModuleId,
} from '@/app/navigation';
import { WorkspaceTabs, type WorkspaceTabItem } from '@/components/desktop';
import { OverflowBreadcrumb } from '@/components/devl/overflow-breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { cn } from '@/shared/utils/cn';
import { useLayoutStore, useSettingsStore, useWindowStore } from '@/stores';

const MODULE_ACCENT_DOT: Partial<Record<AppModuleId, string>> = {
  process: 'bg-orange-500',
  monitor: 'bg-teal-500',
  frp: 'bg-blue-500',
  api: 'bg-indigo-500',
  clipboard: 'bg-emerald-500',
  launcher: 'bg-amber-500',
  capture: 'bg-rose-500',
};

export function OverviewPage(): ReactElement {
  const { t } = useTranslation(['navigation', 'common']);
  const navigate = useNavigate();

  const recentModuleIds = useLayoutStore((s) => s.recentModuleIds);
  const pinnedModuleIds = useLayoutStore((s) => s.pinnedModuleIds);
  const inspectorOpen = useLayoutStore((s) => s.inspectorOpen);
  const bottomPanelOpen = useLayoutStore((s) => s.bottomPanelOpen);
  const updateLayout = useLayoutStore((s) => s.updateLayout);
  const resetLayout = useLayoutStore((s) => s.resetLayout);
  const togglePinnedModule = useLayoutStore((s) => s.togglePinnedModule);
  const openWindow = useWindowStore((s) => s.openWindow);
  const developerModeEnabled = useSettingsStore((s) => s.developer.developerModeEnabled);

  const [activeTab, setActiveTab] = useState<'modules' | 'workspace'>('modules');

  // Interactive WorkspaceTabs demo verifying TASK-011 multi-task tab strip capabilities
  const [demoTabRecords, setDemoTabRecords] = useState<
    readonly {
      readonly id: string;
      readonly labelKey?: 'demoTabOne' | 'demoTabTwo' | 'demoTabThree';
      readonly seq?: number;
      readonly pinned?: boolean;
      readonly closable?: boolean;
      readonly dirty?: boolean;
    }[]
  >([
    { id: 'tab-1', labelKey: 'demoTabOne', pinned: true, closable: false },
    { id: 'tab-2', labelKey: 'demoTabTwo', dirty: true },
    { id: 'tab-3', labelKey: 'demoTabThree' },
  ]);
  const [activeDemoTabId, setActiveDemoTabId] = useState('tab-1');
  const [nextTabSeq, setNextTabSeq] = useState(4);

  const demoTabs: readonly WorkspaceTabItem[] = useMemo(
    () =>
      demoTabRecords.map((item) => ({
        id: item.id,
        title: item.labelKey
          ? t(`navigation:workbench.${item.labelKey}`)
          : `${t('navigation:workbench.demoTabNew')} #${item.seq ?? 1}`,
        pinned: item.pinned,
        closable: item.closable,
        dirty: item.dirty,
      })),
    [demoTabRecords, t],
  );

  const visibleItems = getVisibleNavigationItems(developerModeEnabled);
  const businessModules = visibleItems.filter((item) => item.isBusinessModule);
  const pinnedModules = pinnedModuleIds
    .map((id) => findModuleById(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const recentModules = recentModuleIds
    .map((id) => findModuleById(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const handleCreateDemoTab = () => {
    const seq = nextTabSeq;
    const id = `tab-${seq}`;
    setNextTabSeq((n) => n + 1);
    setDemoTabRecords((prev) => [...prev, { id, seq }]);
    setActiveDemoTabId(id);
  };

  const handleCloseDemoTab = (tabId: string) => {
    setDemoTabRecords((prev) => {
      const next = prev.filter((item) => item.id !== tabId);
      if (activeDemoTabId === tabId && next.length > 0) {
        setActiveDemoTabId(next[next.length - 1]?.id ?? '');
      }
      return next;
    });
  };

  const handleCloseOthers = (tabId: string) => {
    setDemoTabRecords((prev) => prev.filter((item) => item.id === tabId || item.pinned));
    setActiveDemoTabId(tabId);
  };

  const handleCloseRight = (tabId: string) => {
    setDemoTabRecords((prev) => {
      const idx = prev.findIndex((item) => item.id === tabId);
      if (idx < 0) return prev;
      return prev.filter((item, i) => i <= idx || item.pinned);
    });
  };

  const handleTogglePinTab = (tabId: string) => {
    setDemoTabRecords((prev) =>
      prev.map((item) => (item.id === tabId ? { ...item, pinned: !item.pinned } : item)),
    );
  };

  const handleReorderTabs = (fromIndex: number, toIndex: number) => {
    setDemoTabRecords((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      if (!moved) return prev;
      copy.splice(toIndex, 0, moved);
      return copy;
    });
  };

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      {/* Slim Sheet Breadcrumb Strip */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-(--dt-border-subtle) px-6">
        <OverflowBreadcrumb
          segments={[
            { id: 'app', label: t('common:app.name') },
            { id: 'workbench', label: t('navigation:groups.workbench') },
            { id: 'overview', label: t('navigation:routes.overview') },
          ]}
        />

        <div className="flex shrink-0 items-center gap-1.5">
          <Badge variant="success">{t('navigation:workbench.shellReadyBadge')}</Badge>
          {isDeveloperRoutesAllowed(developerModeEnabled) ? (
            <Button onClick={() => navigate('/devtools')} size="xs" variant="outline">
              <AppWindow className="size-3" />
              {t('navigation:workbench.openDevtools')}
            </Button>
          ) : null}
          <Button onClick={() => void resetLayout()} size="xs" variant="ghost">
            <RotateCcw className="size-3" />
            {t('navigation:workbench.resetLayout')}
          </Button>
        </div>
      </div>

      {/* Centered Serene Two-Column Workspace */}
      <div className="mx-auto w-full max-w-5xl px-6 py-7 @3xl:px-10">
        <div className="flex flex-col gap-10 @4xl:flex-row @4xl:items-start">
          {/* Primary Content Column */}
          <div className="min-w-0 flex-1 space-y-6">
            {/* Calm Editorial Hero */}
            <header className="space-y-3">
              <div className="inline-flex size-9 items-center justify-center rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-subtle) text-foreground/85">
                <Home aria-hidden="true" className="size-4" />
              </div>
              <div className="space-y-1">
                <h1 className="font-heading text-[22px] leading-tight font-semibold tracking-tight text-foreground">
                  {t('navigation:routes.overview')}
                </h1>
                <p className="max-w-2xl text-(--dt-font-size-body) leading-relaxed text-muted-foreground">
                  {t('navigation:descriptions.overview')}
                </p>
              </div>
            </header>

            {/* Underline Tabs */}
            <Tabs
              onValueChange={(value) => setActiveTab(value as 'modules' | 'workspace')}
              value={activeTab}
            >
              <TabsList className="w-full justify-start gap-4" variant="underline">
                <TabsTab className="grow-0 px-1" value="modules">
                  <span>{t('navigation:workbench.tabModules')}</span>
                  <span className="dt-tabular ms-1 text-(--dt-font-size-caption) text-muted-foreground">
                    {businessModules.length}
                  </span>
                </TabsTab>
                <TabsTab className="grow-0 px-1" value="workspace">
                  <span>{t('navigation:workbench.tabWorkspace')}</span>
                  <span className="dt-tabular ms-1 text-(--dt-font-size-caption) text-muted-foreground">
                    {demoTabs.length}
                  </span>
                </TabsTab>
              </TabsList>

              <TabsPanel className="pt-4" value="modules">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-(--dt-font-size-secondary) font-medium text-foreground">
                      {t('navigation:workbench.modulesDirectoryTitle')}
                    </h2>
                  </div>

                  {/* Clean Hairline-Divided List (replaces nested card-in-card tiles) */}
                  <div className="divide-y divide-(--dt-border-subtle) overflow-hidden rounded-lg border border-(--dt-border-default) bg-(--dt-surface-base)">
                    {businessModules.map((mod) => {
                      const ModIcon = mod.icon;
                      const isPinned = pinnedModuleIds.includes(mod.id);
                      const dotClass = MODULE_ACCENT_DOT[mod.id] ?? 'bg-foreground/40';
                      return (
                        <div
                          className="group flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-(--dt-surface-hover)"
                          key={mod.id}
                        >
                          <button
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={() => navigate(mod.path)}
                            type="button"
                          >
                            <span
                              aria-hidden="true"
                              className={cn('size-2 shrink-0 rounded-full', dotClass)}
                            />
                            <ModIcon
                              aria-hidden="true"
                              className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                              strokeWidth={1.7}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate font-medium text-(--dt-font-size-body) text-foreground">
                                  {t(mod.labelKey)}
                                </span>
                              </div>
                              <p className="truncate text-(--dt-font-size-caption) text-muted-foreground">
                                {t(mod.descriptionKey)}
                              </p>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge
                              className={
                                mod.implemented
                                  ? 'hidden sm:inline-flex'
                                  : 'hidden bg-(--dt-surface-subtle) text-muted-foreground sm:inline-flex'
                              }
                              size="sm"
                              variant={mod.implemented ? 'success' : 'secondary'}
                            >
                              {mod.implemented
                                ? t('navigation:workbench.activeBadge')
                                : t('navigation:modulePlaceholder.plannedBadge')}
                            </Badge>
                            <Button
                              aria-label={t('navigation:workbench.openUtilityWindow')}
                              className="opacity-70 transition-opacity group-hover:opacity-100"
                              onClick={() =>
                                void openWindow({
                                  kind: 'utility',
                                  route: `/utility-window?target=${encodeURIComponent(mod.path)}&title=${encodeURIComponent(t(mod.labelKey))}`,
                                  title: `${t('common:app.name')} — ${t(mod.labelKey)}`,
                                })
                              }
                              size="icon-xs"
                              title={t('navigation:workbench.openUtilityWindow')}
                              type="button"
                              variant="ghost"
                            >
                              <ExternalLink className="size-3.5" />
                            </Button>
                            <Button
                              aria-label={
                                isPinned
                                  ? t('navigation:sidebar.unpinFavorite')
                                  : t('navigation:sidebar.pinFavorite')
                              }
                              className={cn(
                                'transition-opacity',
                                isPinned ? 'opacity-100' : 'opacity-65 group-hover:opacity-100',
                              )}
                              onClick={() => togglePinnedModule(mod.id)}
                              size="icon-xs"
                              title={
                                isPinned
                                  ? t('navigation:sidebar.unpinFavorite')
                                  : t('navigation:sidebar.pinFavorite')
                              }
                              type="button"
                              variant="ghost"
                            >
                              {isPinned ? (
                                <PinOff className="size-3.5 text-foreground" />
                              ) : (
                                <Pin className="size-3.5" />
                              )}
                            </Button>
                            <ChevronRight
                              aria-hidden="true"
                              className="size-3.5 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </TabsPanel>

              <TabsPanel className="space-y-4 pt-4" value="workspace">
                <div className="overflow-hidden rounded-lg border border-(--dt-border-default) bg-(--dt-surface-base)">
                  <WorkspaceTabs
                    activeTabId={activeDemoTabId}
                    onCloseOtherTabs={handleCloseOthers}
                    onCloseTab={handleCloseDemoTab}
                    onCloseTabsToRight={handleCloseRight}
                    onCreateTab={handleCreateDemoTab}
                    onReorderTabs={handleReorderTabs}
                    onSelectTab={setActiveDemoTabId}
                    onTogglePinTab={handleTogglePinTab}
                    tabs={demoTabs}
                  />
                  <div className="bg-(--dt-surface-base) p-(--dt-space-panel) text-(--dt-font-size-caption) text-muted-foreground">
                    {t('navigation:workbench.workspaceTabsDemoDesc', {
                      activeTab:
                        demoTabs.find((x) => x.id === activeDemoTabId)?.title ?? activeDemoTabId,
                      count: demoTabs.length,
                    })}
                  </div>
                </div>
              </TabsPanel>
            </Tabs>
          </div>

          {/* Right Borderless Metadata & Quick Rail */}
          <aside className="w-full shrink-0 space-y-6 @4xl:w-64">
            {/* Summary Properties */}
            <div className="space-y-2.5">
              <h2 className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                {t('navigation:workbench.quickControlsTitle')}
              </h2>
              <dl className="space-y-2 text-(--dt-font-size-caption)">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">{t('navigation:statusBar.inspector')}</dt>
                  <dd>
                    <Button
                      onClick={() => void updateLayout({ inspectorOpen: !inspectorOpen })}
                      size="xs"
                      variant={inspectorOpen ? 'default' : 'outline'}
                    >
                      {t('navigation:statusBar.inspector')}
                    </Button>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">{t('navigation:statusBar.bottomPanel')}</dt>
                  <dd>
                    <Button
                      onClick={() => void updateLayout({ bottomPanelOpen: !bottomPanelOpen })}
                      size="xs"
                      variant={bottomPanelOpen ? 'default' : 'outline'}
                    >
                      {t('navigation:statusBar.bottomPanel')}
                    </Button>
                  </dd>
                </div>
              </dl>
            </div>

            <div className="border-t border-(--dt-border-subtle) pt-5">
              <div className="mb-2.5 flex items-center gap-1.5 text-(--dt-font-size-caption) font-medium text-muted-foreground">
                <Pin className="size-3.5" />
                <span>{t('navigation:workbench.pinnedTitle')}</span>
              </div>
              {pinnedModules.length === 0 ? (
                <p className="text-(--dt-font-size-caption) leading-relaxed text-muted-foreground/80">
                  {t('navigation:workbench.pinnedEmpty')}
                </p>
              ) : (
                <div className="space-y-1">
                  {pinnedModules.map((mod) => {
                    const ModIcon = mod.icon;
                    const dotClass = MODULE_ACCENT_DOT[mod.id] ?? 'bg-foreground/40';
                    return (
                      <div
                        className="group flex items-center justify-between gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-(--dt-surface-hover)"
                        key={mod.id}
                      >
                        <button
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => navigate(mod.path)}
                          type="button"
                        >
                          <span className={cn('size-1.5 shrink-0 rounded-full', dotClass)} />
                          <ModIcon className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate text-(--dt-font-size-body) text-foreground">
                            {t(mod.labelKey)}
                          </span>
                        </button>
                        <Button
                          aria-label={t('navigation:sidebar.unpinFavorite')}
                          className="opacity-0 transition-opacity group-hover:opacity-100"
                          onClick={() => togglePinnedModule(mod.id)}
                          size="icon-xs"
                          variant="ghost"
                        >
                          <PinOff className="size-3" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-(--dt-border-subtle) pt-5">
              <div className="mb-2.5 flex items-center gap-1.5 text-(--dt-font-size-caption) font-medium text-muted-foreground">
                <Clock className="size-3.5" />
                <span>{t('navigation:workbench.recentTitle')}</span>
              </div>
              <div className="space-y-1">
                {recentModules.map((mod) => {
                  const ModIcon = mod.icon;
                  return (
                    <button
                      className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-(--dt-surface-hover) focus-visible:ring-2 focus-visible:ring-ring"
                      key={mod.id}
                      onClick={() => navigate(mod.path)}
                      type="button"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <ModIcon className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate text-(--dt-font-size-body) text-foreground">
                          {t(mod.labelKey)}
                        </span>
                      </span>
                      <ArrowRight className="size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-(--dt-border-subtle) pt-5">
              <div className="flex flex-col gap-1.5">
                <Button
                  className="justify-start"
                  onClick={() =>
                    navigateToModule(navigate, 'process', { port: 8080, from: 'overview' })
                  }
                  size="xs"
                  variant="ghost"
                >
                  <ArrowRight className="size-3 text-muted-foreground" />
                  <span className="truncate">
                    {t('navigation:workbench.crossNavSampleProcess')}
                  </span>
                </Button>
                <Button
                  className="justify-start"
                  onClick={() =>
                    navigateToModule(navigate, 'monitor', { focus: 'network', from: 'overview' })
                  }
                  size="xs"
                  variant="ghost"
                >
                  <ArrowRight className="size-3 text-muted-foreground" />
                  <span className="truncate">
                    {t('navigation:workbench.crossNavSampleMonitor')}
                  </span>
                </Button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
