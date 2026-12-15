import { Activity, Cpu, Play, RotateCcw, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/icons';
import { AnimatedNumber } from '@/components/motion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { sharedWebGLGlassEngine, type WebGLTelemetrySnapshot } from '@/shared/rendering';
import {
  invokeMonitorGetPerformanceTelemetry,
  isTauriRuntime,
  type MonitorPerformanceTelemetryDto,
} from '@/shared/ipc';
import { formatFileSize, formatLatencyMs } from '@/i18n/formatters';
import { useTaskStore, useWindowStore } from '@/stores';

type StressKind = 'buttons' | 'icons' | 'badges' | 'animated-numbers';

const MAX_STRESS_ITEMS = 200;

interface PerformanceMemoryLike {
  readonly usedJSHeapSize?: number;
  readonly totalJSHeapSize?: number;
}

export function PerformanceLabStudio(): ReactElement {
  const { t, i18n } = useTranslation(['componentLab', 'common']);
  const windowsCount = useWindowStore((s) => s.windows.length);
  const tasksCount = useTaskStore((s) => s.tasks.length);

  const [fps, setFps] = useState<number>(60);
  const [frameMs, setFrameMs] = useState<number>(16.7);
  const [longTasksCount, setLongTasksCount] = useState<number>(0);
  const [domNodesCount, setDomNodesCount] = useState<number>(0);
  const [heapMb, setHeapMb] = useState<number | null>(null);
  const [webglTelemetry, setWebglTelemetry] = useState<WebGLTelemetrySnapshot>(() =>
    sharedWebGLGlassEngine.getTelemetry(),
  );

  const [stressActive, setStressActive] = useState<boolean>(false);
  const [stressKind, setStressKind] = useState<StressKind>('buttons');
  const [stressCount, setStressCount] = useState<number>(48);
  const [autoTick, setAutoTick] = useState<boolean>(false);
  const [tickValue, setTickValue] = useState<number>(1);
  const [hostTelemetry, setHostTelemetry] = useState<MonitorPerformanceTelemetryDto | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return undefined;
    }
    let disposed = false;
    const poll = async () => {
      try {
        const res = await invokeMonitorGetPerformanceTelemetry();
        if (!disposed) {
          setHostTelemetry(res);
        }
      } catch {
        // Ignore transient IPC cancellation during teardown
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, []);
  const stressAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let lastSample = performance.now();
    let lastFrame = performance.now();

    const measure = (now: number) => {
      frames += 1;
      const dt = now - lastFrame;
      lastFrame = now;

      if (now - lastSample >= 600) {
        const elapsed = now - lastSample;
        const measuredFps = Math.round((frames * 1000) / elapsed);
        setFps(measuredFps);
        setFrameMs(Number(dt.toFixed(1)));
        setDomNodesCount(document.querySelectorAll('*').length);
        setWebglTelemetry(sharedWebGLGlassEngine.getTelemetry());

        const perfWithMemory = performance as Performance & { memory?: PerformanceMemoryLike };
        if (typeof perfWithMemory.memory?.usedJSHeapSize === 'number') {
          setHeapMb(Number((perfWithMemory.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1)));
        } else {
          setHeapMb(null);
        }

        frames = 0;
        lastSample = now;
      }

      rafId = window.requestAnimationFrame(measure);
    };

    rafId = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (
      typeof PerformanceObserver === 'undefined' ||
      !PerformanceObserver.supportedEntryTypes?.includes('longtask')
    ) {
      return undefined;
    }

    const observer = new PerformanceObserver((list) => {
      setLongTasksCount((prev) => prev + list.getEntries().length);
    });
    try {
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      return undefined;
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!stressActive || !autoTick) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setTickValue((prev) => (prev + 17) % 1000);
    }, 350);
    return () => window.clearInterval(timer);
  }, [stressActive, autoTick]);

  const stopStress = useCallback(() => {
    setStressActive(false);
    setAutoTick(false);
  }, []);

  useEffect(() => stopStress, [stopStress]);

  const boundedCount = Math.min(Math.max(12, stressCount), MAX_STRESS_ITEMS);

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="space-y-4 p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cpu className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-(--dt-font-size-section) text-foreground">
                {t('componentLab:performance.title')}
              </h3>
              <Badge variant="outline">{t('componentLab:performance.realTelemetryBadge')}</Badge>
            </div>
            <p className="text-muted-foreground text-(--dt-font-size-secondary)">
              {t('componentLab:performance.description')}
            </p>
          </div>
          <Button size="xs" variant="outline" onClick={() => setLongTasksCount(0)}>
            <RotateCcw className="size-3" aria-hidden="true" />
            {t('componentLab:performance.resetCounters')}
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <MetricTile label={t('componentLab:performance.fps')} value={`${fps} fps`} />
          <MetricTile label={t('componentLab:performance.frameTime')} value={`${frameMs} ms`} />
          <MetricTile
            label={t('componentLab:performance.longTasks')}
            value={String(longTasksCount)}
          />
          <MetricTile
            label={t('componentLab:performance.domNodes')}
            value={String(domNodesCount)}
          />
          <MetricTile
            label={t('componentLab:performance.jsHeap')}
            value={heapMb !== null ? `${heapMb} MB` : t('componentLab:performance.unavailable')}
          />
          <MetricTile
            label={t('componentLab:performance.webglSurfaces')}
            value={`${webglTelemetry.activeSurfaceCount} (${webglTelemetry.fps} fps)`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline">
            {t('componentLab:performance.windowsCount', { count: windowsCount })}
          </Badge>
          <Badge variant="outline">
            {t('componentLab:performance.tasksCount', { count: tasksCount })}
          </Badge>
          <Badge variant="outline">
            {`WebGL: ${webglTelemetry.webglSupported ? (webglTelemetry.contextLost ? 'Context Lost' : webglTelemetry.currentQuality) : 'Fallback'}`}
          </Badge>
          <span>{t('componentLab:performance.noFakeHardwareNotice')}</span>
        </div>

        {hostTelemetry ? (
          <div className="space-y-2 border-t border-(--dt-border-subtle) pt-3">
            <div className="text-xs font-medium text-foreground">
              {t('componentLab:performance.hostTitle')}
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <MetricTile
                label={t('componentLab:performance.hostCpu')}
                value={
                  hostTelemetry.cpuTotalPercent !== null
                    ? `${hostTelemetry.cpuTotalPercent.toFixed(1)}%`
                    : t('componentLab:performance.unavailable')
                }
              />
              <MetricTile
                label={t('componentLab:performance.hostMemory')}
                value={`${hostTelemetry.memoryUsedPercent.toFixed(1)}%`}
              />
              <MetricTile
                label={t('componentLab:performance.selfWorkingSet')}
                value={
                  hostTelemetry.selfWorkingSetBytes !== null
                    ? formatFileSize(hostTelemetry.selfWorkingSetBytes, i18n.language)
                    : t('componentLab:performance.unavailable')
                }
              />
              <MetricTile
                label={t('componentLab:performance.webviewWorkingSet')}
                value={`${formatFileSize(hostTelemetry.webviewWorkingSetBytes, i18n.language)} (${hostTelemetry.webviewProcessCount})`}
              />
              <MetricTile
                label={t('componentLab:performance.collectorLatency')}
                value={formatLatencyMs(hostTelemetry.collectorAvgMs, i18n.language)}
              />
              <MetricTile
                label={t('componentLab:performance.sqliteHistoryDb')}
                value={`${formatFileSize(hostTelemetry.dbSizeBytes, i18n.language)} (${hostTelemetry.dbRawRows})`}
              />
            </div>
          </div>
        ) : null}
      </Panel>

      <Panel className="space-y-4 p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-sm text-foreground">
            {t('componentLab:performance.stressBenchTitle')}
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            {!stressActive ? (
              <Button size="sm" onClick={() => setStressActive(true)}>
                <Play className="size-3.5" aria-hidden="true" />
                {t('componentLab:performance.startStress')}
              </Button>
            ) : (
              <Button size="sm" variant="destructive" onClick={stopStress}>
                <Square className="size-3.5" aria-hidden="true" />
                {t('componentLab:performance.stopStress')}
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <div className="text-xs text-muted-foreground">
              {t('componentLab:performance.stressType')}
            </div>
            <Select value={stressKind} onValueChange={(v) => setStressKind(v as StressKind)}>
              <SelectTrigger size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="buttons">Button ({boundedCount})</SelectItem>
                <SelectItem value="icons">Icon ({boundedCount})</SelectItem>
                <SelectItem value="badges">Badge ({boundedCount})</SelectItem>
                <SelectItem value="animated-numbers">AnimatedNumber ({boundedCount})</SelectItem>
              </SelectPopup>
            </Select>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{t('componentLab:performance.itemCount')}</span>
              <span className="font-mono tabular-nums">{`${boundedCount} / ${MAX_STRESS_ITEMS}`}</span>
            </div>
            <Slider
              value={boundedCount}
              min={12}
              max={MAX_STRESS_ITEMS}
              step={12}
              onValueChange={(next) => {
                const numeric = Array.isArray(next) ? next[0] : next;
                setStressCount(Number(numeric));
              }}
            />
          </div>

          <div className="flex items-end">
            <label className="flex items-center gap-2 text-xs text-foreground">
              <Switch checked={autoTick} onCheckedChange={setAutoTick} disabled={!stressActive} />
              {t('componentLab:performance.autoTick')}
            </label>
          </div>
        </div>

        <div
          ref={stressAreaRef}
          className="max-h-56 overflow-y-auto rounded-(--dt-radius-md) border border-border bg-muted/20 p-3"
        >
          {!stressActive ? (
            <p className="text-xs text-muted-foreground">
              {t('componentLab:performance.stressIdleHint', { max: MAX_STRESS_ITEMS })}
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: boundedCount }, (_, idx) => {
                if (stressKind === 'buttons') {
                  return (
                    <Button key={idx} size="xs" variant="outline">
                      {`#${idx + 1}`}
                    </Button>
                  );
                }
                if (stressKind === 'icons') {
                  return (
                    <span
                      key={idx}
                      className="inline-flex size-6 items-center justify-center rounded border border-border bg-card"
                    >
                      <Icon icon={Activity} size="xs" />
                    </span>
                  );
                }
                if (stressKind === 'badges') {
                  return (
                    <Badge key={idx} variant={idx % 2 === 0 ? 'outline' : 'secondary'}>
                      {`Node ${idx + 1}`}
                    </Badge>
                  );
                }
                return (
                  <span
                    key={idx}
                    className="rounded border border-border bg-card px-2 py-0.5 font-mono text-xs tabular-nums"
                  >
                    <AnimatedNumber value={tickValue + idx} />
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}

function MetricTile({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}): ReactElement {
  return (
    <div className="rounded-(--dt-radius-md) border border-border bg-card p-3">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="mt-1 truncate font-semibold font-mono text-sm text-foreground tabular-nums">
        {value}
      </div>
    </div>
  );
}
