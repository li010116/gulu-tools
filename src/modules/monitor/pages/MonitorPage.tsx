import {
  Activity,
  BellRing,
  Cpu,
  HardDrive,
  Network,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Stethoscope,
  Thermometer,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { reportLauncherLocateResult } from '@/shared/ipc/launcher';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { translateDynamicKey } from '@/i18n';
import { isTauriRuntime } from '@/shared/ipc';
import { useSettingsStore } from '@/stores';
import { toggleFloatingMonitorWindow } from '../commands/registerMonitorCommands';
import {
  ensureMonitorModuleSettingsRegistered,
  readMonitorModuleSettings,
} from '../settings/registerMonitorSettings';
import { attachMonitorSubscriber, useMonitorStore } from '../stores/useMonitorStore';
import type { MonitorSectionTab } from '../types/monitorTypes';
import { CpuGpuView } from '../views/CpuGpuView';
import { DiagnosticsView } from '../views/DiagnosticsView';
import { HardwarePowerView } from '../views/HardwarePowerView';
import { HistoryAlertsView } from '../views/HistoryAlertsView';
import { MemoryStorageView } from '../views/MemoryStorageView';
import { NetworkView } from '../views/NetworkView';
import { OverviewView } from '../views/OverviewView';

const VALID_TABS = new Set<MonitorSectionTab>([
  'overview',
  'cpu-gpu',
  'memory-storage',
  'network',
  'hardware',
  'diagnostics',
  'history-alerts',
]);

export function MonitorPage(): ReactElement {
  const { t } = useTranslation('monitor');
  const [searchParams, setSearchParams] = useSearchParams();
  const moduleSettings = useSettingsStore((s) => s.moduleSettings);
  const [floatingActive, setFloatingActive] = useState(false);

  const activeTab = useMonitorStore((s) => s.activeTab);
  const samplingIntervalMs = useMonitorStore((s) => s.samplingIntervalMs);
  const paused = useMonitorStore((s) => s.paused);
  const selectedAdapterLuid = useMonitorStore((s) => s.selectedAdapterLuid);
  const selectedGpuId = useMonitorStore((s) => s.selectedGpuId);
  const showVirtualAdapters = useMonitorStore((s) => s.showVirtualAdapters);
  const staticInfo = useMonitorStore((s) => s.staticInfo);
  const latestSample = useMonitorStore((s) => s.latestSample);
  const liveSeries = useMonitorStore((s) => s.liveSeries);
  const loading = useMonitorStore((s) => s.loading);
  const historyRange = useMonitorStore((s) => s.historyRange);
  const historyData = useMonitorStore((s) => s.historyData);
  const trafficSummary = useMonitorStore((s) => s.trafficSummary);
  const dbStats = useMonitorStore((s) => s.dbStats);
  const alertRules = useMonitorStore((s) => s.alertRules);
  const alertHistory = useMonitorStore((s) => s.alertHistory);
  const qualityTargets = useMonitorStore((s) => s.qualityTargets);
  const routeOverview = useMonitorStore((s) => s.routeOverview);

  const pingResult = useMonitorStore((s) => s.pingResult);
  const pingRunning = useMonitorStore((s) => s.pingRunning);
  const tcpResult = useMonitorStore((s) => s.tcpResult);
  const tcpRunning = useMonitorStore((s) => s.tcpRunning);
  const dnsResult = useMonitorStore((s) => s.dnsResult);
  const dnsRunning = useMonitorStore((s) => s.dnsRunning);
  const tracerouteResult = useMonitorStore((s) => s.tracerouteResult);
  const tracerouteRunning = useMonitorStore((s) => s.tracerouteRunning);

  const setActiveTab = useMonitorStore((s) => s.setActiveTab);
  const setSamplingIntervalMs = useMonitorStore((s) => s.setSamplingIntervalMs);
  const setPaused = useMonitorStore((s) => s.setPaused);
  const setSelectedAdapterLuid = useMonitorStore((s) => s.setSelectedAdapterLuid);
  const setSelectedGpuId = useMonitorStore((s) => s.setSelectedGpuId);
  const setShowVirtualAdapters = useMonitorStore((s) => s.setShowVirtualAdapters);
  const setHistoryRange = useMonitorStore((s) => s.setHistoryRange);
  const refreshStaticInfo = useMonitorStore((s) => s.refreshStaticInfo);
  const refreshNow = useMonitorStore((s) => s.refreshNow);
  const refreshHistoryAndTraffic = useMonitorStore((s) => s.refreshHistoryAndTraffic);
  const refreshAlertsAndTargets = useMonitorStore((s) => s.refreshAlertsAndTargets);
  const refreshRouteOverview = useMonitorStore((s) => s.refreshRouteOverview);
  const clearHistory = useMonitorStore((s) => s.clearHistory);
  const exportReport = useMonitorStore((s) => s.exportReport);
  const saveAlertRule = useMonitorStore((s) => s.saveAlertRule);
  const removeAlertRule = useMonitorStore((s) => s.removeAlertRule);
  const acknowledgeAlert = useMonitorStore((s) => s.acknowledgeAlert);
  const clearAlertHistory = useMonitorStore((s) => s.clearAlertHistory);
  const saveQualityTarget = useMonitorStore((s) => s.saveQualityTarget);
  const removeQualityTarget = useMonitorStore((s) => s.removeQualityTarget);
  const runPing = useMonitorStore((s) => s.runPing);
  const cancelDiagnostic = useMonitorStore((s) => s.cancelDiagnostic);
  const runTcpCheck = useMonitorStore((s) => s.runTcpCheck);
  const runDnsLookup = useMonitorStore((s) => s.runDnsLookup);
  const runTraceroute = useMonitorStore((s) => s.runTraceroute);
  const configureRuntime = useMonitorStore((s) => s.configureRuntime);

  useEffect(() => {
    ensureMonitorModuleSettingsRegistered();
  }, []);

  const confirmedLrRef = useRef<string | null>(null);
  useEffect(() => {
    const focusParam = searchParams.get('focus');
    const lr = searchParams.get('_lr');
    const valid = !focusParam || VALID_TABS.has(focusParam as MonitorSectionTab);
    if (focusParam && VALID_TABS.has(focusParam as MonitorSectionTab)) {
      setActiveTab(focusParam as MonitorSectionTab);
    }
    if (lr && confirmedLrRef.current !== lr) {
      confirmedLrRef.current = lr;
      reportLauncherLocateResult(lr, valid, valid ? undefined : 'notFound');
    }
  }, [searchParams, setActiveTab]);

  useEffect(() => {
    const cfg = readMonitorModuleSettings(moduleSettings);
    setSamplingIntervalMs(cfg.defaultIntervalMs);
    void configureRuntime({
      recordingEnabled: cfg.historyRecording,
      traySummaryEnabled: cfg.traySummaryEnabled,
      retentionDays: cfg.retentionDays,
      maxDbMb: cfg.maxDbMb,
    });
  }, [configureRuntime, moduleSettings, setSamplingIntervalMs]);

  useEffect(() => {
    const visible = typeof document === 'undefined' ? true : document.visibilityState === 'visible';
    const detach = attachMonitorSubscriber('monitor-main', samplingIntervalMs, visible);
    void refreshStaticInfo();
    void refreshNow();
    void refreshAlertsAndTargets();
    void refreshHistoryAndTraffic();
    void refreshRouteOverview();

    const onVis = () => {
      const vis = document.visibilityState === 'visible';
      attachMonitorSubscriber('monitor-main', samplingIntervalMs, vis);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      detach();
    };
  }, [
    refreshAlertsAndTargets,
    refreshHistoryAndTraffic,
    refreshNow,
    refreshRouteOverview,
    refreshStaticInfo,
    samplingIntervalMs,
  ]);

  useEffect(() => {
    if (activeTab === 'history-alerts') {
      void refreshHistoryAndTraffic();
      void refreshAlertsAndTargets();
    } else if (activeTab === 'network') {
      void refreshRouteOverview();
      void refreshHistoryAndTraffic();
    }
  }, [activeTab, refreshAlertsAndTargets, refreshHistoryAndTraffic, refreshRouteOverview]);

  const handleTabChange = (next: MonitorSectionTab) => {
    setActiveTab(next);
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      updated.set('focus', next);
      return updated;
    });
  };

  const handleToggleFloating = async () => {
    const active = await toggleFloatingMonitorWindow();
    setFloatingActive(active);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-(--dt-space-page) py-2">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl size="sm">
            <SegmentedControlItem
              data-active={activeTab === 'overview' ? '' : undefined}
              onClick={() => handleTabChange('overview')}
            >
              <Activity className="size-3.5" />
              <span>{t('tabs.overview')}</span>
            </SegmentedControlItem>
            <SegmentedControlItem
              data-active={activeTab === 'cpu-gpu' ? '' : undefined}
              onClick={() => handleTabChange('cpu-gpu')}
            >
              <Cpu className="size-3.5" />
              <span>{t('tabs.cpuGpu')}</span>
            </SegmentedControlItem>
            <SegmentedControlItem
              data-active={activeTab === 'memory-storage' ? '' : undefined}
              onClick={() => handleTabChange('memory-storage')}
            >
              <HardDrive className="size-3.5" />
              <span>{t('tabs.memoryStorage')}</span>
            </SegmentedControlItem>
            <SegmentedControlItem
              data-active={activeTab === 'network' ? '' : undefined}
              onClick={() => handleTabChange('network')}
            >
              <Network className="size-3.5" />
              <span>{t('tabs.network')}</span>
            </SegmentedControlItem>
            <SegmentedControlItem
              data-active={activeTab === 'hardware' ? '' : undefined}
              onClick={() => handleTabChange('hardware')}
            >
              <Thermometer className="size-3.5" />
              <span>{t('tabs.hardware')}</span>
            </SegmentedControlItem>
            <SegmentedControlItem
              data-active={activeTab === 'diagnostics' ? '' : undefined}
              onClick={() => handleTabChange('diagnostics')}
            >
              <Stethoscope className="size-3.5" />
              <span>{t('tabs.diagnostics')}</span>
            </SegmentedControlItem>
            <SegmentedControlItem
              data-active={activeTab === 'history-alerts' ? '' : undefined}
              onClick={() => handleTabChange('history-alerts')}
            >
              <BellRing className="size-3.5" />
              <span>{t('tabs.historyAlerts')}</span>
              {latestSample && latestSample.activeAlertCount > 0 ? (
                <Badge size="sm" variant="error" className="ml-1">
                  {latestSample.activeAlertCount}
                </Badge>
              ) : null}
            </SegmentedControlItem>
          </SegmentedControl>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Select
            value={String(samplingIntervalMs)}
            onValueChange={(v) => v && setSamplingIntervalMs(Number.parseInt(v, 10))}
          >
            <SelectTrigger className="h-7 w-24 font-mono text-xs">
              <SelectValue>
                {translateDynamicKey(`monitor:intervals.${samplingIntervalMs}`)}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="500">{t('intervals.500')}</SelectItem>
              <SelectItem value="1000">{t('intervals.1000')}</SelectItem>
              <SelectItem value="2000">{t('intervals.2000')}</SelectItem>
              <SelectItem value="5000">{t('intervals.5000')}</SelectItem>
            </SelectPopup>
          </Select>

          <Button size="xs" variant="outline" onClick={() => setPaused(!paused)}>
            {paused ? <Play className="mr-1 size-3" /> : <Pause className="mr-1 size-3" />}
            {paused ? t('actions.resume') : t('actions.pause')}
          </Button>

          <Button size="xs" variant="outline" disabled={loading} onClick={() => void refreshNow()}>
            <RefreshCw className={`mr-1 size-3 ${loading ? 'animate-spin' : ''}`} />
            {t('actions.refresh')}
          </Button>

          <Button
            size="xs"
            variant={floatingActive ? 'secondary' : 'outline'}
            onClick={() => void handleToggleFloating()}
          >
            <PictureInPicture2 className="mr-1 size-3" />
            {t('actions.floatingWindow')}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-(--dt-space-page)">
        {!isTauriRuntime() ? (
          <Alert className="mb-4">
            <AlertTitle>{t('runtime.browserTitle')}</AlertTitle>
            <AlertDescription>{t('runtime.browserDesc')}</AlertDescription>
          </Alert>
        ) : null}

        {activeTab === 'overview' ? (
          <OverviewView
            sample={latestSample}
            staticInfo={staticInfo}
            live={liveSeries}
            onSelectTab={handleTabChange}
          />
        ) : null}

        {activeTab === 'cpu-gpu' ? (
          <CpuGpuView
            sample={latestSample}
            staticInfo={staticInfo}
            live={liveSeries}
            selectedGpuId={selectedGpuId}
            onSelectGpuId={setSelectedGpuId}
          />
        ) : null}

        {activeTab === 'memory-storage' ? (
          <MemoryStorageView sample={latestSample} staticInfo={staticInfo} live={liveSeries} />
        ) : null}

        {activeTab === 'network' ? (
          <NetworkView
            sample={latestSample}
            live={liveSeries}
            selectedAdapterLuid={selectedAdapterLuid}
            showVirtualAdapters={showVirtualAdapters}
            trafficSummary={trafficSummary}
            routeOverview={routeOverview}
            onSelectAdapter={setSelectedAdapterLuid}
            onToggleVirtual={setShowVirtualAdapters}
            onRefreshRoutes={() => void refreshRouteOverview()}
          />
        ) : null}

        {activeTab === 'hardware' ? (
          <HardwarePowerView sample={latestSample} staticInfo={staticInfo} />
        ) : null}

        {activeTab === 'diagnostics' ? (
          <DiagnosticsView
            pingResult={pingResult}
            pingRunning={pingRunning}
            tcpResult={tcpResult}
            tcpRunning={tcpRunning}
            dnsResult={dnsResult}
            dnsRunning={dnsRunning}
            tracerouteResult={tracerouteResult}
            tracerouteRunning={tracerouteRunning}
            qualityTargets={qualityTargets}
            onRunPing={(host, count, timeout) => void runPing(host, count, timeout)}
            onCancelDiag={(key) => void cancelDiagnostic(key)}
            onRunTcpCheck={(host, port, timeout) => void runTcpCheck(host, port, timeout)}
            onRunDns={(dom, rtype, srv) => void runDnsLookup(dom, rtype, srv)}
            onRunTraceroute={(host, hops, resolve) => void runTraceroute(host, hops, resolve)}
            onSaveQualityTarget={(target) => void saveQualityTarget(target)}
            onDeleteQualityTarget={(id) => void removeQualityTarget(id)}
          />
        ) : null}

        {activeTab === 'history-alerts' ? (
          <HistoryAlertsView
            historyRange={historyRange}
            historyData={historyData}
            dbStats={dbStats}
            alertRules={alertRules}
            alertHistory={alertHistory}
            onChangeRange={setHistoryRange}
            onClearHistory={clearHistory}
            onExportReport={exportReport}
            onSaveAlertRule={saveAlertRule}
            onDeleteAlertRule={removeAlertRule}
            onAcknowledgeAlert={acknowledgeAlert}
            onClearAlertHistory={clearAlertHistory}
          />
        ) : null}
      </div>
    </div>
  );
}
