import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Edit2, Eye, EyeOff, KeyRound, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { Panel } from '@/components/ui/panel';
import { toastManager } from '@/components/ui/toast';
import type { CredentialMetadataDto, ServerProfileDto } from '@/shared/ipc';
import { ServerEditorDialog } from '../components/ServerEditorDialog';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpDateTime, formatFrpErrorMessage } from '../utils/frpFormatters';

export function ServersCredentialsView(): ReactElement {
  const { t } = useTranslation('frp');
  const servers = useFrpStore((s) => s.servers);
  const profiles = useFrpStore((s) => s.profiles);
  const runtimes = useFrpStore((s) => s.runtimes);
  const credentials = useFrpStore((s) => s.credentials);

  const setTab = useFrpStore((s) => s.setActiveTab);
  const selectServer = useFrpStore((s) => s.setSelectedServerId);
  const saveServer = useFrpStore((s) => s.saveServer);
  const deleteServer = useFrpStore((s) => s.deleteServer);
  const saveCredential = useFrpStore((s) => s.saveCredential);
  const revealCredential = useFrpStore((s) => s.revealCredential);
  const deleteCredential = useFrpStore((s) => s.deleteCredential);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<ServerProfileDto | null>(null);
  const [deleteServerTarget, setDeleteServerTarget] = useState<ServerProfileDto | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<Readonly<Record<string, string>>>({});
  const [deleteCredTarget, setDeleteCredTarget] = useState<CredentialMetadataDto | null>(null);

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

  return (
    <div className="space-y-4">
      <Panel
        title={`${t('servers.listTitle')} (${servers.length})`}
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditingServer(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            {t('servers.actions.create')}
          </Button>
        }
        flush
      >
        <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
          {servers.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
              {t('servers.empty')}
            </div>
          ) : (
            servers.map((srv) => {
              const refCount = profiles.filter((p) => p.serverId === srv.id).length;
              return (
                <div
                  key={srv.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold">{srv.name}</span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {srv.serverAddr}:{srv.serverPort}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px] uppercase">
                        {srv.transport.protocol}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {t('servers.referencedBy', { count: refCount })}
                      </Badge>
                      {srv.transport.tls.enable ? (
                        <Badge
                          variant={srv.transport.tls.trustedCaFile ? 'success' : 'warning'}
                          className="gap-1 text-[10px]"
                        >
                          <ShieldCheck className="size-3" />
                          {srv.transport.tls.trustedCaFile
                            ? t('servers.tls.verifiedCa')
                            : t('servers.tls.unverifiedTls')}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {srv.dashboard?.enabled ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          selectServer(srv.id);
                          setTab('dashboard');
                        }}
                      >
                        {t('dashboard.open')}
                      </Button>
                    ) : null}
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        setEditingServer(srv);
                        setEditorOpen(true);
                      }}
                    >
                      <Edit2 className="size-3" />
                      {t('actions.edit')}
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setDeleteServerTarget(srv)}>
                      <Trash2 className="size-3.5 text-[var(--dt-status-error-fg)]" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Panel>

      <Panel title={`${t('credentials.vaultTitle')} (${credentials.length})`}>
        <div className="space-y-3">
          <Alert variant="info">
            <KeyRound className="size-4" />
            <AlertDescription className="text-xs">
              {t('credentials.securityBoundaryNote')}
            </AlertDescription>
          </Alert>

          <div className="divide-y divide-[var(--dt-border-subtle)] rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)]">
            {credentials.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
                {t('credentials.empty')}
              </div>
            ) : (
              credentials.map((cred) => {
                const revealed = revealedSecrets[cred.id];
                return (
                  <div
                    key={cred.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold">{cred.label}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {cred.id}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {cred.backend}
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
                            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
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
                      <Button size="xs" variant="ghost" onClick={() => setDeleteCredTarget(cred)}>
                        <Trash2 className="size-3.5 text-[var(--dt-status-error-fg)]" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Panel>

      <ServerEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        initial={editingServer}
        affectedRunningCount={countAffectedRunning(editingServer?.id)}
        credentials={credentials}
        onSaveCredential={saveCredential}
        onSave={async (srv, openMonitor) => {
          await saveServer(srv);
          if (openMonitor) setTab('dashboard');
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
