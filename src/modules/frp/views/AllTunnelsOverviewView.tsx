import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileUp,
  Globe,
  Lock,
  Play,
  Plus,
  RotateCw,
  Route,
  Server,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react';
import { MetricCard } from '@/components/data-display';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SearchInput } from '@/components/ui/input-extras';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import { toastManager } from '@/components/ui/toast';
import type { FrpcProfileDto, ProxyConfigDto } from '@/shared/ipc';
import { ProxyTypeBadge, UnifiedStatusBadge } from '../components/FrpStatusBadges';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpErrorMessage } from '../utils/frpFormatters';
import {
  buildTunnelPublicEndpoint,
  resolveProfileServerSummary,
  resolveUnifiedInstanceStatus,
} from '../utils/frpStatus';

interface FlattenedTunnelRow {
  readonly profile: FrpcProfileDto;
  readonly proxy: ProxyConfigDto;
  readonly serverAddr: string | null;
  readonly isInstanceActive: boolean;
}

export function AllTunnelsOverviewView(): ReactElement {
  const { t } = useTranslation('frp');

  const profiles = useFrpStore((s) => s.profiles);
  const servers = useFrpStore((s) => s.servers);
  const versions = useFrpStore((s) => s.versions);
  const runtimes = useFrpStore((s) => s.runtimes);
  const serviceStatuses = useFrpStore((s) => s.serviceStatuses);
  const lastBatchResults = useFrpStore((s) => s.lastBatchResults);

  const selectInstance = useFrpStore((s) => s.selectInstance);
  const setWorkspaceSection = useFrpStore((s) => s.setWorkspaceSection);
  const setWizardOpen = useFrpStore((s) => s.setWizardOpen);
  const openImportExport = useFrpStore((s) => s.openImportExport);
  const openConsole = useFrpStore((s) => s.openConsole);
  const saveProfile = useFrpStore((s) => s.saveProfile);
  const startProfile = useFrpStore((s) => s.startProfile);
  const stopProfile = useFrpStore((s) => s.stopProfile);
  const restartProfile = useFrpStore((s) => s.restartProfile);
  const batchProfileAction = useFrpStore((s) => s.batchProfileAction);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'stopped'>('all');
  const [checkedIds, setCheckedIds] = useState<readonly string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const runningRuntimes = runtimes.filter(
    (r) => r.processState === 'running' || r.processState === 'starting',
  );
  const connectedCount = runtimes.filter((r) => r.connectionState === 'connected').length;
  const errorCount = runtimes.filter(
    (r) =>
      r.processState === 'crashed' ||
      r.connectionState === 'authenticationFailed' ||
      r.connectionState === 'connectionFailed',
  ).length;
  const pendingCount = profiles.filter((p) => p.pendingRestart).length;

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
  const defaultVersion = versions.find((v) => v.isDefault) ?? versions[0] ?? null;

  const allTunnelRows = useMemo<FlattenedTunnelRow[]>(() => {
    const q = query.trim().toLowerCase();
    const rows: FlattenedTunnelRow[] = [];
    for (const profile of profiles) {
      const rt = runtimes.find((r) => r.profileId === profile.id);
      const svc = serviceStatuses.find((s) => s.serviceId === profile.id);
      const status = resolveUnifiedInstanceStatus(profile, rt, svc);
      if (statusFilter === 'active' && !status.isActive) continue;
      if (statusFilter === 'stopped' && status.isActive) continue;
      const srv = resolveProfileServerSummary(profile, servers);

      for (const proxy of profile.proxies) {
        if (q) {
          const hit =
            proxy.name.toLowerCase().includes(q) ||
            profile.name.toLowerCase().includes(q) ||
            proxy.proxyType.toLowerCase().includes(q) ||
            String(proxy.localPort ?? '').includes(q) ||
            String(proxy.remotePort ?? '').includes(q) ||
            (srv.serverAddr?.toLowerCase().includes(q) ?? false) ||
            proxy.customDomains.some((d) => d.toLowerCase().includes(q));
          if (!hit) continue;
        }
        rows.push({
          profile,
          proxy,
          serverAddr: srv.serverAddr,
          isInstanceActive: status.isActive,
        });
      }
    }
    return rows;
  }, [profiles, runtimes, serviceStatuses, servers, query, statusFilter]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toastManager.add({
        title: t('workspace.copiedAddressToast'),
        description: text,
        type: 'success',
      });
    } catch {
      toastManager.add({ title: text, type: 'info' });
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((cur) => (cur === key ? null : cur));
    }, 1500);
  };

  const toggleChecked = (id: string, checked: boolean) => {
    setCheckedIds((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  };

  return (
    <div className="h-full overflow-auto p-(--dt-space-page) space-y-(--dt-space-section)">
      {versions.length === 0 ? (
        <Alert variant="warning">
          <Download className="size-4" />
          <AlertTitle>{t('overview.noFrpcTitle')}</AlertTitle>
          <AlertDescription>{t('overview.noFrpcDesc')}</AlertDescription>
          <AlertAction>
            <Button size="xs" onClick={() => setWorkspaceSection('versions')}>
              {t('overview.goDownloadFrpc')}
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      {/* 精简 4 格核心状态摘要 */}
      <div className="grid grid-cols-1 gap-(--dt-space-grid) sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label={t('overview.metrics.instances')}
          value={`${runningRuntimes.length} / ${profiles.length}`}
          subtitle={t('overview.metrics.connectedShort', { connected: connectedCount })}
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
        <button
          type="button"
          onClick={() => openConsole(errorCount > 0 ? 'diagnostics' : 'logs')}
          className="text-left"
        >
          <MetricCard
            label={t('overview.metrics.alertsAndPending')}
            value={String(errorCount + pendingCount)}
            subtitle={t('overview.metrics.alertsHint', {
              errors: errorCount,
              pending: pendingCount,
            })}
            icon={<AlertTriangle className="size-4" />}
          />
        </button>
        <button type="button" onClick={() => setWorkspaceSection('versions')} className="text-left">
          <MetricCard
            label={t('overview.metrics.frpcBinary')}
            value={defaultVersion ? `v${defaultVersion.version}` : t('overview.notInstalled')}
            subtitle={t('overview.metrics.versionsInstalled', { count: versions.length })}
            icon={<Server className="size-4" />}
          />
        </button>
      </div>

      {/* 实例快速控制与批量操作 */}
      <Panel
        title={t('overview.instancesListTitle')}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {checkedIds.length > 0 ? (
              <>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => void batchProfileAction(checkedIds, 'start')}
                >
                  <Play className="size-3" />
                  {t('profiles.batch.start', { count: checkedIds.length })}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => void batchProfileAction(checkedIds, 'stop')}
                >
                  <Square className="size-3" />
                  {t('profiles.batch.stop')}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => void batchProfileAction(checkedIds, 'restart')}
                >
                  <RotateCw className="size-3" />
                  {t('profiles.batch.restart')}
                </Button>
              </>
            ) : null}
            <Button size="xs" variant="outline" onClick={() => openImportExport('import')}>
              <FileUp className="size-3.5" />
              {t('profiles.actions.import')}
            </Button>
            <Button size="xs" onClick={() => setWizardOpen(true)}>
              <Sparkles className="size-3.5" />
              {t('sidebar.newInstance')}
            </Button>
          </div>
        }
        flush
      >
        {lastBatchResults && lastBatchResults.length > 0 ? (
          <div className="border-b border-[var(--dt-border-subtle)] px-4 py-2">
            <Alert variant={lastBatchResults.every((r) => r.ok) ? 'success' : 'warning'}>
              <AlertDescription className="text-xs">
                {lastBatchResults
                  .map(
                    (r) =>
                      `${r.profileName}: ${r.ok ? 'OK' : (r.errorMessage ?? t('states.failed'))}`,
                  )
                  .join(' · ')}
              </AlertDescription>
            </Alert>
          </div>
        ) : null}

        <div className="divide-y divide-[var(--dt-border-subtle)]">
          {profiles.length === 0 ? (
            <div className="space-y-3 px-4 py-10 text-center">
              <p className="text-xs text-[var(--dt-text-muted)]">{t('overview.emptyProfiles')}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="xs" onClick={() => setWizardOpen(true)}>
                  <Plus className="size-3.5" />
                  {t('actions.setupWizard')}
                </Button>
                <Button size="xs" variant="outline" onClick={() => openImportExport('import')}>
                  <FileUp className="size-3.5" />
                  {t('profiles.actions.import')}
                </Button>
              </div>
            </div>
          ) : (
            profiles.map((prof) => {
              const rt = runtimes.find((r) => r.profileId === prof.id);
              const svc = serviceStatuses.find((s) => s.serviceId === prof.id);
              const status = resolveUnifiedInstanceStatus(prof, rt, svc);
              const srv = resolveProfileServerSummary(prof, servers);
              const isChecked = checkedIds.includes(prof.id);
              const isRunning = rt?.processState === 'running' || rt?.processState === 'starting';

              return (
                <div
                  key={prof.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={(chk) => toggleChecked(prof.id, Boolean(chk))}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => selectInstance(prof.id, 'tunnels')}
                          className="text-xs font-semibold text-[var(--dt-text-primary)] hover:text-[var(--dt-brand-primary)] hover:underline"
                        >
                          {prof.name}
                        </button>
                        <UnifiedStatusBadge status={status} />
                        {prof.pendingRestart ? (
                          <Badge variant="warning" className="text-[10px]">
                            {t('profiles.pendingRestart')}
                          </Badge>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[11px] text-[var(--dt-text-muted)]">
                        <span>
                          {srv.serverAddr
                            ? `${srv.serverAddr}:${srv.serverPort}`
                            : t('overview.noServerLinked')}
                        </span>
                        <span>
                          · {prof.proxies.length} {t('proxies.sectionTitle')}
                        </span>
                        {prof.visitors.length > 0 ? (
                          <span>· {prof.visitors.length} Visitor</span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {prof.runMode !== 'windowsService' ? (
                      isRunning ? (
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
                      )
                    ) : null}
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => selectInstance(prof.id, 'tunnels')}
                    >
                      {t('workspace.openInstance')}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Panel>

      {/* 跨实例全局隧道速览表 */}
      <Panel
        title={`${t('overview.tunnelsSectionTitle')} (${allTunnelRows.length})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-52">
              <SearchInput
                value={query}
                onValueChange={setQuery}
                placeholder={t('proxies.searchPlaceholder')}
              />
            </div>
            <div className="flex items-center gap-1">
              {(
                [
                  ['all', t('workspace.filters.all')],
                  ['active', t('workspace.filters.running')],
                  ['stopped', t('workspace.filters.stopped')],
                ] as const
              ).map(([k, label]) => (
                <Button
                  key={k}
                  size="xs"
                  variant={statusFilter === k ? 'secondary' : 'ghost'}
                  onClick={() => setStatusFilter(k)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        }
        flush
      >
        <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
          {allTunnelRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--dt-text-muted)]">
              {t('overview.noMatchingTunnels')}
            </div>
          ) : (
            allTunnelRows.map(({ profile, proxy, serverAddr, isInstanceActive }) => {
              const rt = runtimes.find((r) => r.profileId === profile.id);
              const rtProxy = rt?.proxies.find((rp) => rp.name === proxy.name);
              const endpoint = buildTunnelPublicEndpoint(proxy, serverAddr, rtProxy);
              const rowKey = `${profile.id}:${proxy.id}`;

              return (
                <div
                  key={rowKey}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Switch
                      checked={proxy.enabled}
                      onCheckedChange={(enabled) =>
                        void saveProfile(
                          {
                            ...profile,
                            proxies: profile.proxies.map((item) =>
                              item.id === proxy.id ? { ...item, enabled } : item,
                            ),
                          },
                          `${enabled ? 'Enable' : 'Disable'} proxy ${proxy.name}`,
                        )
                      }
                    />
                    <ProxyTypeBadge type={proxy.proxyType} />
                    {proxy.useEncryption ? (
                      <Lock aria-hidden="true" className="size-3 text-[var(--dt-text-muted)]" />
                    ) : null}
                    <span className="font-medium text-[var(--dt-text-primary)]">{proxy.name}</span>
                    <button
                      type="button"
                      onClick={() => selectInstance(profile.id, 'tunnels')}
                      className="rounded bg-[var(--dt-bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--dt-text-muted)] hover:text-[var(--dt-brand-primary)]"
                    >
                      {profile.name}
                    </button>
                    <span className="flex items-center gap-1 font-mono text-[11px] text-[var(--dt-text-secondary)]">
                      <span>{endpoint.localDisplay}</span>
                      <ArrowRight className="size-3 shrink-0 text-[var(--dt-text-muted)]" />
                      <span className="font-medium text-[var(--dt-text-primary)]">
                        {endpoint.remoteDisplay}
                      </span>
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {endpoint.copyText ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => void handleCopy(rowKey, endpoint.copyText!)}
                      >
                        {copiedKey === rowKey ? (
                          <Check className="size-3 text-[var(--dt-status-success-fg)]" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                        {t('workspace.copyShort')}
                      </Button>
                    ) : null}
                    {endpoint.openUrl ? (
                      <a
                        href={endpoint.openUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-6 items-center rounded px-1.5 text-[var(--dt-text-muted)] hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-text-primary)]"
                        title={t('workspace.openInBrowser')}
                      >
                        <Globe className="size-3.5" />
                      </a>
                    ) : null}
                    <Badge
                      variant={
                        !proxy.enabled
                          ? 'secondary'
                          : rtProxy?.state === 'running' || rtProxy?.state === 'registered'
                            ? 'success'
                            : isInstanceActive
                              ? 'warning'
                              : 'secondary'
                      }
                      className="text-[10px]"
                    >
                      {!proxy.enabled
                        ? t('overview.proxyDisabled')
                        : rtProxy?.state
                          ? rtProxy.state
                          : isInstanceActive
                            ? 'active'
                            : t('unifiedStatus.stopped')}
                    </Badge>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Panel>
    </div>
  );
}
