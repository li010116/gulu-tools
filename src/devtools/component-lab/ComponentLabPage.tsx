import {
  Accessibility,
  AppWindow,
  Box,
  Cpu,
  FlaskConical,
  Globe2,
  Grid2x2,
  Layers,
  LayoutGrid,
  Palette,
  PanelBottom,
  PanelRight,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  SquareCode,
  Star,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, type ElementType, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/desktop';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input-extras';
import { ResizablePanel, SplitPane, SplitPaneHandle } from '@/components/ui/resizable';
import { ScrollArea } from '@/components/ui/scroll-area';
import { translateDynamicKey } from '@/i18n';
import { cn } from '@/shared/utils/cn';
import { LabBottomPanel } from './inspectors/LabBottomPanel';
import { LabInspectorPanel } from './inspectors/LabInspectorPanel';
import { PreviewSandbox } from './preview/PreviewSandbox';
import { PreviewToolbar } from './preview/PreviewToolbar';
import { getRegisteredLabComponents } from './registry/componentRegistry';
import { LAB_SECTIONS, LAB_SECTION_GROUPS } from './registry/labSections';
import type { LabSectionId } from './registry/labTypes';
import { useComponentLabStore } from './stores/useComponentLabStore';
import { AccessibilityLabStudio } from './studios/AccessibilityLabStudio';
import { ComponentCanvasStudio } from './studios/ComponentCanvasStudio';
import { DensityStudioPanel } from './studios/DensityStudioPanel';
import { DevlGalleryStudio } from './studios/DevlGalleryStudio';
import { IconStudioPanel } from './studios/IconStudioPanel';
import { LayoutLabStudio } from './studios/LayoutLabStudio';
import { LocalizationLabStudio } from './studios/LocalizationLabStudio';
import { MaterialStudioPanel } from './studios/MaterialStudioPanel';
import { MotionStudioPanel } from './studios/MotionStudioPanel';
import { OverviewStudio } from './studios/OverviewStudio';
import { PerformanceLabStudio } from './studios/PerformanceLabStudio';
import { ShaderPlaygroundStudio } from './studios/ShaderPlaygroundStudio';
import { ThemeStudioPanel } from './studios/ThemeStudioPanel';
import { TokenExplorerStudio } from './studios/TokenExplorerStudio';
import { DesktopLabPanel, WindowLabPanel } from './studios/WindowAndDesktopLabPanels';

export interface ComponentLabPageProps {
  readonly initialSection?: LabSectionId;
}

const SECTION_ICONS: Readonly<Record<LabSectionId, ElementType>> = {
  overview: FlaskConical,
  tokens: SlidersHorizontal,
  themes: Palette,
  density: Grid2x2,
  'ui-gallery': Box,
  'devl-gallery': SquareCode,
  icons: Sparkles,
  motion: Wand2,
  materials: Layers,
  shaders: Sparkles,
  localization: Globe2,
  accessibility: Accessibility,
  layout: LayoutGrid,
  windows: AppWindow,
  desktop: AppWindow,
  performance: Cpu,
};

export function ComponentLabPage({ initialSection }: ComponentLabPageProps): ReactElement {
  const { t } = useTranslation(['componentLab', 'common']);

  const activeSection = useComponentLabStore((s) => s.activeSection);
  const setActiveSection = useComponentLabStore((s) => s.setActiveSection);
  const searchQuery = useComponentLabStore((s) => s.searchQuery);
  const setSearchQuery = useComponentLabStore((s) => s.setSearchQuery);
  const selectedComponentId = useComponentLabStore((s) => s.selectedComponentId);
  const selectComponent = useComponentLabStore((s) => s.selectComponent);
  const favorites = useComponentLabStore((s) => s.favorites);

  const inspectorOpen = useComponentLabStore((s) => s.inspectorOpen);
  const setInspectorOpen = useComponentLabStore((s) => s.setInspectorOpen);
  const bottomPanelOpen = useComponentLabStore((s) => s.bottomPanelOpen);
  const setBottomPanelOpen = useComponentLabStore((s) => s.setBottomPanelOpen);
  const fullscreenPreview = useComponentLabStore((s) => s.fullscreenPreview);
  const setFullscreenPreview = useComponentLabStore((s) => s.setFullscreenPreview);
  const resetLabLayout = useComponentLabStore((s) => s.resetLabLayout);

  const sandboxTheme = useComponentLabStore((s) => s.sandboxTheme);
  const sandboxDensity = useComponentLabStore((s) => s.sandboxDensity);
  const sandboxLocale = useComponentLabStore((s) => s.sandboxLocale);
  const sandboxMotion = useComponentLabStore((s) => s.sandboxMotion);
  const sandboxMaterial = useComponentLabStore((s) => s.sandboxMaterial);
  const viewportPreset = useComponentLabStore((s) => s.viewportPreset);
  const customWidth = useComponentLabStore((s) => s.customWidth);
  const customHeight = useComponentLabStore((s) => s.customHeight);
  const backgroundKind = useComponentLabStore((s) => s.backgroundKind);
  const showBoundaries = useComponentLabStore((s) => s.showBoundaries);
  const showGrid = useComponentLabStore((s) => s.showGrid);
  const remountKey = useComponentLabStore((s) => s.remountKey);

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection, setActiveSection]);

  useEffect(() => {
    if (!fullscreenPreview) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFullscreenPreview(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenPreview, setFullscreenPreview]);

  const registeredComponents = getRegisteredLabComponents();

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchingSections = useMemo(() => {
    if (!normalizedQuery) return LAB_SECTIONS;
    return LAB_SECTIONS.filter((section) => {
      const title = translateDynamicKey(section.titleKey).toLowerCase();
      const desc = translateDynamicKey(section.descriptionKey).toLowerCase();
      return (
        section.id.includes(normalizedQuery) ||
        title.includes(normalizedQuery) ||
        desc.includes(normalizedQuery) ||
        section.keywords.some((kw) => kw.toLowerCase().includes(normalizedQuery))
      );
    });
  }, [normalizedQuery]);

  const matchingComponents = useMemo(() => {
    if (!normalizedQuery) return [];
    return registeredComponents.filter((entry) => {
      const title = entry.name.toLowerCase();
      const desc = entry.description.toLowerCase();
      return (
        entry.id.toLowerCase().includes(normalizedQuery) ||
        title.includes(normalizedQuery) ||
        desc.includes(normalizedQuery) ||
        entry.category.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [normalizedQuery, registeredComponents]);

  const currentSectionMeta = LAB_SECTIONS.find((s) => s.id === activeSection) ?? LAB_SECTIONS[0];

  const renderActiveStudio = (portalContainer: HTMLElement | null): ReactElement => {
    switch (activeSection) {
      case 'overview':
        return <OverviewStudio />;
      case 'tokens':
        return <TokenExplorerStudio />;
      case 'themes':
        return <ThemeStudioPanel />;
      case 'density':
        return <DensityStudioPanel />;
      case 'ui-gallery':
        return <ComponentCanvasStudio portalContainer={portalContainer} />;
      case 'devl-gallery':
        return <DevlGalleryStudio />;
      case 'icons':
        return <IconStudioPanel portalContainer={portalContainer} />;
      case 'motion':
        return <MotionStudioPanel portalContainer={portalContainer} />;
      case 'materials':
        return <MaterialStudioPanel portalContainer={portalContainer} />;
      case 'shaders':
        return <ShaderPlaygroundStudio />;
      case 'localization':
        return <LocalizationLabStudio portalContainer={portalContainer} />;
      case 'accessibility':
        return <AccessibilityLabStudio portalContainer={portalContainer} />;
      case 'layout':
        return <LayoutLabStudio />;
      case 'windows':
        return <WindowLabPanel />;
      case 'desktop':
        return <DesktopLabPanel />;
      case 'performance':
        return <PerformanceLabStudio />;
    }
  };

  const sandboxNode = (
    <PreviewSandbox
      sandboxTheme={sandboxTheme}
      sandboxDensity={sandboxDensity}
      sandboxLocale={sandboxLocale}
      sandboxMotion={sandboxMotion}
      sandboxMaterial={sandboxMaterial}
      viewportPreset={viewportPreset}
      customWidth={customWidth}
      customHeight={customHeight}
      backgroundKind={backgroundKind}
      showBoundaries={showBoundaries}
      showGrid={showGrid}
      remountKey={remountKey}
      fullscreen={fullscreenPreview}
      className="h-full min-h-0"
    >
      {(portalContainer) => renderActiveStudio(portalContainer)}
    </PreviewSandbox>
  );

  if (fullscreenPreview) {
    return (
      <div className="fixed inset-0 z-(--dt-z-modal) flex flex-col gap-2 bg-background p-3">
        <PreviewToolbar />
        <div className="min-h-0 flex-1">{sandboxNode}</div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 p-(--dt-space-page)">
      <PageHeader
        compact
        icon={FlaskConical}
        title={t('componentLab:header.title')}
        description={t('componentLab:header.description')}
        breadcrumbs={[
          { label: t('componentLab:header.breadcrumbApp') },
          { label: t('componentLab:header.title') },
          {
            label: translateDynamicKey(
              currentSectionMeta?.titleKey ?? 'componentLab:sections.overview.title',
            ),
          },
        ]}
        statusSlot={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">{t('componentLab:header.devOnlyBadge')}</Badge>
            <Badge variant="outline">{t('componentLab:header.isolatedBadge')}</Badge>
          </div>
        }
        primaryActions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant={inspectorOpen ? 'default' : 'outline'}
              onClick={() => setInspectorOpen(!inspectorOpen)}
            >
              <PanelRight className="size-3.5" aria-hidden="true" />
              {t('componentLab:header.toggleInspector')}
            </Button>
            <Button
              size="xs"
              variant={bottomPanelOpen ? 'default' : 'outline'}
              onClick={() => setBottomPanelOpen(!bottomPanelOpen)}
            >
              <PanelBottom className="size-3.5" aria-hidden="true" />
              {t('componentLab:header.toggleBottomPanel')}
            </Button>
            <Button size="xs" variant="ghost" onClick={resetLabLayout}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {t('componentLab:header.resetLayout')}
            </Button>
          </div>
        }
      />

      <div className="min-h-0 flex-1">
        <SplitPane orientation="horizontal">
          <ResizablePanel defaultSize="21%" minSize="16%" maxSize="30%">
            <aside className="flex h-full min-h-0 flex-col rounded-(--dt-radius-xl) border border-(--dt-border-default) bg-(--dt-surface-base) shadow-(--dt-shadow-xs)">
              <div className="border-b border-(--dt-border-subtle) p-2.5">
                <SearchInput
                  size="sm"
                  value={searchQuery}
                  onValueChange={setSearchQuery}
                  placeholder={t('componentLab:nav.searchPlaceholder')}
                  aria-label={t('componentLab:nav.searchPlaceholder')}
                />
              </div>

              <ScrollArea className="min-h-0 flex-1">
                <div className="space-y-3 p-2.5">
                  {matchingComponents.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 font-medium text-[11px] text-muted-foreground uppercase tracking-wider">
                        {t('componentLab:nav.matchingComponents')}
                      </div>
                      {matchingComponents.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => {
                            selectComponent(entry.id, entry.stories[0]?.id);
                            setActiveSection('ui-gallery');
                          }}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-(--dt-radius-md) px-2.5 py-1.5 text-left text-xs transition-colors',
                            activeSection === 'ui-gallery' && selectedComponentId === entry.id
                              ? 'bg-primary/12 font-medium text-primary'
                              : 'text-foreground hover:bg-muted/60',
                          )}
                        >
                          <span className="truncate">{entry.name}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {entry.source}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  )}

                  {LAB_SECTION_GROUPS.map((group) => {
                    const groupSections = matchingSections.filter((sec) => sec.group === group.id);
                    if (groupSections.length === 0) return null;
                    return (
                      <div key={group.id} className="space-y-1">
                        <div className="px-2 font-medium text-[11px] text-muted-foreground uppercase tracking-wider">
                          {translateDynamicKey(group.labelKey)}
                        </div>
                        {groupSections.map((sec) => {
                          const IconComp = SECTION_ICONS[sec.id];
                          const isActive = activeSection === sec.id;
                          return (
                            <button
                              key={sec.id}
                              type="button"
                              onClick={() => setActiveSection(sec.id)}
                              className={cn(
                                'flex w-full items-center gap-2 rounded-(--dt-radius-md) px-2.5 py-1.5 text-left text-xs transition-colors',
                                isActive
                                  ? 'bg-primary/12 font-medium text-primary'
                                  : 'text-foreground hover:bg-muted/60',
                              )}
                            >
                              <IconComp className="size-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">{translateDynamicKey(sec.titleKey)}</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}

                  {favorites.length > 0 && !normalizedQuery && (
                    <div className="space-y-1 border-t border-(--dt-border-subtle) pt-2.5">
                      <div className="flex items-center gap-1 px-2 font-medium text-[11px] text-muted-foreground uppercase tracking-wider">
                        <Star className="size-3 text-amber-500" aria-hidden="true" />
                        {t('componentLab:nav.favorites')}
                      </div>
                      <div className="flex flex-wrap gap-1 px-1.5">
                        {favorites.slice(0, 6).map((favId) => {
                          const entry = registeredComponents.find((c) => c.id === favId);
                          if (!entry) return null;
                          return (
                            <Button
                              key={favId}
                              size="xs"
                              variant={
                                activeSection === 'ui-gallery' && selectedComponentId === favId
                                  ? 'default'
                                  : 'outline'
                              }
                              onClick={() => {
                                selectComponent(favId, entry.stories[0]?.id);
                                setActiveSection('ui-gallery');
                              }}
                            >
                              {entry.name}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </aside>
          </ResizablePanel>

          <SplitPaneHandle />

          <ResizablePanel minSize="40%">
            <div className="flex h-full min-h-0 flex-col gap-2 pl-2">
              <PreviewToolbar />

              <div className="min-h-0 flex-1">
                <SplitPane orientation="vertical">
                  <ResizablePanel defaultSize={bottomPanelOpen ? '70%' : '100%'} minSize="35%">
                    {sandboxNode}
                  </ResizablePanel>
                  {bottomPanelOpen && (
                    <>
                      <SplitPaneHandle />
                      <ResizablePanel defaultSize="30%" minSize="18%" maxSize="50%">
                        <div className="h-full pt-2">
                          <LabBottomPanel />
                        </div>
                      </ResizablePanel>
                    </>
                  )}
                </SplitPane>
              </div>
            </div>
          </ResizablePanel>

          {inspectorOpen && (
            <>
              <SplitPaneHandle />
              <ResizablePanel defaultSize="24%" minSize="18%" maxSize="35%">
                <div className="h-full pl-2">
                  <LabInspectorPanel />
                </div>
              </ResizablePanel>
            </>
          )}
        </SplitPane>
      </div>
    </div>
  );
}
