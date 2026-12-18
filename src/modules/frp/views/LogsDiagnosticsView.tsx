import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  Activity,
  ExternalLink,
  History,
  PictureInPicture2,
  RefreshCw,
  Stethoscope,
} from 'lucide-react';
import { navigateToModule } from '@/app/navigation';
import { RealtimeChart } from '@/components/charts';
import { LogStream } from '@/components/logs';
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
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import { invokeWindowOpen, isTauriRuntime } from '@/shared/ipc';
import { DiagnosticResultPanel } from '../components/DiagnosticResultPanel';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpDateTime, formatFrpErrorMessage } from '../utils/frpFormatters';

export function LogsDiagnosticsView(): ReactElement {
  const { t } = useTranslation('frp');
  const navigate = useNavigate();

  const profiles = useFrpStore((s) => s.profiles);
  const servers = useFrpStore((s) => s.servers);
  const selectedProfileId = useFrpStore((s) => s.selectedProfileId);
  const logs = useFrpStore((s) => s.logs);
  const diagnostics = useFrpStore((s) => s.diagnostics);
  const diagnosticsRunning = useFrpStore((s) => s.diagnosticsRunning);
  const selectServer = useFrpStore((s) => s.setSelectedServerId);
  const metricHistory = useFrpStore((s) => s.metricHistory);
  const operations = useFrpStore((s) => s.operations);
  const externalProcesses = useFrpStore((s) => s.externalProcesses);

  const refreshLogs = useFrpStore((s) => s.refreshLogs);
  const clearLogs = useFrpStore((s) => s.clearLogs);
  const exportLogs = useFrpStore((s) => s.exportLogs);
  const runDiagnostics = useFrpStore((s) => s.runDiagnostics);
  const setTab = useFrpStore((s) => s.setActiveTab);
  const scanExternalProcesses = useFrpStore((s) => s.scanExternalProcesses);

  const [logProfileFilter, setLogProfileFilter] = useState<string>('all');
  const [subTab, setSubTab] = useState<'logs' | 'diagnostics' | 'monitoring' | 'history'>('logs');

  const activeProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;

  useEffect(() => {
    void refreshLogs(logProfileFilter === 'all' ? undefined : logProfileFilter);
  }, [logProfileFilter, refreshLogs]);

  const logItems = useMemo(
    () =>
      logs
        .filter((l) => logProfileFilter === 'all' || l.profileId === logProfileFilter)
        .map((l) => ({
          id: l.seq,
          tsMs: l.tsMs,
          level: l.level,
          source: l.source,
          tag: l.proxyName ?? l.profileId,
          message: l.message,
          hintLabel: l.diagnosticHintId
            ? translateDynamicKey(`frp:rules.${l.diagnosticHintId}.short`, {
                defaultValue: l.diagnosticHintId,
              })
            : null,
        })),
    [logs, logProfileFilter],
  );

  const popOutLogsWindow = async () => {
    if (!isTauriRuntime()) return;
    try {
      await invokeWindowOpen({
        kind: 'utility',
        route: '/frp-logs',
        title: t('logs.popoutWindowTitle'),
        width: 960,
        height: 620,
      });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="xs"
            variant={subTab === 'logs' ? 'default' : 'outline'}
            onClick={() => setSubTab('logs')}
          >
            {t('logs.tabs.stream')}
          </Button>
          <Button
            size="xs"
            variant={subTab === 'diagnostics' ? 'default' : 'outline'}
            onClick={() => setSubTab('diagnostics')}
          >
            <Stethoscope className="size-3.5" />
            {t('logs.tabs.diagnostics')}
          </Button>
          <Button
            size="xs"
            variant={subTab === 'monitoring' ? 'default' : 'outline'}
            onClick={() => setSubTab('monitoring')}
          >
            <Activity className="size-3.5" />
            {t('logs.tabs.monitoring')}
          </Button>
          <Button
            size="xs"
            variant={subTab === 'history' ? 'default' : 'outline'}
            onClick={() => setSubTab('history')}
          >
            <History className="size-3.5" />
            {t('logs.tabs.history')}
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="xs"
            variant="ghost"
            onClick={() => navigateToModule(navigate, 'monitor', { focus: 'diagnostics' })}
          >
            <ExternalLink className="size-3.5" />
            {t('logs.openNetworkMonitor')}
          </Button>
          <Button size="xs" variant="outline" onClick={() => void popOutLogsWindow()}>
            <PictureInPicture2 className="size-3.5" />
            {t('logs.popout')}
          </Button>
        </div>
      </div>

      {subTab === 'logs' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={logProfileFilter} onValueChange={(v) => setLogProfileFilter(v ?? 'all')}>
              <SelectTrigger className="w-56">
                <SelectValue>
                  {logProfileFilter === 'all'
                    ? t('logs.allProfiles')
                    : (profiles.find((p) => p.id === logProfileFilter)?.name ?? logProfileFilter)}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="all">{t('logs.allProfiles')}</SelectItem>
                {profiles.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <span className="text-xs text-[var(--dt-text-muted)]">
              {t('logs.redactionGuaranteed')}
            </span>
          </div>

          <LogStream
            entries={logItems}
            height={440}
            emptyTitle={t('logs.emptyTitle')}
            emptyDescription={t('logs.emptyDesc')}
            searchPlaceholder={t('logs.searchPlaceholder')}
            onRefresh={() =>
              void refreshLogs(logProfileFilter === 'all' ? undefined : logProfileFilter)
            }
            onClear={() =>
              void clearLogs(logProfileFilter === 'all' ? undefined : logProfileFilter)
            }
            onExport={async () => {
              const path = await exportLogs(
                logProfileFilter === 'all' ? undefined : logProfileFilter,
              );
              if (path) {
                toastManager.add({
                  title: t('logs.exportedToast'),
                  description: path,
                  type: 'success',
                });
              }
            }}
          />
        </div>
      ) : null}

      {subTab === 'diagnostics' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant="outline">{activeProfile?.name ?? t('profiles.selectPrompt')}</Badge>
            </div>
            <Button
              size="sm"
              disabled={!activeProfile || diagnosticsRunning}
              onClick={async () => {
                if (!activeProfile) return;
                try {
                  await runDiagnostics(activeProfile.id);
                } catch (err) {
                  toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
                }
              }}
            >
              <Stethoscope className="size-3.5" />
              {diagnosticsRunning ? t('diagnostics.running') : t('diagnostics.runNow')}
            </Button>
          </div>
          <DiagnosticResultPanel report={diagnostics} />
        </div>
      ) : null}

      {subTab === 'monitoring' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel className="p-4">
              <div className="mb-2 text-xs font-semibold">{t('monitoring.cpuTrend')}</div>
              {metricHistory.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--dt-text-muted)]">
                  {t('overview.metrics.noRunningFrpc')}
                </div>
              ) : (
                <RealtimeChart
                  labels={metricHistory.map((m) => formatFrpDateTime(m.tsMs))}
                  height={200}
                  max={100}
                  unit="%"
                  series={[
                    {
                      id: 'frpc-cpu',
                      name: 'FRPC CPU %',
                      data: metricHistory.map((m) => Number(m.cpuPercent.toFixed(2))),
                      area: true,
                    },
                  ]}
                />
              )}
            </Panel>
            <Panel className="p-4">
              <div className="mb-2 text-xs font-semibold">{t('monitoring.memoryTrend')}</div>
              {metricHistory.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--dt-text-muted)]">
                  {t('overview.metrics.noRunningFrpc')}
                </div>
              ) : (
                <RealtimeChart
                  labels={metricHistory.map((m) => formatFrpDateTime(m.tsMs))}
                  height={200}
                  unit="MiB"
                  series={[
                    {
                      id: 'frpc-mem',
                      name: 'FRPC Memory',
                      data: metricHistory.map((m) => Number(m.memoryMb.toFixed(2))),
                      area: true,
                    },
                  ]}
                />
              )}
            </Panel>
          </div>

          <Panel
            title={t('monitoring.frpsDashboardTitle')}
            actions={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (servers.some((s) => s.id === activeProfile?.serverId && s.dashboard?.enabled))
                    selectServer(activeProfile?.serverId ?? null);
                  setTab('dashboard');
                }}
              >
                {t('dashboard.open')}
              </Button>
            }
          >
            <p className="text-xs text-muted-foreground">{t('monitoring.frpsDashboardHint')}</p>
          </Panel>

          <Panel
            title={t('monitoring.externalProcessesTitle')}
            actions={
              <Button size="xs" variant="outline" onClick={() => void scanExternalProcesses()}>
                <RefreshCw className="size-3" />
                {translateDynamicKey('common:actions.refresh')}
              </Button>
            }
          >
            <div className="text-xs">
              {externalProcesses.length === 0 ? (
                <span className="text-[var(--dt-text-muted)]">
                  {t('monitoring.noExternalProcesses')}
                </span>
              ) : (
                externalProcesses.map((ep) => (
                  <div key={ep.pid} className="flex items-center justify-between py-1.5">
                    <span className="font-mono">
                      PID {ep.pid} · {ep.exePath ?? ep.name}
                    </span>
                    <Badge variant="outline">{t('monitoring.readOnlyExternal')}</Badge>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      ) : null}

      {subTab === 'history' ? (
        <Panel title={t('history.operationsTitle')} flush>
          <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
            {operations.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
                {t('history.empty')}
              </div>
            ) : (
              operations.map((op) => (
                <div
                  key={op.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="uppercase text-[10px]">
                      {op.targetKind}
                    </Badge>
                    <span className="font-semibold">{op.targetName}</span>
                    <Badge variant="secondary" className="text-[10px]">
                      {op.action}
                    </Badge>
                    <span className="text-[var(--dt-text-muted)]">{op.detail}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--dt-text-muted)]">
                    {formatFrpDateTime(op.createdAtMs)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
