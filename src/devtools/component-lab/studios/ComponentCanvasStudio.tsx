import { Star } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import {
  PLANNED_FUTURE_COMPONENTS,
  findLabComponentById,
  getRegisteredLabComponents,
} from '../registry/componentRegistry';
import { useComponentLabStore } from '../stores/useComponentLabStore';

export function ComponentCanvasStudio({
  portalContainer,
}: {
  readonly portalContainer: HTMLElement | null;
}): ReactElement {
  const { t } = useTranslation('componentLab');
  const selectedComponentId = useComponentLabStore((s) => s.selectedComponentId);
  const selectedStoryId = useComponentLabStore((s) => s.selectedStoryId);
  const propOverrides = useComponentLabStore((s) => s.propOverrides);
  const favorites = useComponentLabStore((s) => s.favorites);
  const [viewMode, setViewMode] = useState<'canvas' | 'matrix' | 'planned'>('canvas');

  const allComponents = getRegisteredLabComponents();
  const component = findLabComponentById(selectedComponentId) ?? allComponents[0]!;
  const activeStory =
    component.stories.find((st) => st.id === selectedStoryId) ?? component.stories[0]!;
  const mergedProps: Record<string, unknown> = {
    ...component.defaultProps,
    ...(activeStory?.props ?? {}),
    ...(propOverrides[component.id] ?? {}),
  };
  const isFav = favorites.includes(component.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-(--dt-font-size-section)">{component.name}</h2>
            <Badge size="sm" variant="outline">
              {component.source}
            </Badge>
            <Badge size="sm" variant="info">
              {component.docs.developmentStatus}
            </Badge>
          </div>
          <p className="text-(--dt-font-size-caption) text-muted-foreground">
            {component.description}
          </p>
        </div>

        <Button
          aria-pressed={isFav}
          size="xs"
          variant={isFav ? 'secondary' : 'outline'}
          onClick={() => useComponentLabStore.getState().toggleFavorite(component.id)}
        >
          <Star
            aria-hidden="true"
            className={
              isFav ? 'size-3.5 fill-(--dt-status-warning) text-(--dt-status-warning)' : 'size-3.5'
            }
          />
          {isFav ? t('canvas.favorited') : t('canvas.favorite')}
        </Button>
      </div>

      <Tabs
        value={viewMode}
        onValueChange={(val) => setViewMode(val as 'canvas' | 'matrix' | 'planned')}
      >
        <TabsList>
          <TabsTab value="canvas">{t('canvas.tabs.canvas')}</TabsTab>
          <TabsTab value="matrix">
            {t('canvas.tabs.stateMatrix')} ({component.stateMatrix.length})
          </TabsTab>
          <TabsTab value="planned">
            {t('canvas.tabs.planned')} ({PLANNED_FUTURE_COMPONENTS.length})
          </TabsTab>
        </TabsList>

        <TabsPanel value="canvas">
          <div className="space-y-3 pt-2">
            {component.stories.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('canvas.storiesLabel')}:
                </span>
                {component.stories.map((story) => (
                  <Button
                    key={story.id}
                    size="xs"
                    variant={activeStory.id === story.id ? 'default' : 'outline'}
                    onClick={() => useComponentLabStore.getState().selectStory(story.id)}
                  >
                    {story.name}
                  </Button>
                ))}
              </div>
            ) : null}

            <Panel className="min-h-40 p-5">
              {component.render(mergedProps, { portalContainer })}
            </Panel>

            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {activeStory.description}
            </p>
          </div>
        </TabsPanel>

        <TabsPanel value="matrix">
          <div className="space-y-3 pt-2">
            <Alert variant="info">
              <AlertTitle>{t('canvas.matrixNoticeTitle')}</AlertTitle>
              <AlertDescription>{t('canvas.matrixNoticeDesc')}</AlertDescription>
            </Alert>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {component.stateMatrix.map((preset) => {
                const stateProps = {
                  ...mergedProps,
                  ...preset.propsPatch,
                };
                return (
                  <Panel key={preset.state} className="space-y-2.5 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-(--dt-font-size-caption)">
                        {preset.label}
                      </span>
                      <div className="flex items-center gap-1">
                        {preset.simulatedVisual ? (
                          <Badge size="sm" variant="warning">
                            {t('canvas.simulatedVisualBadge')}
                          </Badge>
                        ) : (
                          <Badge size="sm" variant="success">
                            {t('canvas.realStateBadge')}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="rounded-md border border-(--dt-border-subtle) bg-(--dt-surface-subtle)/40 p-3">
                      {component.render(stateProps, {
                        portalContainer,
                        simulatedState: preset.simulatedVisual ? preset.state : undefined,
                      })}
                    </div>

                    {preset.note ? (
                      <p className="text-[11px] text-muted-foreground">{preset.note}</p>
                    ) : null}
                  </Panel>
                );
              })}
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="planned">
          <div className="space-y-2 pt-2">
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('canvas.plannedDesc')}
            </p>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {PLANNED_FUTURE_COMPONENTS.map((item) => (
                <Panel key={item.name} className="space-y-1 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-(--dt-font-size-body)">{item.name}</span>
                    <Badge size="sm" variant="secondary">
                      {item.targetTask}
                    </Badge>
                  </div>
                  <div className="text-(--dt-font-size-caption) text-muted-foreground">
                    {item.category} · {item.reason}
                  </div>
                </Panel>
              ))}
            </div>
          </div>
        </TabsPanel>
      </Tabs>
    </div>
  );
}
