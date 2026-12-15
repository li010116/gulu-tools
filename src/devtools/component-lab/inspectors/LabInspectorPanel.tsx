import { SlidersHorizontal, X } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyValueList } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { PropControlsPanel } from '../controls/PropControlsPanel';
import { findLabComponentById } from '../registry/componentRegistry';
import { useComponentLabStore } from '../stores/useComponentLabStore';

export function LabInspectorPanel(): ReactElement {
  const { t } = useTranslation(['componentLab', 'common']);
  const activeSection = useComponentLabStore((s) => s.activeSection);
  const selectedComponentId = useComponentLabStore((s) => s.selectedComponentId);
  const selectedStoryId = useComponentLabStore((s) => s.selectedStoryId);
  const propOverrides = useComponentLabStore((s) => s.propOverrides);
  const sandboxTheme = useComponentLabStore((s) => s.sandboxTheme);
  const sandboxDensity = useComponentLabStore((s) => s.sandboxDensity);
  const sandboxLocale = useComponentLabStore((s) => s.sandboxLocale);
  const sandboxMotion = useComponentLabStore((s) => s.sandboxMotion);
  const sandboxMaterial = useComponentLabStore((s) => s.sandboxMaterial);
  const viewportPreset = useComponentLabStore((s) => s.viewportPreset);
  const recentPresets = useComponentLabStore((s) => s.recentPresets);

  const component =
    activeSection === 'ui-gallery' ? findLabComponentById(selectedComponentId) : undefined;
  const activeStory =
    component?.stories.find((st) => st.id === selectedStoryId) ?? component?.stories[0];
  const mergedProps: Record<string, unknown> = component
    ? {
        ...component.defaultProps,
        ...(activeStory?.props ?? {}),
        ...(propOverrides[component.id] ?? {}),
      }
    : {};

  return (
    <aside className="flex h-full min-h-0 flex-col rounded-(--dt-radius-xl) border border-(--dt-border-default) bg-(--dt-surface-base) shadow-(--dt-shadow-xs)">
      <div className="flex items-center justify-between border-b border-(--dt-border-subtle) px-3 py-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal aria-hidden="true" className="size-3.5 text-(--dt-brand-primary)" />
          <span className="font-medium text-(--dt-font-size-body)">{t('inspector.title')}</span>
        </div>
        <Button
          aria-label={t('common:actions.close')}
          size="icon-xs"
          variant="ghost"
          onClick={() => useComponentLabStore.getState().setInspectorOpen(false)}
        >
          <X aria-hidden="true" className="size-3.5" />
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-4 p-3">
          {component ? (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-(--dt-font-size-body)">{component.name}</span>
                  <Badge size="sm" variant="outline">
                    {component.source}
                  </Badge>
                </div>
                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {component.description}
                </p>
              </div>

              <PropControlsPanel
                component={component}
                values={mergedProps}
                onChangeProp={(name, val) =>
                  useComponentLabStore.getState().setComponentProp(component.id, name, val)
                }
                onReset={() => useComponentLabStore.getState().resetComponentProps(component.id)}
              />

              <KeyValueList
                items={[
                  { key: t('inspector.sourcePath'), value: component.docs.sourcePath, mono: true },
                  { key: t('inspector.license'), value: component.docs.license },
                  {
                    key: t('inspector.status'),
                    value: component.docs.developmentStatus,
                  },
                ]}
                layout="stacked"
              />
            </>
          ) : (
            <div className="space-y-3">
              <div className="font-medium text-(--dt-font-size-body)">
                {t('inspector.sandboxStateTitle')}
              </div>
              <KeyValueList
                items={[
                  { key: t('toolbar.theme'), value: sandboxTheme },
                  { key: t('toolbar.density'), value: sandboxDensity },
                  { key: t('toolbar.locale'), value: sandboxLocale },
                  { key: t('toolbar.motion'), value: sandboxMotion },
                  { key: t('toolbar.material'), value: sandboxMaterial },
                  { key: t('toolbar.viewport'), value: viewportPreset },
                ]}
                layout="horizontal"
              />
            </div>
          )}

          {recentPresets.length > 0 ? (
            <div className="space-y-1.5">
              <div className="font-medium text-(--dt-font-size-caption) text-muted-foreground">
                {t('inspector.savedPresets')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentPresets.map((preset) => (
                  <Button
                    key={preset.id}
                    size="xs"
                    variant="outline"
                    onClick={() => useComponentLabStore.getState().applySavedPreset(preset)}
                  >
                    {preset.name}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </ScrollArea>
    </aside>
  );
}
