import { lazy, Suspense, useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  Ellipsis,
  ExternalLink,
  FileCode2,
  FileDown,
  FileUp,
  GitCompare,
  Globe,
  History,
  Lock,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCw,
  Route,
  Save,
  Send,
  Server,
  Settings2,
  Shield,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { navigateToModule } from '@/app/navigation';
import { PropertyGrid } from '@/components/data-display';
import { ConfigEditor } from '@/components/editors';
import { LoadingState } from '@/components/feedback';
import { Icon } from '@/components/icons';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/input-extras';
import { Label } from '@/components/ui/label';
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import type {
  ConfigFormat,
  FrpTransportProtocol,
  FrpcProfileDto,
  ProfileRunMode,
  ProfileStartupPolicy,
  ProxyConfigDto,
  ValidationReportDto,
  VisitorConfigDto,
} from '@/shared/ipc';
import { useSettingsStore } from '@/stores';
import { CommittedInput } from '../components/CommittedInput';
import { ConfigValidationPanel } from '../components/ConfigValidationPanel';
import {
  ProxyHealthIndicator,
  ProxyTypeBadge,
  UnifiedStatusBadge,
} from '../components/FrpStatusBadges';
import { ProxyEditorDialog } from '../components/ProxyEditorDialog';
import { SecretField } from '../components/SecretField';
import { VisitorEditorDialog } from '../components/VisitorEditorDialog';
import { readFrpModuleSettings } from '../settings/registerFrpSettings';
import { useFrpStore } from '../stores/useFrpStore';
import type { FrpInstanceSubTab } from '../types/frpTypes';
import {
  formatFrpBytes,
  formatFrpDateTime,
  formatFrpErrorMessage,
  parseFrpPort,
} from '../utils/frpFormatters';
import {
  buildTunnelPublicEndpoint,
  resolveProfileServerSummary,
  resolveUnifiedInstanceStatus,
} from '../utils/frpStatus';

const LazyDiffViewer = lazy(async () => {
  const mod = await import('@/components/editors');
  return { default: mod.ConfigDiffViewer };
});

type TunnelFilterType = 'all' | 'tcpUdp' | 'web' | 'private' | 'visitors';

async function copyTextWithToast(text: string, successTitle: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toastManager.add({ title: successTitle, description: text, type: 'success' });
  } catch {
    toastManager.add({ title: text, type: 'info' });
  }
}

