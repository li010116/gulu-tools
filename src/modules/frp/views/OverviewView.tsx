import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { useNavigate } from 'react-router';
import {
  Activity,
  ArrowRight,
  Download,
  ExternalLink,
  Lock,
  Play,
  Plus,
  RotateCw,
  Route,
  Server,
  ShieldCheck,
  Square,
  Wrench,
} from 'lucide-react';
import { navigateToModule } from '@/app/navigation';
import { RealtimeChart } from '@/components/charts';
import { MetricCard } from '@/components/data-display';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import type { ProxyConfigDto, ProxyRuntimeStatusDto } from '@/shared/ipc';
import { ConnectionStatusBadge, ProcessStateBadge } from '../components/FrpStatusBadges';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpBytes, formatFrpDateTime, formatFrpErrorMessage } from '../utils/frpFormatters';

function formatProxyTargetSummary(
  proxy: ProxyConfigDto,
  serverAddr?: string | null,
): { local: string; remote: string } {
  const local = `${proxy.localIp || '127.0.0.1'}:${proxy.localPort ?? '—'}`;
  if (proxy.remotePort) {
    return {
      local,
      remote: serverAddr ? `${serverAddr}:${proxy.remotePort}` : `:${proxy.remotePort}`,
    };
  }
  if (proxy.customDomains.length > 0) {
    return { local, remote: proxy.customDomains.join(', ') };
  }
  if (proxy.subdomain) {
    return { local, remote: proxy.subdomain };
  }
  return { local, remote: '—' };
}

function getProxyRuntimeBadgeVariant(
  enabled: boolean,
  runtimeStatus?: ProxyRuntimeStatusDto,
): 'success' | 'warning' | 'error' | 'secondary' {
  if (!enabled) return 'secondary';
  const st = runtimeStatus?.state?.toLowerCase();
  if (st === 'running' || st === 'registered') return 'success';
  if (st === 'error' || st === 'failed') return 'error';
  return 'warning';
}

function formatLogTime(tsMs: number): string {
  const d = new Date(tsMs);
  return d.toTimeString().slice(0, 8);
}

