import { BookOpen, Check, Code2, Copy, Terminal, X } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyValueList } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { sharedWebGLGlassEngine } from '@/shared/rendering';
import { useWindowStore } from '@/stores';
import { findLabComponentById } from '../registry/componentRegistry';
import type { LabBottomTab } from '../registry/labTypes';
import { useComponentLabStore } from '../stores/useComponentLabStore';

export function LabBottomPanel(): ReactElement {
  const { t } = useTranslation(['componentLab', 'common']);
  const activeSection = useComponentLabStore((s) => s.activeSection);
  const selectedComponentId = useComponentLabStore((s) => s.selectedComponentId);
  const selectedStoryId = useComponentLabStore((s) => s.selectedStoryId);
  const bottomTab = useComponentLabStore((s) => s.bottomTab);
  const propOverrides = useComponentLabStore((s) => s.propOverrides);
  const trackedWindows = useWindowStore((s) => s.windows);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const component =
    activeSection === 'ui-gallery' ? findLabComponentById(selectedComponentId) : undefined;
  const activeStory =
    component?.stories.find((st) => st.id === selectedStoryId) ?? component?.stories[0];
  const mergedProps = component
    ? {
        ...component.defaultProps,
        ...(activeStory?.props ?? {}),
        ...(propOverrides[component.id] ?? {}),
      }
    : {};

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      // Ignore clipboard write errors.
    }
  };

  const telemetry = sharedWebGLGlassEngine.getTelemetry();

  return (
    <section className="flex h-full min-h-0 flex-col rounded-(--dt-radius-xl) border border-(--dt-border-default) bg-(--dt-surface-base) shadow-(--dt-shadow-xs)">
      <div className="flex items-center justify-between border-b border-(--dt-border-subtle) px-3 py-1.5">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'code', icon: Code2, label: t('bottomPanel.tabs.code') },
              { id: 'props', icon: Terminal, label: t('bottomPanel.tabs.props') },
              { id: 'docs', icon: BookOpen, label: t('bottomPanel.tabs.docs') },
              { id: 'diagnostics', icon: Terminal, label: t('bottomPanel.tabs.diagnostics') },
            ] as const
          ).map((tab) => {
            const TabIcon = tab.icon;
            const active = bottomTab === tab.id;
            return (
              <Button
                key={tab.id}
                size="xs"
                variant={active ? 'secondary' : 'ghost'}
                onClick={() => useComponentLabStore.getState().setBottomTab(tab.id as LabBottomTab)}
              >
                <TabIcon aria-hidden="true" className="size-3.5" />
                {tab.label}
              </Button>
            );
          })}
        </div>

        <Button
          aria-label={t('common:actions.close')}
          size="icon-xs"
          variant="ghost"
          onClick={() => useComponentLabStore.getState().setBottomPanelOpen(false)}
        >
          <X aria-hidden="true" className="size-3.5" />
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1 p-3">
        {bottomTab === 'code' ? (
          component ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-muted-foreground">
                  {component.docs.importPath}
                </span>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    void copyText(
                      'snippet',
                      `${component.docs.importPath}\n\n${activeStory?.codeSnippet ?? ''}`,
                    )
                  }
                >
                  {copiedKey === 'snippet' ? (
                    <Check aria-hidden="true" className="size-3.5 text-(--dt-status-success)" />
                  ) : (
                    <Copy aria-hidden="true" className="size-3.5" />
                  )}
                  {t('common:actions.copy')}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-md border border-(--dt-border-subtle) bg-(--dt-surface-subtle) p-2.5 font-mono text-xs text-foreground">
                {activeStory?.codeSnippet ?? '// Select a component story'}
              </pre>
            </div>
          ) : (
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('bottomPanel.selectComponentHint')}
            </p>
          )
        ) : null}

        {bottomTab === 'props' ? (
          <pre className="overflow-x-auto rounded-md border border-(--dt-border-subtle) bg-(--dt-surface-subtle) p-2.5 font-mono text-xs text-foreground">
            {JSON.stringify(mergedProps, null, 2)}
          </pre>
        ) : null}

        {bottomTab === 'docs' ? (
          component ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <KeyValueList
                items={[
                  { key: t('docsPanel.useCases'), value: component.docs.useCases.join(' · ') },
                  {
                    key: t('docsPanel.limitations'),
                    value: component.docs.limitations.join(' · '),
                  },
                  {
                    key: t('docsPanel.dependencies'),
                    value: component.docs.dependencies.join(', '),
                    mono: true,
                  },
                ]}
                layout="stacked"
              />
              <KeyValueList
                items={[
                  { key: t('docsPanel.accessibility'), value: component.docs.accessibilityNotes },
                  {
                    key: t('docsPanel.matrixSupport'),
                    value: (
                      <div className="flex flex-wrap gap-1">
                        {component.docs.themeAware ? <Badge size="sm">Theme</Badge> : null}
                        {component.docs.densityAware ? <Badge size="sm">Density</Badge> : null}
                        {component.docs.i18nAware ? <Badge size="sm">i18n</Badge> : null}
                      </div>
                    ),
                  },
                  { key: t('docsPanel.license'), value: component.docs.license },
                ]}
                layout="stacked"
              />
            </div>
          ) : (
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('bottomPanel.selectComponentHint')}
            </p>
          )
        ) : null}

        {bottomTab === 'diagnostics' ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <KeyValueList
              items={[
                { key: 'WebGL Supported', value: String(telemetry.webglSupported), mono: true },
                { key: 'Active Contexts', value: String(telemetry.activeContextCount), mono: true },
              ]}
            />
            <KeyValueList
              items={[
                { key: 'Shader FPS', value: String(telemetry.fps), mono: true },
                { key: 'Render Scale', value: String(telemetry.renderScale), mono: true },
              ]}
            />
            <KeyValueList
              items={[
                { key: 'Tracked Windows', value: String(trackedWindows.length), mono: true },
                { key: 'Isolation', value: 'Scoped Sandbox + Private i18n', mono: true },
              ]}
            />
          </div>
        ) : null}
      </ScrollArea>
    </section>
  );
}
