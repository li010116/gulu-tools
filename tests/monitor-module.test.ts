import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { initI18n } from '@/i18n';
import { readChartTokens } from '@/components/charts';
import {
  buildMonitorCommands,
  ensureMonitorModuleSettingsRegistered,
  readMonitorModuleSettings,
  useMonitorStore,
} from '@/modules/monitor';
import { getRegisteredModuleContributions } from '@/modules/settings';
import type { MonitorSampleDto } from '@/shared/ipc';

function makeMonitorSample(seq: number): MonitorSampleDto {
  return {
    seq,
    sampledAtMs: 1_700_000_000_000 + seq * 1000,
    intervalMs: 1000,
    collectorDurationMs: 4.5,
    cpu: {
      totalPercent: 32.5,
      userPercent: 21.0,
      kernelPercent: 11.5,
      idlePercent: 67.5,
      dpcPercent: 0.4,
      interruptPercent: 0.2,
      utilityPercent: 35.0,
      currentFrequencyMhz: 3800,
      perCorePercent: [30, 35, 28, 37],
      uptimeMs: 120_000,
      availability: 'available',
      perCoreAvailability: 'available',
    },
    memory: {
      totalPhysicalBytes: 16 * 1024 ** 3,
      availablePhysicalBytes: 8 * 1024 ** 3,
      usedPhysicalBytes: 8 * 1024 ** 3,
      usagePercent: 50.0,
      hardwareReservedBytes: 128 * 1024 ** 2,
      committedBytes: 9 * 1024 ** 3,
      commitLimitBytes: 24 * 1024 ** 3,
      commitPeakBytes: 10 * 1024 ** 3,
      pageFileTotalBytes: 8 * 1024 ** 3,
      pageFileAvailableBytes: 7 * 1024 ** 3,
      pageFileUsedBytes: 1 * 1024 ** 3,
      systemCacheBytes: 2 * 1024 ** 3,
      kernelTotalBytes: 900 * 1024 ** 2,
      kernelPagedBytes: 600 * 1024 ** 2,
      kernelNonpagedBytes: 300 * 1024 ** 2,
      pageSizeBytes: 4096,
      availability: 'available',
    },
    volumes: [],
    disks: [],
    gpus: [],
    gpuTopProcesses: [],
    adapters: [],
    adapterSamples: [],
    primaryAdapterLuid: null,
    totalNetUpBps: 1024,
    totalNetDownBps: 4096,
    wifi: [],
    power: {
      hasBattery: false,
      acOnline: true,
      chargingStatus: 'noBattery',
      chargePercent: null,
      estimatedRemainingSeconds: null,
      maxCapacityMwh: null,
      remainingCapacityMwh: null,
      chargeRateMw: null,
      availability: 'unsupportedHardware',
      noteKey: 'monitor:power.desktopNoBattery',
    },
    sensors: [],
    socketSummary: {
      totalProcesses: 120,
      totalThreads: 1600,
      tcpListeningCount: 18,
      tcpEstablishedCount: 42,
      udpBoundCount: 25,
      selfPid: 9999,
      selfElevated: false,
      selfCpuPercent: 0.8,
      selfWorkingSetBytes: 95 * 1024 ** 2,
      webviewProcessCount: 5,
      webviewWorkingSetBytes: 220 * 1024 ** 2,
    },
    topCpuProcesses: [],
    topMemoryProcesses: [],
    topIoProcesses: [],
    activeAlertCount: 0,
    criticalAlertCount: 0,
    historyRecording: true,
  };
}

describe('Monitor module settings, commands, and store', () => {
  it('sanitizes monitor module settings within strict bounds', () => {
    const parsed = readMonitorModuleSettings({
      monitor: {
        defaultIntervalMs: 50,
        historyRecording: false,
        retentionDays: 9999,
        maxDbMb: 4,
        traySummaryEnabled: false,
        floatingPrefs: {
          style: 'mini-chart',
          optics: 'blur',
          opacity: 0.1,
          alwaysOnTop: false,
        },
      },
    });
    expect(parsed.defaultIntervalMs).toBe(500);
    expect(parsed.historyRecording).toBe(false);
    expect(parsed.retentionDays).toBe(365);
    expect(parsed.maxDbMb).toBe(16);
    expect(parsed.traySummaryEnabled).toBe(false);
    expect(parsed.floatingPrefs.style).toBe('mini-chart');
    expect(parsed.floatingPrefs.optics).toBe('blur');
    expect(parsed.floatingPrefs.opacity).toBe(0.45);
    expect(parsed.floatingPrefs.alwaysOnTop).toBe(false);

    const fallbackOptics = readMonitorModuleSettings({
      monitor: {
        floatingPrefs: { optics: 'invalid-mode' },
      },
    });
    expect(fallbackOptics.floatingPrefs.optics).toBe('frost');
  });

  it('registers monitor settings and commands cleanly', () => {
    ensureMonitorModuleSettingsRegistered();
    const contributions = getRegisteredModuleContributions();
    const monitorContrib = contributions.find((c) => c.moduleId === 'monitor');
    expect(monitorContrib).toBeDefined();
    expect(monitorContrib?.implemented).toBe(true);

    const commands = buildMonitorCommands(() => {});
    expect(commands.some((c) => c.id === 'module.openMonitor')).toBe(true);
    expect(commands.some((c) => c.id === 'monitor.toggleFloating')).toBe(true);
    expect(commands.some((c) => c.id === 'monitor.restoreFloatingInput')).toBe(true);
  });

  it('caps live ring buffer at 90 samples and ignores duplicate seq', () => {
    const store = useMonitorStore.getState();
    for (let i = 1; i <= 105; i++) {
      store.ingestSample(makeMonitorSample(i));
    }
    store.ingestSample(makeMonitorSample(105));
    const after = useMonitorStore.getState();
    expect(after.latestSample?.seq).toBe(105);
    expect(after.liveSeries.cpuTotal.length).toBe(90);
    expect(after.liveSeries.timestamps.length).toBe(90);
  });

  it('provides fallback ECharts palette tokens cleanly outside Tauri', () => {
    const tokens = readChartTokens();
    expect(tokens.brandPrimary).toBeTruthy();
    expect(tokens.density.preservePlotAreaReadability).toBe(true);
  });

  it('renders MonitorPage without throwing synchronously', async () => {
    const i18n = await initI18n();
    const { MonitorPage } = await import('@/modules/monitor');
    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          ToastProvider,
          null,
          createElement(MemoryRouter, { initialEntries: ['/monitor'] }, createElement(MonitorPage)),
        ),
      ),
    );
    expect(html).toContain('tabs.overview');
  });

  it('renders FloatingMonitorPage with all eight resize handles', async () => {
    const i18n = await initI18n();
    const { FloatingMonitorPage } = await import('@/modules/monitor');
    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          ToastProvider,
          null,
          createElement(
            MemoryRouter,
            { initialEntries: ['/floating-monitor'] },
            createElement(FloatingMonitorPage),
          ),
        ),
      ),
    );
    expect(html).toContain('data-material-path="css-glass"');
    expect(html).not.toContain('data-shader-layer="true"');
    for (const edge of ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se']) {
      expect(html).toContain(`data-edge="${edge}"`);
    }
  });
});