export function InstanceWorkspaceView(): ReactElement {
  const { t } = useTranslation(['frp', 'api', 'common']);
  const navigate = useNavigate();
  const [targetRoute] = useSearchParams();

  const profiles = useFrpStore((s) => s.profiles);
  const servers = useFrpStore((s) => s.servers);
  const versions = useFrpStore((s) => s.versions);
  const credentials = useFrpStore((s) => s.credentials);
  const runtimes = useFrpStore((s) => s.runtimes);
  const serviceStatuses = useFrpStore((s) => s.serviceStatuses);
  const selectedProfileId = useFrpStore((s) => s.selectedProfileId);
  const instanceSubTab = useFrpStore((s) => s.instanceSubTab);

  const setInstanceSubTab = useFrpStore((s) => s.setInstanceSubTab);
  const setSelectedProfileId = useFrpStore((s) => s.setSelectedProfileId);
  const setSelectedServerId = useFrpStore((s) => s.setSelectedServerId);
  const setWorkspaceSection = useFrpStore((s) => s.setWorkspaceSection);
  const setWizardOpen = useFrpStore((s) => s.setWizardOpen);
  const openImportExport = useFrpStore((s) => s.openImportExport);
  const openConsole = useFrpStore((s) => s.openConsole);

  const saveProfile = useFrpStore((s) => s.saveProfile);
  const deleteProfile = useFrpStore((s) => s.deleteProfile);
  const saveServer = useFrpStore((s) => s.saveServer);
  const saveCredential = useFrpStore((s) => s.saveCredential);
  const startProfile = useFrpStore((s) => s.startProfile);
  const stopProfile = useFrpStore((s) => s.stopProfile);
  const restartProfile = useFrpStore((s) => s.restartProfile);
  const reloadProfile = useFrpStore((s) => s.reloadProfile);
  const runDiagnostics = useFrpStore((s) => s.runDiagnostics);
  const pickDirectory = useFrpStore((s) => s.pickDirectory);
  const serviceAction = useFrpStore((s) => s.serviceAction);
  const refreshServiceStatus = useFrpStore((s) => s.refreshServiceStatus);

  const [actionBusy, setActionBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<FrpcProfileDto | null>(null);

  const activeProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;

  if (!activeProfile) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="max-w-md space-y-4 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[var(--dt-brand-primary-soft)] text-[var(--dt-brand-primary)]">
            <Route className="size-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--dt-text-primary)]">
              {t('workspace.emptyTitle')}
            </h2>
            <p className="text-xs text-[var(--dt-text-muted)]">{t('workspace.emptyDesc')}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button size="sm" onClick={() => setWizardOpen(true)}>
              <Sparkles className="size-3.5" />
              {t('actions.setupWizard')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => openImportExport('import')}>
              <FileUp className="size-3.5" />
              {t('profiles.actions.import')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const runtime = runtimes.find((r) => r.profileId === activeProfile.id);
  const serviceStatus = serviceStatuses.find((s) => s.serviceId === activeProfile.id);
  const unifiedStatus = resolveUnifiedInstanceStatus(activeProfile, runtime, serviceStatus);
  const serverInfo = resolveProfileServerSummary(activeProfile, servers);
  const pinnedVer = activeProfile.versionId
    ? versions.find((v) => v.id === activeProfile.versionId)
    : (versions.find((v) => v.isDefault) ?? versions[0]);
  const isRunningProcess =
    runtime?.processState === 'running' || runtime?.processState === 'starting';

  const runAction = async (fn: () => Promise<void>, successToast?: string) => {
    setActionBusy(true);
    try {
      await fn();
      if (successToast) {
        toastManager.add({ title: successToast, type: 'success' });
      }
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDiagnoseNow = async () => {
    openConsole('diagnostics');
    try {
      await runDiagnostics(activeProfile.id);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* 固定实例顶栏 */}
      <header className="shrink-0 border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-(--dt-space-page) pt-3 pb-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-semibold text-[var(--dt-text-primary)]">
                {activeProfile.name}
              </h1>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={t('profiles.actions.toggleFavorite')}
                onClick={() =>
                  void saveProfile(
                    { ...activeProfile, favorite: !activeProfile.favorite },
                    'Toggle favorite',
                  )
                }
              >
                <Star
                  className={`size-3.5 ${
                    activeProfile.favorite
                      ? 'fill-amber-400 text-amber-500'
                      : 'text-[var(--dt-text-muted)]'
                  }`}
                />
              </Button>
              <UnifiedStatusBadge status={unifiedStatus} />
              <span className="rounded bg-[var(--dt-bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--dt-text-muted)]">
                {activeProfile.environment}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[var(--dt-text-muted)]">
              {serverInfo.server ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedServerId(serverInfo.server!.id);
                    setWorkspaceSection('servers');
                  }}
                  className="inline-flex items-center gap-1 hover:text-[var(--dt-brand-primary)] hover:underline"
                >
                  <Server className="size-3" />
                  {serverInfo.server.name} ({serverInfo.serverAddr}:{serverInfo.serverPort})
                </button>
              ) : (
                <span>
                  {serverInfo.serverAddr
                    ? `${serverInfo.serverAddr}:${serverInfo.serverPort} (${t('profiles.standaloneServer')})`
                    : t('overview.noServerLinked')}
                </span>
              )}
              {pinnedVer ? <span>· frpc v{pinnedVer.version}</span> : null}
              {runtime?.pid ? (
                <button
                  type="button"
                  onClick={() =>
                    navigateToModule(navigate, 'process', { pid: runtime.pid ?? undefined })
                  }
                  className="inline-flex items-center gap-0.5 hover:text-[var(--dt-brand-primary)] hover:underline"
                  title={t('overview.inspectInProcessManager')}
                >
                  · PID {runtime.pid}
                  <ExternalLink className="size-2.5" />
                </button>
              ) : null}
              {runtime?.memoryBytes ? (
                <span className="tabular-nums">· {formatFrpBytes(runtime.memoryBytes)}</span>
              ) : null}
              {runtime?.restartCount ? (
                <span>· {t('overview.restartsCount', { count: runtime.restartCount })}</span>
              ) : null}
            </div>
          </div>

          {/* 上下文主控按钮组 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activeProfile.runMode !== 'windowsService' ? (
              isRunningProcess ? (
                <>
                  {activeProfile.enableAdminApi ? (
                    <Button
                      size="xs"
                      variant={activeProfile.pendingRestart ? 'default' : 'outline'}
                      disabled={actionBusy}
                      onClick={() =>
                        void runAction(
                          () => reloadProfile(activeProfile.id),
                          t('profiles.reloadedToast'),
                        )
                      }
                    >
                      <RefreshCw className="size-3" />
                      {t('profiles.actions.hotReload')}
                    </Button>
                  ) : null}
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={actionBusy}
                    onClick={() => void runAction(() => restartProfile(activeProfile.id))}
                  >
                    <RotateCw className="size-3" />
                    {t('profiles.actions.restart')}
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={actionBusy}
                    onClick={() => void runAction(() => stopProfile(activeProfile.id))}
                  >
                    <Square className="size-3" />
                    {t('profiles.actions.stop')}
                  </Button>
                </>
              ) : (
                <Button
                  size="xs"
                  disabled={actionBusy}
                  onClick={() =>
                    void runAction(() => startProfile(activeProfile.id), t('profiles.startedToast'))
                  }
                >
                  <Play className="size-3" />
                  {t('profiles.actions.start')}
                </Button>
              )
            ) : (
              <Button size="xs" variant="outline" onClick={() => setInstanceSubTab('settings')}>
                <Shield className="size-3.5" />
                {t('workspace.manageService')}
              </Button>
            )}

            <Button size="xs" variant="ghost" onClick={() => void handleDiagnoseNow()}>
              <Stethoscope className="size-3.5" />
              {t('workspace.diagnose')}
            </Button>

            <Menu>
              <MenuTrigger
                render={
                  <Button size="icon-xs" variant="ghost" aria-label={t('workspace.moreActions')}>
                    <Ellipsis className="size-4" />
                  </Button>
                }
              />
              <MenuPopup align="end">
                <MenuItem onClick={() => openImportExport('export')}>
                  <FileDown className="size-3.5" />
                  {t('profiles.actions.export')}
                </MenuItem>
                <MenuItem onClick={() => openImportExport('import')}>
                  <FileUp className="size-3.5" />
                  {t('profiles.actions.import')}
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    const now = Date.now();
                    void saveProfile(
                      {
                        ...activeProfile,
                        id: `prof_${now.toString(36)}`,
                        name: `${activeProfile.name} (Copy)`,
                        createdAtMs: now,
                        updatedAtMs: now,
                      },
                      'Duplicated profile',
                    ).then((saved) => setSelectedProfileId(saved.id));
                  }}
                >
                  <Copy className="size-3.5" />
                  {t('actions.duplicate')}
                </MenuItem>
                <MenuSeparator />
                <MenuItem variant="destructive" onClick={() => setDeleteTarget(activeProfile)}>
                  <Trash2 className="size-3.5" />
                  {t('actions.delete')}
                </MenuItem>
              </MenuPopup>
            </Menu>
          </div>
        </div>

        {/* 实例内 3 个清晰子页签 */}
        <div className="mt-2.5">
          <Tabs
            value={instanceSubTab}
            onValueChange={(next) => setInstanceSubTab(next as FrpInstanceSubTab)}
          >
            <TabsList size="sm" variant="underline">
              <TabsTab value="tunnels">
                <Route className="size-3.5" />
                {t('workspace.tabs.tunnels')} (
                {activeProfile.proxies.length + activeProfile.visitors.length})
              </TabsTab>
              <TabsTab value="source">
                <FileCode2 className="size-3.5" />
                {t('workspace.tabs.source')}
              </TabsTab>
              <TabsTab value="settings">
                <Settings2 className="size-3.5" />
                {t('workspace.tabs.settings')}
              </TabsTab>
            </TabsList>
          </Tabs>
        </div>
      </header>

      {/* 工作区主体 */}
      <div className="min-h-0 flex-1 overflow-auto p-(--dt-space-page) space-y-(--dt-space-section)">
        {/* 脏状态即时生效条 */}
        {isRunningProcess &&
        activeProfile.pendingRestart &&
        activeProfile.runMode !== 'windowsService' ? (
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertDescription className="text-xs">
              {t('workspace.pendingApplyBanner')}
            </AlertDescription>
            <AlertAction>
              <div className="flex items-center gap-1.5">
                {activeProfile.enableAdminApi ? (
                  <Button
                    size="xs"
                    disabled={actionBusy}
                    onClick={() =>
                      void runAction(
                        () => reloadProfile(activeProfile.id),
                        t('profiles.reloadedToast'),
                      )
                    }
                  >
                    <RefreshCw className="size-3" />
                    {t('workspace.applyHotReload')}
                  </Button>
                ) : null}
                <Button
                  size="xs"
                  variant="outline"
                  disabled={actionBusy}
                  onClick={() => void runAction(() => restartProfile(activeProfile.id))}
                >
                  <RotateCw className="size-3" />
                  {t('workspace.applyRestart')}
                </Button>
              </div>
            </AlertAction>
          </Alert>
        ) : null}

        {/* 最近错误条 */}
        {runtime?.lastError ? (
          <Alert variant="error">
            <AlertTriangle className="size-4" />
            <AlertDescription className="font-mono text-xs">{runtime.lastError}</AlertDescription>
            <AlertAction>
              <div className="flex items-center gap-1.5">
                <Button size="xs" variant="outline" onClick={() => openConsole('logs')}>
                  {t('workspace.viewLogs')}
                </Button>
                <Button size="xs" variant="ghost" onClick={() => void handleDiagnoseNow()}>
                  {t('workspace.diagnose')}
                </Button>
              </div>
            </AlertAction>
          </Alert>
        ) : null}

        {instanceSubTab === 'tunnels' ? (
          <InstanceTunnelsPanel
            key={activeProfile.id + (targetRoute.get('proxy') || '')}
            profile={activeProfile}
            serverAddr={serverInfo.serverAddr}
            runtime={runtime}
            credentials={credentials}
            onSaveProfile={saveProfile}
            onSaveCredential={saveCredential}
            onPickDirectory={pickDirectory}
          />
        ) : null}

        {instanceSubTab === 'source' ? <InstanceSourcePanel profile={activeProfile} /> : null}

        {instanceSubTab === 'settings' ? (
          <InstanceSettingsPanel
            key={activeProfile.id}
            profile={activeProfile}
            servers={servers}
            versions={versions}
            credentials={credentials}
            serviceStatus={serviceStatus}
            onSaveProfile={saveProfile}
            onSaveServer={saveServer}
            onSaveCredential={saveCredential}
            onServiceAction={serviceAction}
            onRefreshServiceStatus={refreshServiceStatus}
            onOpenServer={(serverId) => {
              setSelectedServerId(serverId);
              setWorkspaceSection('servers');
            }}
          />
        ) : null}
      </div>

      <DangerDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t('profiles.deleteConfirmTitle')}
        description={t('profiles.deleteConfirmDesc', { name: deleteTarget?.name ?? '' })}
        confirmLabel={t('actions.delete')}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteProfile(deleteTarget.id);
            setDeleteTarget(null);
          } catch (err) {
            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
          }
        }}
      />
    </div>
  );
}

