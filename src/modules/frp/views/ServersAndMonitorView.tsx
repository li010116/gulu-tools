import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChartNoAxesCombined,
  Edit2,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Route,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { PropertyGrid } from '@/components/data-display';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Panel } from '@/components/ui/panel';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import type { CredentialMetadataDto, ServerProfileDto } from '@/shared/ipc';
import { cn } from '@/shared/utils/cn';
import { ServerEditorDialog } from '../components/ServerEditorDialog';
import { useFrpStore } from '../stores/useFrpStore';
import type { FrpServerSubTab } from '../types/frpTypes';
import { formatFrpDateTime, formatFrpErrorMessage } from '../utils/frpFormatters';
import { ServerMonitor } from './DashboardView';

export function ServersAndMonitorView(): ReactElement {
  const { t } = useTranslation('frp');

  const servers = useFrpStore((s) => s.servers);
  const profiles = useFrpStore((s) => s.profiles);
  const runtimes = useFrpStore((s) => s.runtimes);
  const credentials = useFrpStore((s) => s.credentials);
  const selectedServerId = useFrpStore((s) => s.selectedServerId);
  const serverSubTab = useFrpStore((s) => s.serverSubTab);

  const setSelectedServerId = useFrpStore((s) => s.setSelectedServerId);
  const setServerSubTab = useFrpStore((s) => s.setServerSubTab);
  const selectInstance = useFrpStore((s) => s.selectInstance);
  const saveServer = useFrpStore((s) => s.saveServer);
  const deleteServer = useFrpStore((s) => s.deleteServer);
  const saveCredential = useFrpStore((s) => s.saveCredential);
  const revealCredential = useFrpStore((s) => s.revealCredential);
  const deleteCredential = useFrpStore((s) => s.deleteCredential);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<ServerProfileDto | null>(null);
  const [deleteServerTarget, setDeleteServerTarget] = useState<ServerProfileDto | null>(null);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [revealedSecrets, setRevealedSecrets] = useState<Readonly<Record<string, string>>>({});
  const [deleteCredTarget, setDeleteCredTarget] = useState<CredentialMetadataDto | null>(null);

  const selectedServer = servers.find((s) => s.id === selectedServerId) ?? servers[0] ?? null;

  const countAffectedRunning = (serverId: string | undefined): number => {
    if (!serverId) return 0;
    return profiles.filter(
      (p) =>
        p.serverId === serverId &&
        runtimes.some(
          (r) =>
            r.profileId === p.id && (r.processState === 'running' || r.processState === 'starting'),
        ),
    ).length;
  };

  const linkedProfiles = selectedServer
    ? profiles.filter((p) => p.serverId === selectedServer.id)
    : [];

  return (
    <div className="h-full overflow-auto p-(--dt-space-page) space-y-(--dt-space-section)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold text-[var(--dt-text-primary)]">
            {t('sidebar.serversAndMonitor')}
          </h1>
          <p className="text-xs text-[var(--dt-text-muted)]">{t('servers.unifiedDesc')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" onClick={() => setVaultOpen(true)}>
            <KeyRound className="size-3.5" />
            {t('credentials.vaultTitle')} ({credentials.length})
          </Button>
          <Button
            size="xs"
            onClick={() => {
              setEditingServer(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            {t('servers.actions.create')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-12">
        {/* 左侧：服务端列表 */}
        <div className="lg:col-span-4">
          <Panel title={`${t('servers.listTitle')} (${servers.length})`} flush>
            <div className="divide-y divide-[var(--dt-border-subtle)] p-2">
              {servers.length === 0 ? (
                <div className="space-y-2 py-8 text-center text-xs text-[var(--dt-text-muted)]">
                  <p>{t('servers.empty')}</p>
                  <Button
                    size="xs"
                    onClick={() => {
                      setEditingServer(null);
                      setEditorOpen(true);
                    }}
                  >
                    <Plus className="size-3.5" />
                    {t('servers.actions.create')}
                  </Button>
                </div>
              ) : (
                servers.map((srv) => {
                  const refCount = profiles.filter((p) => p.serverId === srv.id).length;
                  const isSel = selectedServer?.id === srv.id;
                  return (
                    <div
                      key={srv.id}
                      className={cn(
                        'flex items-start justify-between gap-2 rounded-[var(--dt-radius-md)] px-2.5 py-2.5 transition-colors',
                        isSel
                          ? 'bg-[var(--dt-brand-primary-soft)]'
                          : 'hover:bg-[var(--dt-bg-subtle)]',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedServerId(srv.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className={cn(
                              'size-2 shrink-0 rounded-full',
                              srv.dashboard?.enabled
                                ? 'bg-[var(--dt-status-success-fg)]'
                                : 'bg-[var(--dt-text-muted)]/40',
                            )}
                          />
                          <span className="truncate text-xs font-semibold text-[var(--dt-text-primary)]">
                            {srv.name}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--dt-text-muted)]">
                          {srv.serverAddr}:{srv.serverPort} · {srv.transport.protocol.toUpperCase()}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--dt-text-muted)]">
                          <span>{t('servers.referencedBy', { count: refCount })}</span>
                          {srv.dashboard?.enabled ? (
                            <Badge variant="success" className="px-1.5 py-0 text-[10px]">
                              Dashboard
                            </Badge>
                          ) : null}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={t('actions.edit')}
                          onClick={() => {
                            setEditingServer(srv);
                            setEditorOpen(true);
                          }}
                        >
                          <Edit2 className="size-3" />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={t('actions.delete')}
                          onClick={() => setDeleteServerTarget(srv)}
                        >
                          <Trash2 className="size-3 text-[var(--dt-status-error-fg)]" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Panel>
        </div>

        {/* 右侧：选中服务端的实时监控 & 连接配置 */}
        <div className="space-y-4 lg:col-span-8">
          {selectedServer ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dt-border-subtle)] pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Server className="size-4 text-[var(--dt-brand-primary)]" />
                  <h2 className="text-sm font-semibold">{selectedServer.name}</h2>
                  <span className="font-mono text-xs text-[var(--dt-text-muted)]">
                    {selectedServer.serverAddr}:{selectedServer.serverPort}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Tabs
                    value={serverSubTab}
                    onValueChange={(next) => setServerSubTab(next as FrpServerSubTab)}
                  >
                    <TabsList size="sm">
                      <TabsTab value="monitor">
                        <ChartNoAxesCombined className="size-3.5" />
                        {t('tabs.dashboard')}
                      </TabsTab>
                      <TabsTab value="config">
                        <ShieldCheck className="size-3.5" />
                        {t('servers.connectionDetailsTab')}
                      </TabsTab>
                    </TabsList>
                  </Tabs>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setEditingServer(selectedServer);
                      setEditorOpen(true);
                    }}
                  >
                    <Edit2 className="size-3" />
                    {t('actions.edit')}
                  </Button>
                </div>
              </div>

              {serverSubTab === 'monitor' ? (
                selectedServer.dashboard?.enabled ? (
                  <ServerMonitor
                    key={`${selectedServer.id}:${selectedServer.updatedAtMs}`}
                    serverId={selectedServer.id}
                  />
                ) : (
                  <Panel title={t('monitoring.frpsDashboardTitle')}>
                    <div className="space-y-3 py-4 text-center">
                      <p className="text-xs text-[var(--dt-text-muted)]">
                        {t('dashboard.configure')}
                      </p>
                      <Button
                        size="sm"
                        onClick={() => {
                          setEditingServer(selectedServer);
                          setEditorOpen(true);
                        }}
                      >
                        <ChartNoAxesCombined className="size-3.5" />
                        {t('servers.enableDashboardCta')}
                      </Button>
                    </div>
                  </Panel>
                )
              ) : (
                <div className="space-y-4">
                  <Panel title={t('servers.connectionDetailsTab')}>
                    <PropertyGrid
                      rows={[
                        {
                          id: 'endpoint',
                          label: t('servers.fields.addr'),
                          value: `${selectedServer.serverAddr}:${selectedServer.serverPort}`,
                          copyValue: `${selectedServer.serverAddr}:${selectedServer.serverPort}`,
                          mono: true,
                        },
                        {
                          id: 'protocol',
                          label: t('servers.fields.protocol'),
                          value: selectedServer.transport.protocol.toUpperCase(),
                        },
                        {
                          id: 'auth',
                          label: t('servers.fields.authMethod'),
                          value: t(`servers.auth.${selectedServer.authMethod}`),
                        },
                        {
                          id: 'tls',
                          label: t('servers.tls.title'),
                          value: selectedServer.transport.tls.enable
                            ? selectedServer.transport.tls.trustedCaFile
                              ? t('servers.tls.verifiedCa')
                              : t('servers.tls.unverifiedTls')
                            : 'OFF',
                        },
                        {
                          id: 'dashboard',
                          label: t('servers.dashboard.title'),
                          value: selectedServer.dashboard?.enabled
                            ? `${selectedServer.dashboard.useTls ? 'https' : 'http'}://${selectedServer.dashboard.addr}:${selectedServer.dashboard.port}`
                            : t('overview.proxyDisabled'),
                          mono: Boolean(selectedServer.dashboard?.enabled),
                        },
                      ]}
                    />
                  </Panel>

                  <Panel
                    title={`${t('servers.linkedInstancesTitle')} (${linkedProfiles.length})`}
                    flush
                  >
                    <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
                      {linkedProfiles.length === 0 ? (
                        <div className="py-5 text-center text-xs text-[var(--dt-text-muted)]">
                          {t('servers.noLinkedInstances')}
                        </div>
                      ) : (
                        linkedProfiles.map((prof) => (
                          <div
                            key={prof.id}
                            className="flex items-center justify-between gap-2 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <Route className="size-3.5 text-[var(--dt-text-muted)]" />
                              <span className="font-medium">{prof.name}</span>
                              <span className="font-mono text-[11px] text-[var(--dt-text-muted)]">
                                {prof.proxies.length} {t('proxies.sectionTitle')}
                              </span>
                            </div>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => selectInstance(prof.id, 'tunnels')}
                            >
                              {t('workspace.openInstance')}
                            </Button>
                          </div>
                        ))
                      )}
                    </div>
                  </Panel>
                </div>
              )}
            </>
          ) : (
            <Panel title={t('servers.listTitle')}>
              <div className="py-10 text-center text-xs text-[var(--dt-text-muted)]">
                {t('servers.empty')}
              </div>
            </Panel>
          )}
        </div>
      </div>

      {/* 凭据保险箱弹窗（低频管理） */}
      <Dialog open={vaultOpen} onOpenChange={setVaultOpen}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-[var(--dt-brand-primary)]" />
              {t('credentials.vaultTitle')} ({credentials.length})
            </DialogTitle>
            <DialogDescription>{t('credentials.securityBoundaryNote')}</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-2 overflow-y-auto px-6 py-4">
            {credentials.length === 0 ? (
              <Alert variant="info">
                <AlertDescription className="text-xs">{t('credentials.empty')}</AlertDescription>
              </Alert>
            ) : (
              <div className="divide-y divide-[var(--dt-border-subtle)] rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)]">
                {credentials.map((cred) => {
                  const revealed = revealedSecrets[cred.id];
                  return (
                    <div
                      key={cred.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold">{cred.label}</span>
                          <Badge variant="secondary" className="text-[10px]">
                            {cred.kind}
                          </Badge>
                        </div>
                        <div className="font-mono text-[11px] text-[var(--dt-text-muted)]">
                          {revealed !== undefined ? revealed : '••••••••••••••••'} ·{' '}
                          {formatFrpDateTime(cred.updatedAtMs)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={async () => {
                            if (revealed !== undefined) {
                              setRevealedSecrets((prev) => {
                                const copy = { ...prev };
                                delete copy[cred.id];
                                return copy;
                              });
                              return;
                            }
                            try {
                              const val = await revealCredential(cred.id);
                              setRevealedSecrets((prev) => ({
                                ...prev,
                                [cred.id]: val ?? '',
                              }));
                            } catch (err) {
                              toastManager.add({
                                title: formatFrpErrorMessage(err),
                                type: 'error',
                              });
                            }
                          }}
                        >
                          {revealed !== undefined ? (
                            <EyeOff className="size-3.5" />
                          ) : (
                            <Eye className="size-3.5" />
                          )}
                          {revealed !== undefined ? t('credentials.hide') : t('credentials.reveal')}
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={t('actions.delete')}
                          onClick={() => setDeleteCredTarget(cred)}
                        >
                          <Trash2 className="size-3.5 text-[var(--dt-status-error-fg)]" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVaultOpen(false)}>
              {translateDynamicKey('common:actions.close')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <ServerEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        initial={editingServer}
        affectedRunningCount={countAffectedRunning(editingServer?.id)}
        credentials={credentials}
        onSaveCredential={saveCredential}
        onSave={async (srv, openMonitor) => {
          await saveServer(srv);
          if (openMonitor) setServerSubTab('monitor');
        }}
      />

      <DangerDialog
        open={deleteServerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteServerTarget(null);
        }}
        title={t('servers.deleteConfirmTitle')}
        description={t('servers.deleteConfirmDesc', { name: deleteServerTarget?.name ?? '' })}
        confirmLabel={t('actions.delete')}
        onConfirm={async () => {
          if (!deleteServerTarget) return;
          try {
            await deleteServer(deleteServerTarget.id);
            setDeleteServerTarget(null);
          } catch (err) {
            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
          }
        }}
      />

      <DangerDialog
        open={deleteCredTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteCredTarget(null);
        }}
        title={t('credentials.deleteConfirmTitle')}
        description={t('credentials.deleteConfirmDesc', { label: deleteCredTarget?.label ?? '' })}
        confirmLabel={t('actions.delete')}
        onConfirm={async () => {
          if (!deleteCredTarget) return;
          try {
            await deleteCredential(deleteCredTarget.id);
            setDeleteCredTarget(null);
          } catch (err) {
            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
          }
        }}
      />
    </div>
  );
}
