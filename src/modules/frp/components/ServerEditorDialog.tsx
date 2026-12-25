import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { translateDynamicKey } from '@/i18n';
import type {
  AuthMethod,
  CredentialKind,
  CredentialMetadataDto,
  FrpTransportProtocol,
  ServerProfileDto,
} from '@/shared/ipc';
import { invokeFrpTestServerDashboard, type DashboardConnectionConfigDto } from '@/shared/ipc';
import { formatFrpErrorMessage, parseFrpPort } from '../utils/frpFormatters';
import { SecretField } from './SecretField';

export interface ServerEditorDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly initial: ServerProfileDto | null;
  readonly affectedRunningCount: number;
  readonly credentials: readonly CredentialMetadataDto[];
  readonly onSaveCredential: (args: {
    id: string;
    label: string;
    kind: CredentialKind;
    secretValue: string;
  }) => Promise<CredentialMetadataDto>;
  readonly onSave: (server: ServerProfileDto, openMonitor: boolean) => Promise<void>;
}

function makeDefaultServer(): ServerProfileDto {
  const now = Date.now();
  return {
    id: `srv_${now.toString(36)}`,
    name: '',
    description: '',
    serverAddr: '',
    serverPort: 7000,
    user: '',
    tags: [],
    authMethod: 'token',
    tokenCredId: null,
    oidc: null,
    dnsServer: '',
    natHoleStunServer: '',
    transport: {
      protocol: 'tcp',
      tcpMux: true,
      heartbeatInterval: 30,
      heartbeatTimeout: 90,
      dialServerTimeout: 10,
      tls: {
        enable: true,
        trustedCaFile: '',
        certFile: '',
        keyFile: '',
        serverName: '',
      },
    },
    dashboard: {
      enabled: false,
      addr: '',
      port: 7500,
      username: '',
      passwordCredId: null,
      useTls: false,
      caCertFile: '',
      timeoutMs: 4000,
    },
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function ServerEditorDialog({
  open,
  onOpenChange,
  ...rest
}: ServerEditorDialogProps): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <ServerEditorDialogContent
          key={`${String(open)}-${rest.initial?.id ?? 'new'}`}
          onOpenChange={onOpenChange}
          {...rest}
        />
      </DialogPopup>
    </Dialog>
  );
}