export function OverviewView(): ReactElement {
  const { t } = useTranslation('frp');
  const navigate = useNavigate();

  const profiles = useFrpStore((s) => s.profiles);
  const servers = useFrpStore((s) => s.servers);
  const versions = useFrpStore((s) => s.versions);
  const runtimes = useFrpStore((s) => s.runtimes);
  const logs = useFrpStore((s) => s.logs);
  const metricHistory = useFrpStore((s) => s.metricHistory);
  const dashboardByServer = useFrpStore((s) => s.dashboardByServer);

  const setActiveTab = useFrpStore((s) => s.setActiveTab);
  const startProfile = useFrpStore((s) => s.startProfile);
  const stopProfile = useFrpStore((s) => s.stopProfile);
  const restartProfile = useFrpStore((s) => s.restartProfile);
  const setSelectedProfileId = useFrpStore((s) => s.setSelectedProfileId);

  const runningRuntimes = runtimes.filter((r) => r.processState === 'running');
  const runningCount = runningRuntimes.length;
  const connectedCount = runtimes.filter((r) => r.connectionState === 'connected').length;
  const connectingCount = runtimes.filter(
    (r) => r.connectionState === 'connecting' || r.connectionState === 'reconnecting',
  ).length;
  const errorCount = runtimes.filter(
    (r) =>
      r.processState === 'crashed' ||
      r.connectionState === 'authenticationFailed' ||
      r.connectionState === 'connectionFailed',
  ).length;
  const stoppedCount = Math.max(0, profiles.length - runningCount);

  const totalProxies = profiles.reduce((acc, p) => acc + p.proxies.length, 0);
  const enabledProxies = profiles.reduce(
    (acc, p) => acc + p.proxies.filter((px) => px.enabled).length,
    0,
  );
  const registeredProxies = runtimes.reduce(
    (acc, r) =>
      acc + r.proxies.filter((px) => px.state === 'running' || px.state === 'registered').length,
    0,
  );
  const totalVisitors = profiles.reduce((acc, p) => acc + p.visitors.length, 0);
  const defaultVersion = versions.find((v) => v.isDefault) ?? versions[0];

  const totalCpu = runtimes.reduce((acc, r) => acc + (r.cpuPercent ?? 0), 0);
  const totalMem = runtimes.reduce((acc, r) => acc + (r.memoryBytes ?? 0), 0);
  const primaryRunning = runningRuntimes[0] ?? null;

  const resourcePrimaryValue =
    totalMem > 0
      ? formatFrpBytes(totalMem)
      : primaryRunning?.pid
        ? `PID ${primaryRunning.pid}`
        : t('overview.idle');

  const resourceSubtitle =
    totalMem > 0 || totalCpu > 0
      ? `${totalCpu.toFixed(1)}% CPU`
      : primaryRunning?.startedAtMs
        ? formatFrpDateTime(primaryRunning.startedAtMs)
        : t('overview.metrics.noRunningFrpc');

  const locale = useLocaleStore((s) => s.formattingLocale);
  const selectedServerId = useFrpStore((s) => s.selectedServerId);
  const serverSnapshot = selectedServerId ? dashboardByServer[selectedServerId] : undefined;
  const recentLogs = logs.slice(-8).reverse();

  return (
    <div className="space-y-(--dt-space-section)">
      {versions.length === 0 ? (
        <Alert variant="warning">
          <Download className="size-4" />
          <AlertTitle>{t('overview.noFrpcTitle')}</AlertTitle>
          <AlertDescription>{t('overview.noFrpcDesc')}</AlertDescription>
          <AlertAction>
            <Button size="xs" onClick={() => setActiveTab('versions')}>
              {t('overview.goDownloadFrpc')}
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-(--dt-space-grid) sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label={t('overview.metrics.instances')}
          value={`${runningCount} / ${profiles.length}`}
          subtitle={t('overview.metrics.instancesHint', {
            connected: connectedCount,
            connecting: connectingCount,
            stopped: stoppedCount,
            errors: errorCount,
          })}
          icon={<Route className="size-4" />}
        />
        <MetricCard
          label={t('overview.metrics.proxiesAndVisitors')}
          value={`${registeredProxies} / ${enabledProxies}`}
          subtitle={t('overview.metrics.proxiesHint', {
            total: totalProxies,
            visitors: totalVisitors,
          })}
          icon={<ShieldCheck className="size-4" />}
        />
        <MetricCard
          label={t('overview.metrics.frpcBinary')}
          value={defaultVersion ? `v${defaultVersion.version}` : t('overview.notInstalled')}
          subtitle={t('overview.metrics.versionsInstalled', { count: versions.length })}
          icon={<Server className="size-4" />}
        />
        <MetricCard
          label={t('overview.metrics.processResources')}
          value={resourcePrimaryValue}
          subtitle={resourceSubtitle}
          icon={<Activity className="size-4" />}
        />
      </div>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-12">
        {/* 左栏：实例与扁平端口映射表 */}
        <div className="lg:col-span-7">
          <Panel
            title={t('overview.instancesListTitle')}
            actions={
              <Button size="xs" variant="outline" onClick={() => setActiveTab('proxies')}>
                <Plus className="size-3.5" />
                {t('overview.actions.addProxy')}
              </Button>
            }
            flush
          >
            <div className="divide-y divide-[var(--dt-border-subtle)]">
              {profiles.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[var(--dt-text-muted)]">
                  {t('overview.emptyProfiles')}
                </div>
              ) : (
                profiles.map((prof) => {
                  const rt = runtimes.find((r) => r.profileId === prof.id);
                  const isRunning =
                    rt?.processState === 'running' || rt?.processState === 'starting';
                  const srv = servers.find((s) => s.id === prof.serverId);
                  const serverAddr = srv?.serverAddr ?? prof.standaloneServerAddr;
                  const serverPort = srv?.serverPort ?? prof.standaloneServerPort ?? 7000;

                  return (
                    <div key={prof.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedProfileId(prof.id);
                                setActiveTab('profiles');
                              }}
                              className="text-sm font-semibold text-[var(--dt-text-primary)] hover:underline"
                            >
                              {prof.name}
                            </button>
                            {rt ? <ProcessStateBadge state={rt.processState} /> : null}
                            {rt ? <ConnectionStatusBadge state={rt.connectionState} /> : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[var(--dt-text-muted)]">
                            <span>
                              {serverAddr
                                ? `${serverAddr}:${serverPort}`
                                : t('overview.noServerLinked')}
                            </span>
                            {rt?.binaryVersion ? <span>· v{rt.binaryVersion}</span> : null}
                            {rt?.adminPort ? (
                              <span>· {t('overview.adminPortLabel', { port: rt.adminPort })}</span>
                            ) : null}
                            {rt?.memoryBytes ? (
                              <span className="tabular-nums">
                                · {formatFrpBytes(rt.memoryBytes)}
                              </span>
                            ) : null}
                            {rt?.restartCount ? (
                              <span>
                                · {t('overview.restartsCount', { count: rt.restartCount })}
                              </span>
                            ) : null}
                          </div>
                          {rt?.lastError ? (
                            <div className="pt-0.5 font-mono text-[11px] text-[var(--dt-status-error-fg)]">
                              {rt.lastError}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {rt?.pid ? (
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() =>
                                navigateToModule(navigate, 'process', { pid: rt.pid ?? undefined })
                              }
                              title={t('overview.inspectInProcessManager')}
                            >
                              <ExternalLink className="size-3.5" />
                              PID {rt.pid}
                            </Button>
                          ) : null}
                          {isRunning ? (
                            <>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={async () => {
                                  try {
                                    await restartProfile(prof.id);
                                  } catch (err) {
                                    toastManager.add({
                                      title: formatFrpErrorMessage(err),
                                      type: 'error',
                                    });
                                  }
                                }}
                              >
                                <RotateCw className="size-3" />
                                {t('overview.restart')}
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={async () => {
                                  try {
                                    await stopProfile(prof.id);
                                  } catch (err) {
                                    toastManager.add({
                                      title: formatFrpErrorMessage(err),
                                      type: 'error',
                                    });
                                  }
                                }}
                              >
                                <Square className="size-3" />
                                {t('profiles.actions.stop')}
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="xs"
                              onClick={async () => {
                                try {
                                  await startProfile(prof.id);
                                } catch (err) {
                                  toastManager.add({
                                    title: formatFrpErrorMessage(err),
                                    type: 'error',
                                  });
                                }
                              }}
                            >
                              <Play className="size-3" />
                              {t('profiles.actions.start')}
                            </Button>
                          )}
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => {
                              setSelectedProfileId(prof.id);
                              setActiveTab('logs');
                            }}
                            title={t('overview.actions.logsAndDiagnostics')}
                          >
                            <Wrench className="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* 扁平表格式映射行：无卡片嵌套 */}
                      {prof.proxies.length > 0 || prof.visitors.length > 0 ? (
                        <div className="mt-2.5 divide-y divide-[var(--dt-border-subtle)]/70 border-t border-[var(--dt-border-subtle)]/70 pt-1">
                          {prof.proxies.map((px) => {
                            const rtProxy = rt?.proxies.find((rp) => rp.name === px.name);
                            const mapping = formatProxyTargetSummary(px, serverAddr);
                            const badgeVariant = getProxyRuntimeBadgeVariant(px.enabled, rtProxy);
                            const statusText = !px.enabled
                              ? t('overview.proxyDisabled')
                              : rtProxy?.state
                                ? rtProxy.state
                                : rt?.connectionState === 'connected'
                                  ? 'active'
                                  : translateDynamicKey(
                                      `frp:connectionState.${rt?.connectionState ?? 'unknown'}`,
                                    );

                            return (
                              <div
                                key={px.id}
                                className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-1.5 text-xs"
                              >
                                <div className="flex items-center gap-1.5">
                                  <Badge
                                    variant="outline"
                                    className="w-12 justify-center font-mono text-[10px] uppercase"
                                  >
                                    {px.proxyType}
                                  </Badge>
                                  {px.useEncryption ? (
                                    <Lock
                                      aria-hidden="true"
                                      className="size-3 text-[var(--dt-text-muted)]"
                                    />
                                  ) : null}
                                </div>

                                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="font-medium text-[var(--dt-text-primary)]">
                                    {px.name}
                                  </span>
                                  <span className="flex items-center gap-1 truncate font-mono text-[11px] text-[var(--dt-text-secondary)]">
                                    <span>{mapping.local}</span>
                                    <ArrowRight className="size-3 shrink-0 text-[var(--dt-text-muted)]" />
                                    <span>{rtProxy?.remoteAddr || mapping.remote}</span>
                                  </span>
                                </div>

                                <div className="flex items-center gap-2">
                                  {rtProxy?.curConns != null ? (
                                    <span className="font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                                      {rtProxy.curConns} conn
                                    </span>
                                  ) : null}
                                  <Badge variant={badgeVariant} className="text-[10px]">
                                    {statusText}
                                  </Badge>
                                </div>
                              </div>
                            );
                          })}
                          {prof.visitors.map((vis) => (
                            <div
                              key={vis.id}
                              className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-1.5 text-xs"
                            >
                              <Badge
                                variant="outline"
                                className="w-12 justify-center font-mono text-[10px] uppercase"
                              >
                                {vis.visitorType}
                              </Badge>
                              <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                                <span className="font-medium text-[var(--dt-text-primary)]">
                                  {vis.name}
                                </span>
                                <span className="truncate font-mono text-[11px] text-[var(--dt-text-secondary)]">
                                  {vis.bindAddr}:{vis.bindPort} → {vis.serverName}
                                </span>
                              </div>
                              <Badge
                                variant={vis.enabled ? 'info' : 'secondary'}
                                className="text-[10px]"
                              >
                                {vis.enabled ? 'visitor' : t('overview.proxyDisabled')}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="mt-2 border-t border-[var(--dt-border-subtle)]/70 pt-2 text-[11px] text-[var(--dt-text-muted)]">
                          {t('overview.noTunnelsConfigured')}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Panel>
        </div>

        {/* 右栏：最近运行日志 + 按需展开的资源趋势与服务端监控 */}
        <div className="space-y-(--dt-space-section) lg:col-span-5">
          <Panel
            title={t('overview.recentLogsTitle')}
            actions={
              <Button size="xs" variant="ghost" onClick={() => setActiveTab('logs')}>
                {t('overview.viewAllLogs')}
              </Button>
            }
            flush
          >
            <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
              {recentLogs.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
                  {t('overview.noRecentLogs')}
                </div>
              ) : (
                recentLogs.map((entry) => (
                  <div
                    key={entry.seq}
                    className="flex items-center gap-2 py-1.5 font-mono text-[11px]"
                    title={entry.message}
                  >
                    <span className="shrink-0 tabular-nums text-[var(--dt-text-muted)]">
                      {formatLogTime(entry.tsMs)}
                    </span>
                    <Badge
                      variant={
                        entry.level === 'error'
                          ? 'error'
                          : entry.level === 'warn'
                            ? 'warning'
                            : 'secondary'
                      }
                      className="shrink-0 text-[10px] uppercase"
                    >
                      {entry.level}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate text-[var(--dt-text-secondary)]">
                      {entry.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          </Panel>

          {metricHistory.length > 0 ? (
            <Panel title={t('overview.resourceTrendTitle')}>
              <RealtimeChart
                labels={metricHistory.map((m) => formatFrpDateTime(m.tsMs))}
                height={150}
                max={100}
                unit="%"
                series={[
                  {
                    id: 'cpu',
                    name: 'FRPC CPU %',
                    data: metricHistory.map((m) => Number(m.cpuPercent.toFixed(2))),
                    area: true,
                  },
                ]}
              />
            </Panel>
          ) : null}

          <Panel
            title={t('overview.frpsTrafficTitle')}
            actions={
              <Button size="xs" variant="ghost" onClick={() => setActiveTab('dashboard')}>
                {t('dashboard.open')}
              </Button>
            }
          >
            <div className="text-xs">
              {serverSnapshot ? (
                <div className="flex flex-wrap gap-4">
                  <strong>{servers.find((s) => s.id === serverSnapshot.serverId)?.name}</strong>
                  <span>
                    {t('dashboard.updated', {
                      time: formatFrpDateTime(serverSnapshot.fetchedAtMs),
                    })}
                  </span>
                  <span>
                    {t('monitoring.serverVersion')}:{' '}
                    <strong>{serverSnapshot.version ?? '—'}</strong>
                  </span>
                  <span>
                    {t('monitoring.curConns')}:{' '}
                    <strong>
                      {serverSnapshot.curConns == null
                        ? '—'
                        : formatNumber(serverSnapshot.curConns, locale)}
                    </strong>
                  </span>
                  <span>
                    ↑{' '}
                    {serverSnapshot.totalTrafficOut != null
                      ? formatFrpBytes(serverSnapshot.totalTrafficOut)
                      : '—'}
                  </span>
                  <span>
                    ↓{' '}
                    {serverSnapshot.totalTrafficIn != null
                      ? formatFrpBytes(serverSnapshot.totalTrafficIn)
                      : '—'}
                  </span>
                </div>
              ) : (
                <div className="text-[var(--dt-text-muted)]">
                  {t('overview.frpsUnavailableNotice')}
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
