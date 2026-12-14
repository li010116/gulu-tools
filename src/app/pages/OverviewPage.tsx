import {
  AppWindow,
  ArrowRight,
  Clock,
  ExternalLink,
  Home,
  LayoutGrid,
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
} from '@/app/navigation';
import { PageHeader, WorkspaceTabs, type WorkspaceTabItem } from '@/components/desktop';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { useLayoutStore, useSettingsStore, useWindowStore } from '@/stores';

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
      <PageHeader
        breadcrumbs={[{ label: t('common:app.name') }, { label: t('navigation:routes.overview') }]}
        description={t('navigation:descriptions.overview')}
        icon={Home}
        primaryActions={
          <div className="flex flex-wrap items-center gap-2">
            {isDeveloperRoutesAllowed(developerModeEnabled) ? (
              <Button onClick={() => navigate('/devtools')} size="sm" variant="default">
                <AppWindow className="size-3.5" />
                {t('navigation:workbench.openDevtools')}
              </Button>
            ) : null}
            <Button onClick={() => void resetLayout()} size="sm" variant="outline">
              <RotateCcw className="size-3.5" />
              {t('navigation:workbench.resetLayout')}
            </Button>
          </div>
        }
        secondaryActions={
          <div className="flex items-center gap-1.5">
            <Button
              onClick={() => void updateLayout({ inspectorOpen: !inspectorOpen })}
              size="sm"
              variant={inspectorOpen ? 'secondary' : 'outline'}
            >
              {t('navigation:statusBar.inspector')}
            </Button>
            <Button
              onClick={() => void updateLayout({ bottomPanelOpen: !bottomPanelOpen })}
              size="sm"
              variant={bottomPanelOpen ? 'secondary' : 'outline'}
            >
              {t('navigation:statusBar.bottomPanel')}
            </Button>
          </div>
        }
        statusSlot={<Badge variant="info">{t('navigation:workbench.shellReadyBadge')}</Badge>}
        title={t('navigation:routes.overview')}
      />

      <div className="space-y-(--dt-space-section) p-(--dt-space-page)">
        {/* Favorites & Recent Quick Launch */}
        <div className="grid grid-cols-1 gap-(--dt-space-panel) @3xl:grid-cols-2">
          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <Pin className="size-4 text-primary" />
                <span>{t('navigation:workbench.pinnedTitle')}</span>
              </span>
            }
          >
            {pinnedModules.length === 0 ? (
              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('navigation:workbench.pinnedEmpty')}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
                {pinnedModules.map((mod) => {
                  const ModIcon = mod.icon;
                  return (
                    <div
                      className="flex items-center justify-between gap-2 rounded-md border border-border/80 bg-(--dt-surface-subtle) px-3 py-2"
                      key={mod.id}
                    >
                      <button
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => navigate(mod.path)}
                        type="button"
                      >
                        <ModIcon className="size-4 shrink-0 text-primary" />
                        <span className="truncate font-medium text-(--dt-font-size-body) text-foreground">
                          {t(mod.labelKey)}
                        </span>
                      </button>
                      <Button
                        aria-label={t('navigation:sidebar.unpinFavorite')}
                        onClick={() => togglePinnedModule(mod.id)}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <PinOff className="size-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <Clock className="size-4 text-primary" />
                <span>{t('navigation:workbench.recentTitle')}</span>
              </span>
            }
          >
            <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
              {recentModules.map((mod) => {
                const ModIcon = mod.icon;
                return (
                  <button
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border/80 bg-(--dt-surface-subtle) px-3 py-2 text-left transition-colors hover:bg-(--dt-surface-hover) focus-visible:ring-2 focus-visible:ring-ring"
                    key={mod.id}
                    onClick={() => navigate(mod.path)}
                    type="button"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ModIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate text-(--dt-font-size-body) text-foreground">
                        {t(mod.labelKey)}
                      </span>
                    </span>
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>

        {/* All 7 Tool Modules Directory + Utility Window Launch */}
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <LayoutGrid className="size-4 text-primary" />
              <span>{t('navigation:workbench.modulesDirectoryTitle')}</span>
            </span>
          }
        >
          <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {businessModules.map((mod) => {
              const ModIcon = mod.icon;
              const isPinned = pinnedModuleIds.includes(mod.id);
              return (
                <div
                  className="flex min-w-0 flex-col justify-between gap-3 rounded-lg border border-border/80 bg-(--dt-surface-subtle) p-(--dt-space-panel)"
                  key={mod.id}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <ModIcon className="size-4 shrink-0 text-primary" />
                        <span className="truncate font-semibold text-(--dt-font-size-body) text-foreground">
                          {t(mod.labelKey)}
                        </span>
                      </div>
                      <Badge className="shrink-0" variant="outline">
                        {t('navigation:modulePlaceholder.plannedBadge')}
                      </Badge>
                    </div>
                    <p className="text-(--dt-font-size-caption) text-muted-foreground">
                      {t(mod.descriptionKey)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <Button onClick={() => navigate(mod.path)} size="xs" variant="default">
                        {t('navigation:workbench.openModule')}
                      </Button>
                      <Button
                        onClick={() =>
                          void openWindow({
                            kind: 'utility',
                            route: `/utility-window?target=${encodeURIComponent(mod.path)}&title=${encodeURIComponent(t(mod.labelKey))}`,
                            title: `${t('common:app.name')} — ${t(mod.labelKey)}`,
                          })
                        }
                        size="xs"
                        variant="outline"
                      >
                        <ExternalLink className="size-3" />
                        {t('navigation:workbench.openUtilityWindow')}
                      </Button>
                    </div>
                    <Button
                      aria-label={
                        isPinned
                          ? t('navigation:sidebar.unpinFavorite')
                          : t('navigation:sidebar.pinFavorite')
                      }
                      onClick={() => togglePinnedModule(mod.id)}
                      size="icon-xs"
                      variant="ghost"
                    >
                      {isPinned ? (
                        <PinOff className="size-3.5 text-primary" />
                      ) : (
                        <Pin className="size-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Cross-Module Navigation & WorkspaceTabs Verification */}
        <Panel
          actions={
            <div className="flex flex-wrap gap-1.5">
              <Button
                onClick={() =>
                  navigateToModule(navigate, 'process', { port: 8080, from: 'overview' })
                }
                size="xs"
                variant="outline"
              >
                {t('navigation:workbench.crossNavSampleProcess')}
              </Button>
              <Button
                onClick={() =>
                  navigateToModule(navigate, 'monitor', { focus: 'network', from: 'overview' })
                }
                size="xs"
                variant="outline"
              >
                {t('navigation:workbench.crossNavSampleMonitor')}
              </Button>
            </div>
          }
          title={t('navigation:workbench.workspaceTabsDemoTitle')}
        >
          <div className="overflow-hidden rounded-md border border-border/80">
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
                activeTab: demoTabs.find((x) => x.id === activeDemoTabId)?.title ?? activeDemoTabId,
                count: demoTabs.length,
              })}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
