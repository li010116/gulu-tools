import { LayoutGrid, MonitorSmartphone } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BottomPanel,
  InspectorPanel,
  PageHeader,
  WorkspaceTabs,
  type WorkspaceTabItem,
} from '@/components/desktop';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { ResizablePanel, SplitPane, SplitPaneHandle } from '@/components/ui/resizable';
import { Switch } from '@/components/ui/switch';
import type { ViewportPreset } from '../registry/labTypes';
import { useComponentLabStore } from '../stores/useComponentLabStore';

const VIEWPORT_PRESETS: readonly ViewportPreset[] = [
  'auto',
  '800x600',
  '1024x768',
  '1280x800',
  '1440x900',
  '1920x1080',
];

export function LayoutLabStudio(): ReactElement {
  const { t } = useTranslation(['componentLab', 'common']);
  const viewportPreset = useComponentLabStore((s) => s.viewportPreset);
  const setViewportPreset = useComponentLabStore((s) => s.setViewportPreset);

  const [narrowMode, setNarrowMode] = useState<boolean>(false);
  const [longTextMode, setLongTextMode] = useState<boolean>(false);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [bottomOpen, setBottomOpen] = useState<boolean>(true);
  const [bottomTabId, setBottomTabId] = useState<string>('output');
  const [activeTabId, setActiveTabId] = useState<string>('tab-1');
  const [tabs, setTabs] = useState<readonly WorkspaceTabItem[]>([
    { id: 'tab-1', title: '127.0.0.1:8080', pinned: true, closable: false },
    { id: 'tab-2', title: 'GET /api/v2/health', dirty: true, closable: true },
    { id: 'tab-3', title: 'frpc.toml', closable: true },
  ]);

  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="space-y-4 p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <LayoutGrid className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-(--dt-font-size-section) text-foreground">
                {t('componentLab:layout.title')}
              </h3>
              <Badge variant="outline">{`DPR ${dpr.toFixed(2)}x`}</Badge>
            </div>
            <p className="text-muted-foreground text-(--dt-font-size-secondary)">
              {t('componentLab:layout.description')}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {VIEWPORT_PRESETS.map((preset) => (
              <Button
                key={preset}
                size="xs"
                variant={viewportPreset === preset ? 'default' : 'outline'}
                onClick={() => setViewportPreset(preset)}
              >
                {preset}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2 text-foreground">
            <Switch checked={narrowMode} onCheckedChange={setNarrowMode} />
            {t('componentLab:layout.narrowSidebar')}
          </label>
          <label className="flex items-center gap-2 text-foreground">
            <Switch checked={longTextMode} onCheckedChange={setLongTextMode} />
            {t('componentLab:layout.longTextOverflow')}
          </label>
          <label className="flex items-center gap-2 text-foreground">
            <Switch checked={inspectorOpen} onCheckedChange={setInspectorOpen} />
            {t('componentLab:layout.showInspector')}
          </label>
          <label className="flex items-center gap-2 text-foreground">
            <Switch checked={bottomOpen} onCheckedChange={setBottomOpen} />
            {t('componentLab:layout.showBottomPanel')}
          </label>
        </div>

        <p className="text-muted-foreground text-xs">
          <MonitorSmartphone
            className="mr-1 inline size-3.5 align-text-bottom"
            aria-hidden="true"
          />
          {t('componentLab:layout.dpiDisclaimer')}
        </p>
      </Panel>

      <div className="h-[460px] overflow-hidden rounded-(--dt-radius-md) border border-border bg-card">
        <div className="flex h-full flex-col">
          <WorkspaceTabs
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={setActiveTabId}
            onCreateTab={() => {
              const id = `tab-${tabs.length + 1}`;
              setTabs([...tabs, { id, title: `Workspace ${tabs.length + 1}`, closable: true }]);
              setActiveTabId(id);
            }}
            onCloseTab={(tabId) => {
              const next = tabs.filter((item) => item.id !== tabId);
              const fallback = next[0];
              if (fallback) {
                setTabs(next);
                if (activeTabId === tabId) setActiveTabId(fallback.id);
              }
            }}
          />

          <PageHeader
            compact={narrowMode}
            icon={LayoutGrid}
            title={
              longTextMode
                ? 'Extended Multi-Region Desktop Workspace Header Stress Sample For Overflow Validation'
                : t('componentLab:layout.samplePageTitle')
            }
            description={
              longTextMode
                ? 'Simulating long localized strings across narrow split panes, inspectors, and status columns.'
                : t('componentLab:layout.samplePageDesc')
            }
            breadcrumbs={[
              { label: 'Desktop Tools' },
              { label: 'Component Lab' },
              { label: longTextMode ? 'Responsive Split Workspace Boundary Test' : 'Layout Lab' },
            ]}
            statusSlot={<Badge variant="success">Live</Badge>}
            primaryActions={
              <Button size="xs" onClick={() => setInspectorOpen((prev) => !prev)}>
                {t('componentLab:layout.toggleInspector')}
              </Button>
            }
          />

          <div className="min-h-0 flex-1">
            <SplitPane orientation="vertical">
              <ResizablePanel defaultSize={bottomOpen ? '70%' : '100%'} minSize="35%">
                <SplitPane orientation="horizontal">
                  <ResizablePanel
                    defaultSize={narrowMode ? '20%' : '26%'}
                    minSize="15%"
                    maxSize="40%"
                  >
                    <div className="h-full border-border border-r bg-muted/20 p-3 text-xs">
                      <div className="mb-2 font-medium text-foreground">
                        {t('componentLab:layout.mockNav')}
                      </div>
                      <ul className="space-y-1 text-muted-foreground">
                        <li className="truncate rounded bg-primary/10 px-2 py-1 text-primary">
                          {longTextMode ? 'Active Navigation Entry With Long Text' : 'Workspace'}
                        </li>
                        <li className="truncate px-2 py-1">Diagnostics</li>
                        <li className="truncate px-2 py-1">Metrics</li>
                      </ul>
                    </div>
                  </ResizablePanel>
                  <SplitPaneHandle />
                  <ResizablePanel minSize="30%">
                    <div className="flex h-full flex-col justify-between p-4 text-xs">
                      <div className="space-y-2">
                        <div className="font-medium text-foreground">
                          {t('componentLab:layout.mainCanvas')}
                        </div>
                        <p className="text-muted-foreground">
                          {t('componentLab:layout.mainCanvasHint')}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline">{`Active tab: ${activeTabId}`}</Badge>
                        <Badge variant="outline">{`Viewport: ${viewportPreset}`}</Badge>
                      </div>
                    </div>
                  </ResizablePanel>
                  {inspectorOpen && (
                    <>
                      <SplitPaneHandle />
                      <ResizablePanel defaultSize="28%" minSize="18%" maxSize="45%">
                        <InspectorPanel
                          title={t('componentLab:layout.sampleInspector')}
                          selectedLabel={activeTabId}
                          onClose={() => setInspectorOpen(false)}
                        >
                          <div className="space-y-2 text-xs text-muted-foreground">
                            <p>{t('componentLab:layout.inspectorBody')}</p>
                          </div>
                        </InspectorPanel>
                      </ResizablePanel>
                    </>
                  )}
                </SplitPane>
              </ResizablePanel>

              {bottomOpen && (
                <>
                  <SplitPaneHandle />
                  <ResizablePanel defaultSize="30%" minSize="18%" maxSize="55%">
                    <BottomPanel
                      tabs={[
                        { id: 'output', label: 'Output' },
                        { id: 'events', label: 'Events' },
                      ]}
                      activeTabId={bottomTabId}
                      onSelectTab={setBottomTabId}
                      onClose={() => setBottomOpen(false)}
                    >
                      <div className="font-mono text-xs text-muted-foreground">
                        {`[layout-lab] tab=${activeTabId} viewport=${viewportPreset} dpr=${dpr.toFixed(2)}`}
                      </div>
                    </BottomPanel>
                  </ResizablePanel>
                </>
              )}
            </SplitPane>
          </div>
        </div>
      </div>
    </div>
  );
}