/* ==================== Sub-panel 1: 隧道规则 (Proxies + Visitors) ==================== */

function InstanceTunnelsPanel({
  profile,
  serverAddr,
  runtime,
  credentials,
  onSaveProfile,
  onSaveCredential,
  onPickDirectory,
}: {
  readonly profile: FrpcProfileDto;
  readonly serverAddr: string | null;
  readonly runtime: ReturnType<typeof useFrpStore.getState>['runtimes'][number] | undefined;
  readonly credentials: ReturnType<typeof useFrpStore.getState>['credentials'];
  readonly onSaveProfile: ReturnType<typeof useFrpStore.getState>['saveProfile'];
  readonly onSaveCredential: ReturnType<typeof useFrpStore.getState>['saveCredential'];
  readonly onPickDirectory: ReturnType<typeof useFrpStore.getState>['pickDirectory'];
}): ReactElement {
  const { t } = useTranslation(['frp', 'api']);
  const navigate = useNavigate();

  const [route] = useSearchParams();
  const proxyId = route.get('proxy');
  const [search, setSearch] = useState(
    () => profile.proxies.find((x) => x.id === proxyId)?.name || '',
  );
  const [typeFilter, setTypeFilter] = useState<TunnelFilterType>('all');
  const requestedProxy = profile.proxies.find((x) => x.id === proxyId);
  const [proxyEditorOpen, setProxyEditorOpen] = useState(!!requestedProxy);
  const [editingProxy, setEditingProxy] = useState<ProxyConfigDto | null>(requestedProxy || null);
  const [visitorEditorOpen, setVisitorEditorOpen] = useState(false);
  const [editingVisitor, setEditingVisitor] = useState<VisitorConfigDto | null>(null);
  const [deleteProxyTarget, setDeleteProxyTarget] = useState<ProxyConfigDto | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredProxies = useMemo(() => {
    if (typeFilter === 'visitors') return [];
    const q = search.trim().toLowerCase();
    return profile.proxies.filter((px) => {
      if (typeFilter === 'tcpUdp' && px.proxyType !== 'tcp' && px.proxyType !== 'udp') {
        return false;
      }
      if (
        typeFilter === 'web' &&
        px.proxyType !== 'http' &&
        px.proxyType !== 'https' &&
        px.proxyType !== 'tcpmux'
      ) {
        return false;
      }
      if (
        typeFilter === 'private' &&
        px.proxyType !== 'stcp' &&
        px.proxyType !== 'sudp' &&
        px.proxyType !== 'xtcp'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        px.name.toLowerCase().includes(q) ||
        px.proxyType.toLowerCase().includes(q) ||
        String(px.localPort ?? '').includes(q) ||
        String(px.remotePort ?? '').includes(q) ||
        px.customDomains.some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [profile.proxies, search, typeFilter]);

  const filteredVisitors = useMemo(() => {
    if (typeFilter !== 'all' && typeFilter !== 'visitors') return [];
    const q = search.trim().toLowerCase();
    if (!q) return profile.visitors;
    return profile.visitors.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.serverName.toLowerCase().includes(q) ||
        String(v.bindPort).includes(q),
    );
  }, [profile.visitors, search, typeFilter]);

  const handleCopy = async (id: string, text: string) => {
    await copyTextWithToast(text, t('workspace.copiedAddressToast'));
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur));
    }, 1500);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-56">
            <SearchInput
              value={search}
              onValueChange={setSearch}
              placeholder={t('proxies.searchPlaceholder')}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['all', t('workspace.filters.all')],
                ['tcpUdp', 'TCP/UDP'],
                ['web', 'HTTP/S'],
                ['private', t('workspace.filters.private')],
                ['visitors', 'Visitor'],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="xs"
                variant={typeFilter === key ? 'secondary' : 'ghost'}
                onClick={() => setTypeFilter(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setEditingVisitor(null);
              setVisitorEditorOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            {t('visitors.actions.add')}
          </Button>
          <Button
            size="xs"
            onClick={() => {
              setEditingProxy(null);
              setProxyEditorOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            {t('proxies.actions.add')}
          </Button>
        </div>
      </div>

      {typeFilter !== 'visitors' ? (
        <Panel title={`${t('proxies.sectionTitle')} (${filteredProxies.length})`} flush>
          <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
            {filteredProxies.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--dt-text-muted)]">
                {profile.proxies.length === 0 ? (
                  <div className="space-y-2">
                    <p>{t('proxies.empty')}</p>
                    <Button
                      size="xs"
                      onClick={() => {
                        setEditingProxy(null);
                        setProxyEditorOpen(true);
                      }}
                    >
                      <Plus className="size-3.5" />
                      {t('proxies.actions.add')}
                    </Button>
                  </div>
                ) : (
                  t('dashboard.noResults')
                )}
              </div>
            ) : (
              filteredProxies.map((px) => {
                const live = runtime?.proxies.find((r) => r.name === px.name);
                const endpoint = buildTunnelPublicEndpoint(px, serverAddr, live);

                return (
                  <div
                    key={px.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Switch
                          checked={px.enabled}
                          onCheckedChange={(enabled) =>
                            void onSaveProfile(
                              {
                                ...profile,
                                proxies: profile.proxies.map((item) =>
                                  item.id === px.id ? { ...item, enabled } : item,
                                ),
                              },
                              `${enabled ? 'Enable' : 'Disable'} proxy ${px.name}`,
                            )
                          }
                        />
                        <ProxyTypeBadge type={px.proxyType} />
                        <span
                          className={`text-xs font-semibold ${
                            px.enabled
                              ? 'text-[var(--dt-text-primary)]'
                              : 'text-[var(--dt-text-muted)] line-through'
                          }`}
                        >
                          {px.name}
                        </span>
                        {px.useEncryption ? (
                          <Lock aria-hidden="true" className="size-3 text-[var(--dt-text-muted)]" />
                        ) : null}
                        {px.plugin && px.plugin.pluginType !== 'none' ? (
                          <Badge variant="secondary" className="text-[10px]">
                            plugin:{px.plugin.pluginType}
                          </Badge>
                        ) : null}
                        {live ? <ProxyHealthIndicator health={live.health} /> : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-[var(--dt-text-secondary)]">
                        <span>{endpoint.localDisplay}</span>
                        <ArrowRight className="size-3 shrink-0 text-[var(--dt-text-muted)]" />
                        <span className="font-medium text-[var(--dt-text-primary)]">
                          {endpoint.remoteDisplay}
                        </span>
                        {endpoint.copyText ? (
                          <button
                            type="button"
                            onClick={() => void handleCopy(px.id, endpoint.copyText!)}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[var(--dt-text-muted)] transition-colors hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-brand-primary)]"
                            title={t('workspace.copyAddress')}
                          >
                            {copiedId === px.id ? (
                              <Check className="size-3 text-[var(--dt-status-success-fg)]" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                            <span>{t('workspace.copyShort')}</span>
                          </button>
                        ) : null}
                        {live?.curConns != null ? (
                          <span className="tabular-nums text-[var(--dt-text-muted)]">
                            · {live.curConns} conn
                          </span>
                        ) : null}
                        {live?.todayTrafficInBytes != null ? (
                          <span className="tabular-nums text-[var(--dt-text-muted)]">
                            · ↓ {formatFrpBytes(live.todayTrafficInBytes)} / ↑{' '}
                            {formatFrpBytes(live.todayTrafficOutBytes ?? 0)}
                          </span>
                        ) : null}
                      </div>

                      {live?.err ? (
                        <div className="font-mono text-[11px] text-[var(--dt-status-error-fg)]">
                          {live.err}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {endpoint.openUrl ? (
                        <a
                          href={endpoint.openUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-7 items-center gap-1 rounded-[var(--dt-radius-sm)] px-2 text-xs text-[var(--dt-text-secondary)] hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-text-primary)]"
                          title={t('workspace.openInBrowser')}
                        >
                          <Globe className="size-3.5" />
                        </a>
                      ) : null}
                      {(px.proxyType === 'http' || px.proxyType === 'https') &&
                      px.customDomains[0] ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          title={t('api:openForPort')}
                          onClick={() =>
                            navigateToModule(navigate, 'api', {
                              host: px.customDomains[0],
                              localPort: px.proxyType === 'https' ? 443 : 80,
                              scheme: px.proxyType,
                            })
                          }
                        >
                          <Icon icon={Send} size={13} />
                        </Button>
                      ) : null}
                      {px.localPort ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() =>
                            navigateToModule(navigate, 'process', {
                              port: px.localPort ?? undefined,
                            })
                          }
                          title={t('proxies.checkPortInProcess')}
                        >
                          <ExternalLink className="size-3" />:{px.localPort}
                        </Button>
                      ) : null}
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          setEditingProxy(px);
                          setProxyEditorOpen(true);
                        }}
                      >
                        <Edit2 className="size-3" />
                        {t('actions.edit')}
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={t('actions.delete')}
                        onClick={() => setDeleteProxyTarget(px)}
                      >
                        <Trash2 className="size-3.5 text-[var(--dt-status-error-fg)]" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Panel>
      ) : null}

      {filteredVisitors.length > 0 || typeFilter === 'visitors' ? (
        <Panel title={`${t('visitors.sectionTitle')} (${filteredVisitors.length})`} flush>
          <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
            {filteredVisitors.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
                {t('visitors.empty')}
              </div>
            ) : (
              filteredVisitors.map((vis) => {
                const bindText = `${vis.bindAddr}:${vis.bindPort}`;
                return (
                  <div
                    key={vis.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Switch
                          checked={vis.enabled}
                          onCheckedChange={(enabled) =>
                            void onSaveProfile(
                              {
                                ...profile,
                                visitors: profile.visitors.map((v) =>
                                  v.id === vis.id ? { ...v, enabled } : v,
                                ),
                              },
                              `${enabled ? 'Enable' : 'Disable'} visitor ${vis.name}`,
                            )
                          }
                        />
                        <ProxyTypeBadge type={vis.visitorType} />
                        <span className="text-xs font-semibold">{vis.name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--dt-text-secondary)]">
                        <Power className="size-3 text-[var(--dt-text-muted)]" />
                        <span>
                          {bindText} → {vis.serverName}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(vis.id, bindText)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[var(--dt-text-muted)] hover:bg-[var(--dt-bg-subtle)] hover:text-[var(--dt-brand-primary)]"
                        >
                          {copiedId === vis.id ? (
                            <Check className="size-3 text-[var(--dt-status-success-fg)]" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                          <span>{t('workspace.copyShort')}</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          setEditingVisitor(vis);
                          setVisitorEditorOpen(true);
                        }}
                      >
                        <Edit2 className="size-3" />
                        {t('actions.edit')}
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={t('actions.delete')}
                        onClick={() =>
                          void onSaveProfile(
                            {
                              ...profile,
                              visitors: profile.visitors.filter((v) => v.id !== vis.id),
                            },
                            `Delete visitor ${vis.name}`,
                          )
                        }
                      >
                        <Trash2 className="size-3.5 text-[var(--dt-status-error-fg)]" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Panel>
      ) : null}

      <ProxyEditorDialog
        open={proxyEditorOpen}
        onOpenChange={setProxyEditorOpen}
        initial={editingProxy}
        credentials={credentials}
        onPickDirectory={onPickDirectory}
        onSaveCredential={onSaveCredential}
        onSave={async (px) => {
          try {
            const exists = profile.proxies.some((item) => item.id === px.id);
            const nextProxies = exists
              ? profile.proxies.map((item) => (item.id === px.id ? px : item))
              : [...profile.proxies, px];
            await onSaveProfile(
              { ...profile, proxies: nextProxies },
              `${exists ? 'Updated' : 'Added'} proxy ${px.name}`,
            );
          } catch (err) {
            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
          }
        }}
      />

      <VisitorEditorDialog
        open={visitorEditorOpen}
        onOpenChange={setVisitorEditorOpen}
        initial={editingVisitor}
        credentials={credentials}
        onSaveCredential={onSaveCredential}
        onSave={async (vis) => {
          try {
            const exists = profile.visitors.some((item) => item.id === vis.id);
            const nextVisitors = exists
              ? profile.visitors.map((item) => (item.id === vis.id ? vis : item))
              : [...profile.visitors, vis];
            await onSaveProfile(
              { ...profile, visitors: nextVisitors },
              `${exists ? 'Updated' : 'Added'} visitor ${vis.name}`,
            );
          } catch (err) {
            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
          }
        }}
      />

      <DangerDialog
        open={deleteProxyTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteProxyTarget(null);
        }}
        title={t('proxies.deleteConfirmTitle')}
        description={t('proxies.deleteConfirmDesc', { name: deleteProxyTarget?.name ?? '' })}
        confirmLabel={t('actions.delete')}
        onConfirm={async () => {
          if (!deleteProxyTarget) return;
          await onSaveProfile(
            {
              ...profile,
              proxies: profile.proxies.filter((item) => item.id !== deleteProxyTarget.id),
            },
            `Deleted proxy ${deleteProxyTarget.name}`,
          );
          setDeleteProxyTarget(null);
        }}
      />
    </div>
  );
}

/* ==================== Sub-panel 2: 源码与历史 (双向同步) ==================== */

function InstanceSourcePanel({ profile }: { readonly profile: FrpcProfileDto }): ReactElement {
  const { t } = useTranslation('frp');
  const moduleSettings = useSettingsStore((s) => s.moduleSettings);
  const frpCfg = readFrpModuleSettings(moduleSettings);

  const profileHistory = useFrpStore((s) => s.profileHistory);
  const capabilities = useFrpStore((s) => s.capabilities);
  const renderProfileSource = useFrpStore((s) => s.renderProfileSource);
  const applyProfileSource = useFrpStore((s) => s.applyProfileSource);
  const validateProfile = useFrpStore((s) => s.validateProfile);
  const loadProfileHistory = useFrpStore((s) => s.loadProfileHistory);
  const markLastKnownGood = useFrpStore((s) => s.markLastKnownGood);
  const restoreConfigHistory = useFrpStore((s) => s.restoreConfigHistory);

  const [format, setFormat] = useState<ConfigFormat>(profile.configFormat);
  const [source, setSource] = useState('');
  const [renderedBaseline, setRenderedBaseline] = useState('');
  const [validation, setValidation] = useState<ValidationReportDto | null>(null);
  const [subMode, setSubMode] = useState<'editor' | 'diff' | 'history'>('editor');
  const [compareTarget, setCompareTarget] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadProfileHistory(profile.id);
    void renderProfileSource(profile, profile.configFormat)
      .then((src) => {
        if (cancelled) return;
        setFormat(profile.configFormat);
        setSource(src);
        setRenderedBaseline(src);
        setCompareTarget(src);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile, renderProfileSource, loadProfileHistory]);

  const markers = useMemo(
    () =>
      (validation?.issues ?? [])
        .filter((i) => typeof i.line === 'number' && i.line > 0)
        .map((i) => ({
          line: i.line as number,
          severity:
            i.severity === 'error'
              ? ('error' as const)
              : i.severity === 'warning'
                ? ('warning' as const)
                : ('info' as const),
          message: `${translateDynamicKey(`frp:${i.messageKey}`, i.params ?? {})}${
            i.rawDetail ? `: ${i.rawDetail}` : ''
          }`,
        })),
    [validation],
  );

  const isModified = source !== renderedBaseline;

  const handleFormatSwitch = async (nextFmt: ConfigFormat) => {
    setFormat(nextFmt);
    try {
      const nextSrc = await renderProfileSource(profile, nextFmt);
      setSource(nextSrc);
      setRenderedBaseline(nextSrc);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  const handleSaveAndSync = async () => {
    setBusy(true);
    try {
      await applyProfileSource(profile.id, source, format, `Edited ${format.toUpperCase()} source`);
      setRenderedBaseline(source);
      toastManager.add({ title: t('workspace.sourceSyncedToast'), type: 'success' });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async () => {
    setBusy(true);
    try {
      const report = await validateProfile({ ...profile, configFormat: format }, source, true);
      setValidation(report);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isModified ? (
            <Badge variant="warning">{t('editor.status.modified')}</Badge>
          ) : (
            <Badge variant="success">{t('editor.status.saved')}</Badge>
          )}
          {capabilities ? (
            <Badge variant="secondary">
              {t('editor.compatBadge', { ver: capabilities.versionLabel })}
            </Badge>
          ) : null}
          {profile.hasUnrepresentableSource ? (
            <Badge variant="info">{t('workspace.rawTemplateModeBadge')}</Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="xs"
            variant={subMode === 'editor' ? 'secondary' : 'ghost'}
            onClick={() => setSubMode('editor')}
          >
            {t('editor.tabs.source')}
          </Button>
          <Button
            size="xs"
            variant={subMode === 'diff' ? 'secondary' : 'ghost'}
            onClick={() => setSubMode('diff')}
          >
            <GitCompare className="size-3.5" />
            {t('editor.tabs.diff')}
          </Button>
          <Button
            size="xs"
            variant={subMode === 'history' ? 'secondary' : 'ghost'}
            onClick={() => setSubMode('history')}
          >
            <History className="size-3.5" />
            {t('editor.tabs.history')} ({profileHistory.length})
          </Button>
        </div>
      </div>

      {subMode === 'editor' ? (
        <>
          <ConfigEditor
            title={t('editor.monacoTitle')}
            value={source}
            onChange={setSource}
            language={format}
            modelUri={`frp/${profile.id}.${format}`}
            userFontSizePx={frpCfg.editorFontSizePx}
            markers={markers}
            height={380}
            toolbarExtra={
              <div className="flex flex-wrap items-center gap-1.5">
                <Select
                  value={format}
                  onValueChange={(v) => void handleFormatSwitch(v as ConfigFormat)}
                >
                  <SelectTrigger className="h-7 w-24 text-xs">
                    <SelectValue>{format.toUpperCase()}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="toml">TOML</SelectItem>
                    <SelectItem value="yaml">YAML</SelectItem>
                    <SelectItem value="json">JSON</SelectItem>
                    <SelectItem value="ini">INI</SelectItem>
                  </SelectPopup>
                </Select>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleValidate()}
                >
                  <ShieldCheck className="size-3.5" />
                  {t('editor.actions.verify')}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void markLastKnownGood(profile.id)}
                >
                  <BookmarkCheck className="size-3.5" />
                  {t('editor.actions.markLkg')}
                </Button>
                <Button size="xs" disabled={busy} onClick={() => void handleSaveAndSync()}>
                  <Save className="size-3.5" />
                  {t('workspace.saveAndSync')}
                </Button>
              </div>
            }
            footer={
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--dt-text-muted)]">
                <span>{t('workspace.bidirectionalSyncNote')}</span>
                <span>{t('editor.secretRedactedPreviewNote')}</span>
              </div>
            }
          />
          <ConfigValidationPanel report={validation} />
        </>
      ) : null}

      {subMode === 'diff' ? (
        <Panel title={t('editor.diffTitle')}>
          <Suspense fallback={<LoadingState />}>
            <LazyDiffViewer
              original={compareTarget}
              modified={source}
              language={format}
              height={400}
            />
          </Suspense>
        </Panel>
      ) : null}

      {subMode === 'history' ? (
        <Panel title={t('editor.historyTitle')} flush>
          <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
            {profileHistory.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
                {t('editor.noHistory')}
              </div>
            ) : (
              profileHistory.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold">{row.summary}</span>
                      <Badge variant="outline" className="text-[10px] uppercase">
                        {row.format}
                      </Badge>
                      {row.isLastKnownGood ? (
                        <Badge variant="success" className="gap-1 text-[10px]">
                          <CheckCircle2 className="size-3" />
                          {t('editor.lastKnownGood')}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-[var(--dt-text-muted)]">
                      {formatFrpDateTime(row.createdAtMs)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        setCompareTarget(row.sourceRedacted);
                        setSubMode('diff');
                      }}
                    >
                      {t('editor.actions.compareDiff')}
                    </Button>
                    <Button
                      size="xs"
                      onClick={async () => {
                        await restoreConfigHistory(row.id);
                        toastManager.add({ title: t('editor.restoredToast'), type: 'success' });
                        setSubMode('editor');
                      }}
                    >
                      {t('editor.actions.restore')}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}

/* ==================== Sub-panel 3: 实例设置 (含完整内联服务端与 SCM) ==================== */

function InstanceSettingsPanel({
  profile,
  servers,
  versions,
  credentials,
  serviceStatus,
  onSaveProfile,
  onSaveServer,
  onSaveCredential,
  onServiceAction,
  onRefreshServiceStatus,
  onOpenServer,
}: {
  readonly profile: FrpcProfileDto;
  readonly servers: ReturnType<typeof useFrpStore.getState>['servers'];
  readonly versions: ReturnType<typeof useFrpStore.getState>['versions'];
  readonly credentials: ReturnType<typeof useFrpStore.getState>['credentials'];
  readonly serviceStatus:
    ReturnType<typeof useFrpStore.getState>['serviceStatuses'][number] | undefined;
  readonly onSaveProfile: ReturnType<typeof useFrpStore.getState>['saveProfile'];
  readonly onSaveServer: ReturnType<typeof useFrpStore.getState>['saveServer'];
  readonly onSaveCredential: ReturnType<typeof useFrpStore.getState>['saveCredential'];
  readonly onServiceAction: ReturnType<typeof useFrpStore.getState>['serviceAction'];
  readonly onRefreshServiceStatus: ReturnType<typeof useFrpStore.getState>['refreshServiceStatus'];
  readonly onOpenServer: (serverId: string) => void;
}): ReactElement {
  const { t } = useTranslation('frp');
  const [serviceBusy, setServiceBusy] = useState(false);
  const [standalonePortDraft, setStandalonePortDraft] = useState<string | null>(null);

  const standalonePortInput = standalonePortDraft ?? String(profile.standaloneServerPort ?? 7000);
  const linkedServer = profile.serverId
    ? (servers.find((s) => s.id === profile.serverId) ?? null)
    : null;
  const parsedStandalonePort = parseFrpPort(standalonePortInput);
  const standaloneTransport = profile.standaloneTransport ?? {
    protocol: 'tcp' as const,
    tcpMux: true,
    heartbeatInterval: 30,
    heartbeatTimeout: 90,
    dialServerTimeout: 10,
    tls: { enable: true },
  };

  const handlePromoteToSharedServer = async () => {
    const addr = profile.standaloneServerAddr?.trim();
    if (!addr) {
      toastManager.add({ title: t('workspace.standaloneAddrRequired'), type: 'warning' });
      return;
    }
    const now = Date.now();
    const newServer = await onSaveServer({
      id: `srv_${now.toString(36)}`,
      name: `${profile.name} Server`,
      description: '',
      serverAddr: addr,
      serverPort: profile.standaloneServerPort ?? 7000,
      user: null,
      tags: [],
      authMethod:
        profile.standaloneAuthMethod ?? (profile.standaloneTokenCredId ? 'token' : 'none'),
      tokenCredId: profile.standaloneTokenCredId ?? null,
      oidc: null,
      dnsServer: null,
      natHoleStunServer: null,
      transport: standaloneTransport,
      dashboard: null,
      createdAtMs: now,
      updatedAtMs: now,
    });
    await onSaveProfile({ ...profile, serverId: newServer.id }, 'Promoted standalone server');
    toastManager.add({ title: t('workspace.promotedServerToast'), type: 'success' });
  };

  return (
    <div className="space-y-4">
      <Panel title={t('workspace.settings.basicTitle')}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label className="text-xs">{t('profiles.fields.name')}</Label>
            <CommittedInput
              entityKey={profile.id}
              value={profile.name}
              allowEmpty={false}
              onCommit={(name) => onSaveProfile({ ...profile, name }, 'Rename profile')}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{t('profiles.fields.environment')}</Label>
            <Select
              value={profile.environment}
              onValueChange={(v) =>
                void onSaveProfile({ ...profile, environment: v ?? 'dev' }, 'Update environment')
              }
            >
              <SelectTrigger>
                <SelectValue>{profile.environment}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="dev">dev</SelectItem>
                <SelectItem value="test">test</SelectItem>
                <SelectItem value="prod">prod</SelectItem>
                <SelectItem value="home">home</SelectItem>
                <SelectItem value="nas">nas</SelectItem>
              </SelectPopup>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{t('workspace.settings.groupLabel')}</Label>
            <CommittedInput
              entityKey={`${profile.id}:group`}
              value={profile.groupName}
              allowEmpty={false}
              onCommit={(groupName) => onSaveProfile({ ...profile, groupName }, 'Update group')}
            />
          </div>
        </div>
      </Panel>

      <Panel
        title={t('profiles.fields.server')}
        actions={
          linkedServer ? (
            <Button size="xs" variant="outline" onClick={() => onOpenServer(linkedServer.id)}>
              <Server className="size-3" />
              {t('workspace.settings.manageLinkedServer')}
            </Button>
          ) : (
            <Button size="xs" variant="outline" onClick={() => void handlePromoteToSharedServer()}>
              {t('workspace.settings.promoteToShared')}
            </Button>
          )
        }
      >
        <div className="space-y-3">
          <Select
            value={profile.serverId ?? '__standalone__'}
            onValueChange={(v) =>
              void onSaveProfile(
                { ...profile, serverId: v === '__standalone__' ? null : v },
                'Update linked server',
              )
            }
          >
            <SelectTrigger>
              <SelectValue>
                {linkedServer
                  ? `${linkedServer.name} (${linkedServer.serverAddr}:${linkedServer.serverPort})`
                  : t('profiles.standaloneServer')}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="__standalone__">{t('profiles.standaloneServer')}</SelectItem>
              {servers.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name} ({s.serverAddr}:{s.serverPort})
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>

          {!linkedServer ? (
            <div className="space-y-3 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">{t('servers.fields.addr')}</Label>
                  <CommittedInput
                    entityKey={`${profile.id}:addr`}
                    value={profile.standaloneServerAddr ?? ''}
                    placeholder="frp.example.com"
                    onCommit={(standaloneServerAddr) =>
                      onSaveProfile(
                        { ...profile, standaloneServerAddr },
                        'Update standalone server address',
                      )
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('servers.fields.port')}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={65535}
                    value={standalonePortInput}
                    aria-invalid={parsedStandalonePort === null ? true : undefined}
                    onChange={(e) => setStandalonePortDraft(e.target.value)}
                    onBlur={() => {
                      if (
                        parsedStandalonePort !== null &&
                        parsedStandalonePort !== profile.standaloneServerPort
                      ) {
                        void onSaveProfile(
                          { ...profile, standaloneServerPort: parsedStandalonePort },
                          'Update standalone server port',
                        );
                      }
                      setStandalonePortDraft(null);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('servers.fields.protocol')}</Label>
                  <Select
                    value={standaloneTransport.protocol}
                    onValueChange={(v) =>
                      void onSaveProfile(
                        {
                          ...profile,
                          standaloneTransport: {
                            ...standaloneTransport,
                            protocol: v as FrpTransportProtocol,
                          },
                        },
                        'Update standalone protocol',
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue>{standaloneTransport.protocol.toUpperCase()}</SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="tcp">TCP</SelectItem>
                      <SelectItem value="kcp">KCP</SelectItem>
                      <SelectItem value="quic">QUIC</SelectItem>
                      <SelectItem value="websocket">WebSocket</SelectItem>
                      <SelectItem value="wss">WSS</SelectItem>
                    </SelectPopup>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{t('servers.fields.tokenCred')}</Label>
                <SecretField
                  ariaLabel={t('servers.fields.tokenCred')}
                  value={profile.standaloneTokenCredId}
                  credentials={credentials.filter((c) => c.kind !== 'dashboardPassword')}
                  kind="authToken"
                  defaultLabel={`${profile.name} Token`}
                  onSaveCredential={onSaveCredential}
                  onChange={(credId) =>
                    void onSaveProfile(
                      {
                        ...profile,
                        standaloneAuthMethod: credId ? 'token' : 'none',
                        standaloneTokenCredId: credId,
                      },
                      'Update standalone token',
                    )
                  }
                />
              </div>

              <label className="flex items-center justify-between text-xs">
                <span>{t('servers.tls.title')}</span>
                <Switch
                  checked={standaloneTransport.tls.enable}
                  onCheckedChange={(enable) =>
                    void onSaveProfile(
                      {
                        ...profile,
                        standaloneTransport: {
                          ...standaloneTransport,
                          tls: { ...standaloneTransport.tls, enable },
                        },
                      },
                      'Toggle standalone TLS',
                    )
                  }
                />
              </label>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--dt-text-muted)]">
              <span className="font-mono">
                {linkedServer.serverAddr}:{linkedServer.serverPort}
              </span>
              <Badge variant="secondary" className="text-[10px] uppercase">
                {linkedServer.transport.protocol}
              </Badge>
              {linkedServer.transport.tls.enable ? (
                <Badge
                  variant={linkedServer.transport.tls.trustedCaFile ? 'success' : 'warning'}
                  className="text-[10px]"
                >
                  {linkedServer.transport.tls.trustedCaFile
                    ? t('servers.tls.verifiedCa')
                    : t('servers.tls.unverifiedTls')}
                </Badge>
              ) : null}
            </div>
          )}
        </div>
      </Panel>

      <Panel title={t('workspace.settings.runtimeTitle')}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-xs">{t('profiles.fields.version')}</Label>
              <Select
                value={profile.versionId ?? '__default__'}
                onValueChange={(v) =>
                  void onSaveProfile(
                    { ...profile, versionId: v === '__default__' ? null : v },
                    'Change pinned FRPC version',
                  )
                }
              >
                <SelectTrigger>
                  <SelectValue>
                    {versions.find((v) => v.id === profile.versionId)?.version ??
                      t('profiles.useGlobalDefaultVersion')}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="__default__">
                    {t('profiles.useGlobalDefaultVersion')}
                  </SelectItem>
                  {versions.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      v{v.version} ({v.arch})
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">{t('profiles.fields.runMode')}</Label>
              <Select
                value={profile.runMode}
                onValueChange={(v) =>
                  void onSaveProfile(
                    { ...profile, runMode: v as ProfileRunMode },
                    'Update run mode',
                  )
                }
              >
                <SelectTrigger>
                  <SelectValue>{t(`profiles.runModes.${profile.runMode}`)}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="managedProcess">
                    {t('profiles.runModes.managedProcess')}
                  </SelectItem>
                  <SelectItem value="background">{t('profiles.runModes.background')}</SelectItem>
                  <SelectItem value="windowsService">
                    {t('profiles.runModes.windowsService')}
                  </SelectItem>
                </SelectPopup>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">{t('profiles.fields.startupPolicy')}</Label>
              <Select
                value={profile.startupPolicy}
                onValueChange={(v) =>
                  void onSaveProfile(
                    { ...profile, startupPolicy: v as ProfileStartupPolicy },
                    'Update startup policy',
                  )
                }
              >
                <SelectTrigger>
                  <SelectValue>
                    {t(`profiles.startupPolicies.${profile.startupPolicy}`)}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="manual">{t('profiles.startupPolicies.manual')}</SelectItem>
                  <SelectItem value="onAppStart">
                    {t('profiles.startupPolicies.onAppStart')}
                  </SelectItem>
                  <SelectItem value="onWindowsLogin">
                    {t('profiles.startupPolicies.onWindowsLogin')}
                  </SelectItem>
                  <SelectItem value="windowsServiceAuto">
                    {t('profiles.startupPolicies.windowsServiceAuto')}
                  </SelectItem>
                </SelectPopup>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">{t('workspace.settings.logLevel')}</Label>
              <Select
                value={profile.logPolicy.level}
                onValueChange={(v) =>
                  void onSaveProfile(
                    { ...profile, logPolicy: { ...profile.logPolicy, level: v ?? 'info' } },
                    'Update log level',
                  )
                }
              >
                <SelectTrigger>
                  <SelectValue>{profile.logPolicy.level.toUpperCase()}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="trace">TRACE</SelectItem>
                  <SelectItem value="debug">DEBUG</SelectItem>
                  <SelectItem value="info">INFO</SelectItem>
                  <SelectItem value="warn">WARN</SelectItem>
                  <SelectItem value="error">ERROR</SelectItem>
                </SelectPopup>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex items-center justify-between rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] px-3 py-2 text-xs">
              <span>{t('profiles.fields.enableAdminApi')}</span>
              <Switch
                checked={profile.enableAdminApi}
                onCheckedChange={(enableAdminApi) =>
                  void onSaveProfile({ ...profile, enableAdminApi }, 'Toggle Admin API')
                }
              />
            </label>
            <label className="flex items-center justify-between rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] px-3 py-2 text-xs">
              <span>{t('profiles.fields.autoRestartOnCrash')}</span>
              <Switch
                checked={profile.reconnectPolicy.autoRestartOnCrash}
                onCheckedChange={(autoRestartOnCrash) =>
                  void onSaveProfile(
                    {
                      ...profile,
                      reconnectPolicy: { ...profile.reconnectPolicy, autoRestartOnCrash },
                    },
                    'Toggle crash auto-restart',
                  )
                }
              />
            </label>
          </div>
        </div>
      </Panel>

      {profile.runMode === 'windowsService' ? (
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Shield className="size-4 text-[var(--dt-brand-primary)]" />
              {t('services.title')}
            </span>
          }
          actions={
            <Button
              size="xs"
              variant="ghost"
              onClick={() => void onRefreshServiceStatus(profile.id)}
            >
              <RefreshCw className="size-3" />
              {translateDynamicKey('common:actions.refresh')}
            </Button>
          }
        >
          <div className="space-y-3">
            <p className="text-[11px] text-[var(--dt-text-muted)]">
              {t('services.securityBoundaryNote')}
            </p>

            {serviceStatus ? (
              <PropertyGrid
                rows={[
                  {
                    id: 'svcName',
                    label: t('services.serviceName'),
                    value: serviceStatus.serviceName,
                    copyValue: serviceStatus.serviceName,
                    mono: true,
                  },
                  {
                    id: 'svcState',
                    label: t('services.state'),
                    value: serviceStatus.installed
                      ? `${serviceStatus.state} (${serviceStatus.startType})`
                      : t('services.notInstalled'),
                  },
                  {
                    id: 'svcAccount',
                    label: t('services.account'),
                    value: serviceStatus.accountName ?? 'NT AUTHORITY\\LocalService',
                  },
                  {
                    id: 'svcDir',
                    label: t('services.protectedDir'),
                    value: serviceStatus.serviceDir,
                    copyValue: serviceStatus.serviceDir,
                    mono: true,
                  },
                ]}
              />
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                size="xs"
                disabled={serviceBusy}
                onClick={async () => {
                  setServiceBusy(true);
                  try {
                    await onServiceAction(profile.id, 'install', 'auto');
                    toastManager.add({ title: t('services.installedToast'), type: 'success' });
                  } catch (err) {
                    toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
                  } finally {
                    setServiceBusy(false);
                  }
                }}
              >
                {t('services.actions.install')}
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={serviceBusy || !serviceStatus?.installed}
                onClick={() => void onServiceAction(profile.id, 'start')}
              >
                {t('services.actions.start')}
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={serviceBusy || !serviceStatus?.installed}
                onClick={() => void onServiceAction(profile.id, 'stop')}
              >
                {t('services.actions.stop')}
              </Button>
              <Button
                size="xs"
                variant="destructive-outline"
                disabled={serviceBusy || !serviceStatus?.installed}
                onClick={() => void onServiceAction(profile.id, 'uninstall')}
              >
                {t('services.actions.uninstall')}
              </Button>
            </div>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
