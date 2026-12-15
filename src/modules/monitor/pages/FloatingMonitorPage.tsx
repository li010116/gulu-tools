import { listen } from '@tauri-apps/api/event';
import { ArrowDown, ArrowUp, ExternalLink, MousePointerClick, Pin, PinOff, X } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkline } from '@/components/charts';
import { Button } from '@/components/ui/button';
import { formatNetworkRate } from '@/i18n/formatters';
import {
  invokeWindowClose,
  invokeWindowOpen,
  invokeWindowSetAlwaysOnTop,
  invokeWindowSetIgnoreCursorEvents,
  isTauriRuntime,
} from '@/shared/ipc';
import { attachMonitorSubscriber, useMonitorStore } from '../stores/useMonitorStore';
import type { FloatingMonitorStyle } from '../types/monitorTypes';

export function FloatingMonitorPage(): ReactElement {
  const { t, i18n } = useTranslation('monitor');
  const latestSample = useMonitorStore((s) => s.latestSample);
  const liveSeries = useMonitorStore((s) => s.liveSeries);
  const refreshNow = useMonitorStore((s) => s.refreshNow);

  const [style, setStyle] = useState<FloatingMonitorStyle>('panel');
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [opacity, setOpacity] = useState(0.94);
  const [clickThrough, setClickThrough] = useState(false);

  useEffect(() => {
    const detach = attachMonitorSubscriber('floating-monitor', 1000, true);
    void refreshNow();

    let unlistenCmd: (() => void) | undefined;
    if (isTauriRuntime()) {
      void listen<string>('app:command-triggered', (ev) => {
        if (ev.payload === 'monitor.restoreFloatingInput') {
          setClickThrough(false);
        }
      }).then((fn) => {
        unlistenCmd = fn;
      });
    }

    return () => {
      unlistenCmd?.();
      detach();
    };
  }, [refreshNow]);

  const cpuPct = latestSample?.cpu.totalPercent ?? null;
  const memPct = latestSample?.memory.usagePercent ?? null;
  const gpuPct = latestSample?.gpus[0]?.totalUtilizationPercent ?? null;
  const upBps = latestSample?.totalNetUpBps ?? null;
  const downBps = latestSample?.totalNetDownBps ?? null;

  const toggleTop = async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    if (isTauriRuntime()) {
      await invokeWindowSetAlwaysOnTop(next, 'floating-monitor').catch(() => {});
    }
  };

  const enableClickThrough = async () => {
    if (!isTauriRuntime()) {
      return;
    }
    setClickThrough(true);
    await invokeWindowSetIgnoreCursorEvents(true, 'floating-monitor').catch(() => {
      setClickThrough(false);
    });
  };

  const openMainMonitor = async () => {
    if (!isTauriRuntime()) {
      return;
    }
    await invokeWindowOpen({
      kind: 'main',
      route: '/monitor',
      title: 'Desktop Tools',
    }).catch(() => {});
  };

  const closeWindow = async () => {
    if (isTauriRuntime()) {
      await invokeWindowClose('floating-monitor').catch(() => {});
    }
  };

  return (
    <div
      className="flex h-screen w-screen flex-col justify-between overflow-hidden bg-[var(--dt-bg-canvas)] p-1.5 select-none"
      style={{ opacity }}
    >
      <div className="flex h-full flex-col justify-between rounded-md border border-[var(--dt-border-default)] bg-[var(--dt-bg-elevated)] px-2.5 py-2 text-[var(--dt-text-primary)] shadow-sm">
        <div
          data-tauri-drag-region
          className="flex cursor-move items-center justify-between gap-2 pb-1"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--dt-text-secondary)]">
            <span className="inline-block size-1.5 rounded-full bg-[var(--dt-brand-primary)]" />
            <span>{t('floating.title')}</span>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() =>
                setStyle((prev) =>
                  prev === 'panel' ? 'mini-chart' : prev === 'mini-chart' ? 'compact' : 'panel',
                )
              }
              className="rounded px-1.5 py-0.5 text-[10px] text-[var(--dt-text-muted)] hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-text-primary)]"
              title={t('floating.cycleStyle')}
            >
              {style}
            </button>
            <Button size="icon-xs" variant="ghost" onClick={() => void toggleTop()}>
              {alwaysOnTop ? <Pin className="size-3" /> : <PinOff className="size-3" />}
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              title={t('floating.clickThroughHint')}
              onClick={() => void enableClickThrough()}
            >
              <MousePointerClick className="size-3" />
            </Button>
            <Button size="icon-xs" variant="ghost" onClick={() => void openMainMonitor()}>
              <ExternalLink className="size-3" />
            </Button>
            <Button size="icon-xs" variant="ghost" onClick={() => void closeWindow()}>
              <X className="size-3" />
            </Button>
          </div>
        </div>

        {style === 'compact' ? (
          <div
            data-tauri-drag-region
            className="flex items-center justify-between gap-2 font-mono text-xs font-semibold tabular-nums"
          >
            <span>CPU {cpuPct !== null ? `${cpuPct.toFixed(0)}%` : '--'}</span>
            <span>RAM {memPct !== null ? `${memPct.toFixed(0)}%` : '--'}</span>
            <span className="text-[11px] text-[var(--dt-brand-primary)]">
              ↓{downBps !== null ? formatNetworkRate(downBps, i18n.language) : '--'}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <div className="rounded-sm bg-[var(--dt-bg-surface)]/75 px-2 py-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[var(--dt-text-muted)]">CPU</span>
                <span className="font-mono font-semibold tabular-nums">
                  {cpuPct !== null ? `${cpuPct.toFixed(0)}%` : '--'}
                </span>
              </div>
              {style === 'mini-chart' ? (
                <Sparkline values={liveSeries.cpuTotal} max={100} height={22} />
              ) : null}
            </div>

            <div className="rounded-sm bg-[var(--dt-bg-surface)]/75 px-2 py-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[var(--dt-text-muted)]">RAM</span>
                <span className="font-mono font-semibold tabular-nums">
                  {memPct !== null ? `${memPct.toFixed(0)}%` : '--'}
                </span>
              </div>
              {style === 'mini-chart' ? (
                <Sparkline
                  values={liveSeries.memPercent}
                  color="var(--dt-brand-accent)"
                  max={100}
                  height={22}
                />
              ) : null}
            </div>

            <div className="flex items-center justify-between rounded-sm bg-[var(--dt-bg-surface)]/75 px-2 py-1 font-mono text-[11px] tabular-nums">
              <span className="flex items-center gap-0.5 text-[var(--dt-brand-primary)]">
                <ArrowDown className="size-3" />
                {downBps !== null ? formatNetworkRate(downBps, i18n.language) : '--'}
              </span>
              <span className="flex items-center gap-0.5 text-[var(--dt-brand-accent)]">
                <ArrowUp className="size-3" />
                {upBps !== null ? formatNetworkRate(upBps, i18n.language) : '--'}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-sm bg-[var(--dt-bg-surface)]/75 px-2 py-1">
              <span className="text-[10px] text-[var(--dt-text-muted)]">GPU</span>
              <span className="font-mono font-semibold tabular-nums">
                {gpuPct !== null ? `${gpuPct.toFixed(0)}%` : '--'}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1 text-[10px] text-[var(--dt-text-muted)]">
          <span>
            {clickThrough ? t('floating.clickThroughActiveHint') : t('floating.trayRestoreHint')}
          </span>
          <input
            type="range"
            min={55}
            max={100}
            value={Math.round(opacity * 100)}
            onChange={(e) => setOpacity(Number.parseInt(e.target.value, 10) / 100)}
            className="h-1 w-14 accent-[var(--dt-brand-primary)]"
            aria-label={t('floating.opacity')}
          />
        </div>
      </div>
    </div>
  );
}
