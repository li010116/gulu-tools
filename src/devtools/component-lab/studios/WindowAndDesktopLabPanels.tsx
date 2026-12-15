import { AppWindow, ShieldAlert, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { IpcVerifyPage } from '@/app/pages/IpcVerifyPage';
import { DesktopIntegrationSection } from '@/app/pages/devtools/DesktopIntegrationSection';
import { WindowManagerPreviewSection } from '@/app/pages/devtools/WindowManagerPreviewSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { useWindowStore } from '@/stores';

export function WindowLabPanel(): ReactElement {
  const { t } = useTranslation(['componentLab']);
  const openWindow = useWindowStore((s) => s.openWindow);
  const closeWindow = useWindowStore((s) => s.closeWindow);
  const trackedLabelsRef = useRef<Set<string>>(new Set());
  const [trackedLabels, setTrackedLabels] = useState<readonly string[]>([]);

  const cleanupTrackedWindows = useCallback(async () => {
    const labels = Array.from(trackedLabelsRef.current);
    trackedLabelsRef.current.clear();
    setTrackedLabels([]);
    for (const label of labels) {
      if (label !== 'main') {
        await closeWindow(label).catch(() => undefined);
      }
    }
  }, [closeWindow]);

  useEffect(() => {
    const trackedSet = trackedLabelsRef.current;
    return () => {
      const labels = Array.from(trackedSet);
      trackedSet.clear();
      for (const label of labels) {
        if (label !== 'main') {
          void closeWindow(label).catch(() => undefined);
        }
      }
    };
  }, [closeWindow]);

  const handleSpawnTrackedWindow = async () => {
    const label = `lab-test-${Date.now().toString(36)}`;
    const result = await openWindow({
      kind: 'utility',
      label,
      route: '/theme-window',
      title: 'Component Lab Test Window',
      width: 480,
      height: 360,
    });
    if (result) {
      trackedLabelsRef.current.add(result.label);
      setTrackedLabels(Array.from(trackedLabelsRef.current));
    }
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <AppWindow className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-(--dt-font-size-section) text-foreground">
                {t('componentLab:windows.labBannerTitle')}
              </h3>
              <Badge variant="outline">
                {t('componentLab:windows.trackedCount', { count: trackedLabels.length })}
              </Badge>
            </div>
            <p className="text-muted-foreground text-(--dt-font-size-secondary)">
              {t('componentLab:windows.labBannerDesc')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void handleSpawnTrackedWindow()}>
              <AppWindow className="size-3.5" aria-hidden="true" />
              {t('componentLab:windows.spawnTrackedWindow')}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={trackedLabels.length === 0}
              onClick={() => void cleanupTrackedWindows()}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              {t('componentLab:windows.cleanupTracked')}
            </Button>
          </div>
        </div>
      </Panel>

      <WindowManagerPreviewSection />
    </div>
  );
}

export function DesktopLabPanel(): ReactElement {
  const { t } = useTranslation(['componentLab']);

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="p-(--dt-space-panel)">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="font-semibold text-sm text-foreground">
              {t('componentLab:desktop.safetyTitle')}
            </h3>
            <p className="text-muted-foreground text-xs">
              {t('componentLab:desktop.safetyDescription')}
            </p>
          </div>
        </div>
      </Panel>

      <DesktopIntegrationSection />
      <IpcVerifyPage />
    </div>
  );
}
