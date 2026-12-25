import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChartNoAxesCombined,
  Download,
  FileUp,
  FolderOpen,
  LayoutGrid,
  Play,
  Plus,
  Square,
  Star,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input-extras';
import { toastManager } from '@/components/ui/toast';
import { cn } from '@/shared/utils/cn';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpErrorMessage } from '../utils/frpFormatters';
import {
  resolveProfileServerSummary,
  resolveUnifiedInstanceStatus,
  statusToneDotClass,
} from '../utils/frpStatus';

export function FrpSidebar(): ReactElement {
  const { t } = useTranslation('frp');
  const [query, setQuery] = useState('');
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);

  const workspaceSection = useFrpStore((s) => s.workspaceSection);
  const selectedProfileId = useFrpStore((s) => s.selectedProfileId);
  const profiles = useFrpStore((s) => s.profiles);
  const servers = useFrpStore((s) => s.servers);
  const versions = useFrpStore((s) => s.versions);
  const runtimes = useFrpStore((s) => s.runtimes);
  const serviceStatuses = useFrpStore((s) => s.serviceStatuses);

  const setWorkspaceSection = useFrpStore((s) => s.setWorkspaceSection);
  const selectInstance = useFrpStore((s) => s.selectInstance);
  const setWizardOpen = useFrpStore((s) => s.setWizardOpen);
  const openImportExport = useFrpStore((s) => s.openImportExport);
  const startProfile = useFrpStore((s) => s.startProfile);
  const stopProfile = useFrpStore((s) => s.stopProfile);
  const openDataDir = useFrpStore((s) => s.openDataDir);

  const sortedAndFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = profiles.filter((p) => {
      if (!q) return true;
      const srv = resolveProfileServerSummary(p, servers);
      return (
        p.name.toLowerCase().includes(q) ||
        p.groupName.toLowerCase().includes(q) ||
        p.environment.toLowerCase().includes(q) ||
        (srv.serverAddr?.toLowerCase().includes(q) ?? false) ||
        p.proxies.some(
          (px) =>
            px.name.toLowerCase().includes(q) ||
            String(px.localPort ?? '').includes(q) ||
            String(px.remotePort ?? '').includes(q) ||
            px.customDomains.some((d) => d.toLowerCase().includes(q)),
        )
      );
    });
    return [...list].sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      const aRun = runtimes.some(
        (r) =>
          r.profileId === a.id && (r.processState === 'running' || r.processState === 'starting'),
      );
      const bRun = runtimes.some(
        (r) =>
          r.profileId === b.id && (r.processState === 'running' || r.processState === 'starting'),
      );
      if (aRun !== bRun) return aRun ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [profiles, servers, runtimes, query]);

  const totalTunnels = profiles.reduce((acc, p) => acc + p.proxies.length + p.visitors.length, 0);
  const runningCount = runtimes.filter(
    (r) => r.processState === 'running' || r.processState === 'starting',
  ).length;
  const defaultVersion = versions.find((v) => v.isDefault) ?? versions[0] ?? null;
  const dashboardServerCount = servers.filter((s) => s.dashboard?.enabled).length;

  const handleQuickToggle = async (profileId: string, isActive: boolean) => {
    setBusyProfileId(profileId);
    try {
      if (isActive) {
        await stopProfile(profileId);
      } else {
        await startProfile(profileId);
      }
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusyProfileId(null);
    }
  };

  return (
    <aside
      aria-label={t('sidebar.ariaLabel')}
      className="flex h-full min-h-0 flex-col bg-[var(--dt-bg-surface)]"
    >
      {/* 顶部主动作与搜索 */}
      <div className="space-y-2 border-b border-[var(--dt-border-subtle)] p-2.5">
        <div className="flex items-center gap-1.5">
          <Button size="xs" className="flex-1" onClick={() => setWizardOpen(true)}>
            <Plus className="size-3.5" />
            {t('sidebar.newInstance')}
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => openImportExport('import')}
            title={t('profiles.actions.import')}
          >
            <FileUp className="size-3.5" />
            {t('sidebar.importShort')}
          </Button>
        </div>

        <SearchInput
          value={query}
          onValueChange={setQuery}
          placeholder={t('sidebar.searchPlaceholder')}
        />
      </div>

      {/* 主导航列表 */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-3">
        {/* 全部隧道概览 */}
        <div>
          <button
            type="button"
            onClick={() => setWorkspaceSection('overview')}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-[var(--dt-radius-md)] px-2.5 py-2 text-left text-xs font-medium transition-colors',
              workspaceSection === 'overview'
                ? 'bg-[var(--dt-brand-primary-soft)] text-[var(--dt-brand-primary)]'
                : 'text-[var(--dt-text-secondary)] hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-text-primary)]',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <LayoutGrid className="size-3.5 shrink-0" />
              <span className="truncate">{t('sidebar.allTunnels')}</span>
            </span>
            <span className="shrink-0 font-mono text-[11px] tabular-nums opacity-80">
              {runningCount > 0 ? `${runningCount}/` : ''}
              {totalTunnels}
            </span>
          </button>
        </div>

        {/* 实例列表 */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2 text-[11px] font-medium text-[var(--dt-text-muted)]">
            <span>{t('sidebar.instancesHeading')}</span>
            <span className="font-mono tabular-nums">{profiles.length}</span>
          </div>

          {sortedAndFiltered.length === 0 ? (
            <div className="rounded-[var(--dt-radius-md)] border border-dashed border-[var(--dt-border-subtle)] px-3 py-5 text-center text-[11px] text-[var(--dt-text-muted)]">
              {profiles.length === 0 ? (
                <div className="space-y-2">
                  <p>{t('sidebar.emptyInstances')}</p>
                  <Button size="xs" variant="outline" onClick={() => setWizardOpen(true)}>
                    <Plus className="size-3" />
                    {t('sidebar.createFirst')}
                  </Button>
                </div>
              ) : (
                t('profiles.empty')
              )}
            </div>
          ) : (
            <div className="space-y-0.5">
              {sortedAndFiltered.map((prof) => {
                const rt = runtimes.find((r) => r.profileId === prof.id);
                const svc = serviceStatuses.find((s) => s.serviceId === prof.id);
                const status = resolveUnifiedInstanceStatus(prof, rt, svc);
                const srv = resolveProfileServerSummary(prof, servers);
                const isSelected = workspaceSection === 'instance' && selectedProfileId === prof.id;
                const tunnelCount = prof.proxies.length + prof.visitors.length;
                const canQuickToggle = prof.runMode !== 'windowsService';
                const isBusy = busyProfileId === prof.id;

                return (
                  <div
                    key={prof.id}
                    className={cn(
                      'group relative flex items-center gap-1 rounded-[var(--dt-radius-md)] transition-colors',
                      isSelected
                        ? 'bg-[var(--dt-brand-primary-soft)] text-[var(--dt-text-primary)]'
                        : 'hover:bg-[var(--dt-bg-subtle)]',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => selectInstance(prof.id)}
                      className="flex min-w-0 flex-1 items-start gap-2 px-2.5 py-2 text-left"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-1.5 size-2 shrink-0 rounded-full',
                          statusToneDotClass(status.tone),
                          status.pulse && 'animate-pulse',
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-medium text-[var(--dt-text-primary)]">
                            {prof.name}
                          </span>
                          {prof.favorite ? (
                            <Star className="size-2.5 shrink-0 fill-amber-400 text-amber-500" />
                          ) : null}
                          {prof.pendingRestart ? (
                            <span
                              title={t('profiles.pendingRestart')}
                              className="size-1.5 shrink-0 rounded-full bg-[var(--dt-status-warning-fg)]"
                            />
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-[10px] text-[var(--dt-text-muted)]">
                          <span className="truncate">
                            {srv.serverAddr
                              ? `${srv.serverAddr}:${srv.serverPort}`
                              : t('sidebar.unconfiguredServer')}
                          </span>
                          <span className="shrink-0">· {tunnelCount}</span>
                        </div>
                      </div>
                    </button>

                    {canQuickToggle ? (
                      <div className="pr-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          disabled={isBusy}
                          title={
                            status.isActive
                              ? t('profiles.actions.stop')
                              : t('profiles.actions.start')
                          }
                          aria-label={
                            status.isActive
                              ? t('profiles.actions.stop')
                              : t('profiles.actions.start')
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleQuickToggle(prof.id, status.isActive);
                          }}
                        >
                          {status.isActive ? (
                            <Square className="size-3 text-[var(--dt-status-error-fg)]" />
                          ) : (
                            <Play className="size-3 text-[var(--dt-status-success-fg)]" />
                          )}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 底部低频基础设施入口 */}
      <div className="space-y-1 border-t border-[var(--dt-border-subtle)] p-2">
        <div className="px-2 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-[var(--dt-text-muted)]">
          {t('sidebar.infrastructureHeading')}
        </div>

        <button
          type="button"
          onClick={() => setWorkspaceSection('servers')}
          className={cn(
            'flex w-full items-center justify-between gap-2 rounded-[var(--dt-radius-md)] px-2.5 py-1.5 text-left text-xs transition-colors',
            workspaceSection === 'servers'
              ? 'bg-[var(--dt-brand-primary-soft)] font-medium text-[var(--dt-brand-primary)]'
              : 'text-[var(--dt-text-secondary)] hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-text-primary)]',
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <ChartNoAxesCombined className="size-3.5 shrink-0" />
            <span className="truncate">{t('sidebar.serversAndMonitor')}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums">
            {dashboardServerCount > 0 ? (
              <span
                title={t('sidebar.dashboardEnabledHint', { count: dashboardServerCount })}
                className="size-1.5 rounded-full bg-[var(--dt-status-success-fg)]"
              />
            ) : null}
            {servers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setWorkspaceSection('versions')}
          className={cn(
            'flex w-full items-center justify-between gap-2 rounded-[var(--dt-radius-md)] px-2.5 py-1.5 text-left text-xs transition-colors',
            workspaceSection === 'versions'
              ? 'bg-[var(--dt-brand-primary-soft)] font-medium text-[var(--dt-brand-primary)]'
              : 'text-[var(--dt-text-secondary)] hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-text-primary)]',
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Download className="size-3.5 shrink-0" />
            <span className="truncate">{t('sidebar.frpcCore')}</span>
          </span>
          {defaultVersion ? (
            <span className="shrink-0 font-mono text-[10px] text-[var(--dt-text-muted)]">
              v{defaultVersion.version}
            </span>
          ) : (
            <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
              {t('overview.notInstalled')}
            </Badge>
          )}
        </button>

        <button
          type="button"
          onClick={() => void openDataDir()}
          className="flex w-full items-center gap-2 rounded-[var(--dt-radius-md)] px-2.5 py-1.5 text-left text-xs text-[var(--dt-text-muted)] transition-colors hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-text-primary)]"
        >
          <FolderOpen className="size-3.5 shrink-0" />
          <span className="truncate">{t('actions.openDataDir')}</span>
        </button>
      </div>
    </aside>
  );
}