function ServerEditorDialogContent({
  onOpenChange,
  initial,
  affectedRunningCount,
  credentials,
  onSaveCredential,
  onSave,
}: Omit<ServerEditorDialogProps, 'open'>): ReactElement {
  const { t } = useTranslation('frp');
  const [draft, setDraft] = useState<ServerProfileDto>(() => initial ?? makeDefaultServer());
  const [serverPortInput, setServerPortInput] = useState(() => String(initial?.serverPort ?? 7000));
  const [pendingTokenSecret, setPendingTokenSecret] = useState('');
  const [pendingDashboardPassword, setPendingDashboardPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const [saveError, setSaveError] = useState<string | null>(null);
  const parsedServerPort = parseFrpPort(serverPortInput);
  const dashboard = draft.dashboard;
  const passwords = credentials.filter((c) => c.kind === 'dashboardPassword');
  const hasDashboardSecretInput = Boolean(pendingDashboardPassword.trim());
  const invalidCredential =
    dashboard?.enabled &&
    (Boolean(dashboard.passwordCredId) || hasDashboardSecretInput) &&
    (!dashboard.username.trim() ||
      (!hasDashboardSecretInput &&
        !passwords.some((c) => c.id === dashboard.passwordCredId && c.hasSecret)));
  const invalidDashboard =
    dashboard?.enabled &&
    (!dashboard.addr.trim() ||
      !Number.isInteger(dashboard.port) ||
      dashboard.port < 1 ||
      dashboard.port > 65535 ||
      invalidCredential);
  const canSave =
    !saving &&
    !!draft.name.trim() &&
    !!draft.serverAddr.trim() &&
    parsedServerPort !== null &&
    !invalidDashboard;

  const ensureDashboardCredential = async (): Promise<DashboardConnectionConfigDto | null> => {
    if (!dashboard) return null;
    if (!pendingDashboardPassword.trim()) return dashboard;
    const saved = await onSaveCredential({
      id:
        dashboard.passwordCredId ||
        `cred_dash_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label: t('dashboard.passwordLabel', { name: draft.name || 'FRPS' }),
      kind: 'dashboardPassword',
      secretValue: pendingDashboardPassword.trim(),
    });
    const nextDash = { ...dashboard, passwordCredId: saved.id };
    setDraft((prev) => ({ ...prev, dashboard: nextDash }));
    setPendingDashboardPassword('');
    return nextDash;
  };

  const handleSave = async (openMonitor = false) => {
    if (!canSave || parsedServerPort === null) return;
    setSaving(true);
    try {
      let nextTokenCredId = draft.tokenCredId;
      if (draft.authMethod === 'token' && pendingTokenSecret.trim()) {
        const saved = await onSaveCredential({
          id:
            nextTokenCredId ||
            `cred_tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          label: `${draft.name.trim() || 'Server'} Token`,
          kind: 'authToken',
          secretValue: pendingTokenSecret.trim(),
        });
        nextTokenCredId = saved.id;
      }
      const nextDashboard = dashboard?.enabled
        ? await ensureDashboardCredential()
        : draft.dashboard;
      await onSave(
        {
          ...draft,
          serverPort: parsedServerPort,
          tokenCredId: nextTokenCredId,
          dashboard: nextDashboard,
        },
        openMonitor,
      );
      onOpenChange(false);
    } catch (err) {
      setSaveError(formatFrpErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{initial ? t('servers.editTitle') : t('servers.createTitle')}</DialogTitle>
        <DialogDescription>{t('servers.editorDesc')}</DialogDescription>
      </DialogHeader>

      <div className="max-h-[65vh] space-y-4 overflow-y-auto px-6 py-4">
        {affectedRunningCount > 0 ? (
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertDescription>
              {t('servers.sharedImpactWarning', { count: affectedRunningCount })}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t('servers.fields.name')}</Label>
            <Input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Production FRPS"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('servers.fields.user')}</Label>
            <Input
              value={draft.user ?? ''}
              onChange={(e) => setDraft({ ...draft, user: e.target.value || null })}
              placeholder="optional-user-prefix"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('servers.fields.addr')}</Label>
            <Input
              value={draft.serverAddr}
              onChange={(e) => setDraft({ ...draft, serverAddr: e.target.value })}
              placeholder="frp.example.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('servers.fields.port')}</Label>
            <Input
              type="number"
              min={1}
              max={65535}
              value={serverPortInput}
              aria-invalid={parsedServerPort === null ? true : undefined}
              onChange={(e) => setServerPortInput(e.target.value)}
              placeholder="7000"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t('servers.fields.authMethod')}</Label>
            <Select
              value={draft.authMethod}
              onValueChange={(v) => setDraft({ ...draft, authMethod: v as AuthMethod })}
            >
              <SelectTrigger>
                <SelectValue>{t(`servers.auth.${draft.authMethod}`)}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="token">{t('servers.auth.token')}</SelectItem>
                <SelectItem value="oidc">{t('servers.auth.oidc')}</SelectItem>
                <SelectItem value="none">{t('servers.auth.none')}</SelectItem>
              </SelectPopup>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>{t('servers.fields.protocol')}</Label>
            <Select
              value={draft.transport.protocol}
              onValueChange={(v) =>
                setDraft({
                  ...draft,
                  transport: { ...draft.transport, protocol: v as FrpTransportProtocol },
                })
              }
            >
              <SelectTrigger>
                <SelectValue>{draft.transport.protocol.toUpperCase()}</SelectValue>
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

        {draft.authMethod === 'token' ? (
          <div className="space-y-1.5">
            <Label>{t('servers.fields.tokenCred')}</Label>
            <SecretField
              ariaLabel={t('servers.fields.tokenCred')}
              value={draft.tokenCredId}
              onChange={(id) => setDraft({ ...draft, tokenCredId: id })}
              credentials={credentials.filter(
                (credential) => credential.kind !== 'dashboardPassword',
              )}
              kind="authToken"
              defaultLabel={`${draft.name || 'Server'} Token`}
              pendingSecret={pendingTokenSecret}
              onPendingSecretChange={setPendingTokenSecret}
              onSaveCredential={onSaveCredential}
            />
          </div>
        ) : null}

        <div className="space-y-3 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-[var(--dt-brand-primary)]" />
              <span className="text-xs font-semibold">{t('servers.tls.title')}</span>
            </div>
            <Switch
              checked={draft.transport.tls.enable}
              onCheckedChange={(enable) =>
                setDraft({
                  ...draft,
                  transport: {
                    ...draft.transport,
                    tls: { ...draft.transport.tls, enable },
                  },
                })
              }
            />
          </div>
          {draft.transport.tls.enable ? (
            <>
              {!draft.transport.tls.trustedCaFile ? (
                <Alert variant="warning">
                  <AlertTriangle className="size-4" />
                  <AlertDescription className="text-xs">
                    {t('servers.tls.noCaVerifyWarning')}
                  </AlertDescription>
                </Alert>
              ) : null}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">{t('servers.tls.trustedCaFile')}</Label>
                  <Input
                    value={draft.transport.tls.trustedCaFile ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        transport: {
                          ...draft.transport,
                          tls: { ...draft.transport.tls, trustedCaFile: e.target.value || null },
                        },
                      })
                    }
                    placeholder="C:\certs\ca.crt"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('servers.tls.serverName')}</Label>
                  <Input
                    value={draft.transport.tls.serverName ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        transport: {
                          ...draft.transport,
                          tls: { ...draft.transport.tls, serverName: e.target.value || null },
                        },
                      })
                    }
                    placeholder="frp.example.com"
                  />
                </div>
              </div>
            </>
          ) : null}
        </div>

        <div className="space-y-3 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] p-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold">{t('servers.dashboard.title')}</div>
              <div className="text-[11px] text-[var(--dt-text-muted)]">
                {t('servers.dashboard.desc')}
              </div>
            </div>
            <Switch
              aria-label={t('servers.dashboard.title')}
              checked={draft.dashboard?.enabled ?? false}
              onCheckedChange={(enabled) =>
                setDraft({
                  ...draft,
                  dashboard: {
                    enabled,
                    addr: draft.dashboard?.addr || draft.serverAddr,
                    port: draft.dashboard?.port || 7500,
                    username: draft.dashboard?.username || 'admin',
                    passwordCredId: draft.dashboard?.passwordCredId ?? null,
                    useTls: draft.dashboard?.useTls ?? false,
                    caCertFile: draft.dashboard?.caCertFile ?? null,
                    timeoutMs: draft.dashboard?.timeoutMs ?? 4000,
                  },
                })
              }
            />
          </div>

          {dashboard?.enabled ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="space-y-1 text-xs">
                  {t('dashboard.address')}
                  <Input
                    value={dashboard.addr}
                    onChange={(e) =>
                      setDraft({ ...draft, dashboard: { ...dashboard, addr: e.target.value } })
                    }
                    placeholder="frps.example.com"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  {t('dashboard.port')}
                  <Input
                    type="number"
                    min={1}
                    max={65535}
                    value={dashboard.port || ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        dashboard: { ...dashboard, port: Number(e.target.value) },
                      })
                    }
                    placeholder="7500"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  {t('dashboard.username')}
                  <Input
                    value={dashboard.username}
                    onChange={(e) =>
                      setDraft({ ...draft, dashboard: { ...dashboard, username: e.target.value } })
                    }
                    placeholder="admin"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">{t('dashboard.password')}</span>
                <label className="flex items-center gap-2 text-xs">
                  HTTPS
                  <Switch
                    aria-label="HTTPS"
                    checked={dashboard.useTls}
                    onCheckedChange={(useTls) =>
                      setDraft({ ...draft, dashboard: { ...dashboard, useTls } })
                    }
                  />
                </label>
              </div>
              <SecretField
                value={dashboard.passwordCredId}
                onChange={(id) =>
                  setDraft({ ...draft, dashboard: { ...dashboard, passwordCredId: id } })
                }
                ariaLabel={t('dashboard.password')}
                credentials={passwords}
                kind="dashboardPassword"
                allowGenerate={false}
                defaultLabel={t('dashboard.passwordLabel', { name: draft.name || 'FRPS' })}
                pendingSecret={pendingDashboardPassword}
                onPendingSecretChange={setPendingDashboardPassword}
                onSaveCredential={onSaveCredential}
              />
              {invalidCredential ? (
                <Alert variant="warning">
                  <AlertDescription>{t('dashboard.credentialError')}</AlertDescription>
                </Alert>
              ) : null}
              {!dashboard.useTls && (dashboard.passwordCredId || hasDashboardSecretInput) ? (
                <p className="text-xs text-muted-foreground">{t('dashboard.httpWarning')}</p>
              ) : null}
              <DashboardTest
                key={`${JSON.stringify(dashboard)}:${pendingDashboardPassword.length}`}
                config={dashboard}
                prepareConfig={ensureDashboardCredential}
                disabled={!!invalidDashboard || saving}
                canSave={canSave}
                openMonitor={() => void handleSave(true)}
              />
            </div>
          ) : null}
        </div>
      </div>

      {saveError ? (
        <Alert variant="error">
          <AlertDescription>{saveError}</AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {translateDynamicKey('common:actions.cancel')}
        </Button>
        <Button disabled={!canSave} onClick={() => void handleSave()}>
          {translateDynamicKey('common:actions.save')}
        </Button>
      </DialogFooter>
    </>
  );
}

function DashboardTest({
  config,
  prepareConfig,
  disabled,
  canSave,
  openMonitor,
}: {
  config: DashboardConnectionConfigDto;
  prepareConfig: () => Promise<DashboardConnectionConfigDto | null>;
  disabled: boolean;
  canSave: boolean;
  openMonitor: () => void;
}) {
  const { t } = useTranslation('frp');
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const test = async () => {
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(null);
    setVersion(null);
    try {
      const resolved = (await prepareConfig()) ?? config;
      setVersion(await invokeFrpTestServerDashboard(resolved, { signal: controller.signal }));
    } catch (err) {
      if (!controller.signal.aborted) setError(formatFrpErrorMessage(err));
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || pending}
        onClick={() => void test()}
      >
        {pending ? t('dashboard.connecting') : t('dashboard.test')}
      </Button>
      {version ? (
        <>
          <span role="status" className="text-xs text-success">
            {t('dashboard.success', { version })}
          </span>
          <Button size="sm" disabled={!canSave} onClick={openMonitor}>
            {t('dashboard.saveOpen')}
          </Button>
        </>
      ) : null}
      {error ? (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
