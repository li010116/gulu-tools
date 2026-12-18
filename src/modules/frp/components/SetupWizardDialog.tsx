import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Play, ShieldAlert, Sparkles } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { PasswordInput } from '@/components/ui/input-extras';
import { Label } from '@/components/ui/label';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import type { ProxyType } from '@/shared/ipc';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpErrorMessage } from '../utils/frpFormatters';
import { ConfigValidationPanel } from './ConfigValidationPanel';

export function SetupWizardDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactElement {
  const { t } = useTranslation('frp');
  const versions = useFrpStore((s) => s.versions);
  const saveCredential = useFrpStore((s) => s.saveCredential);
  const saveServer = useFrpStore((s) => s.saveServer);
  const saveProfile = useFrpStore((s) => s.saveProfile);
  const validateProfile = useFrpStore((s) => s.validateProfile);
  const startProfile = useFrpStore((s) => s.startProfile);
  const setActiveTab = useFrpStore((s) => s.setActiveTab);

  const [step, setStep] = useState(1);
  const [serverAddr, setServerAddr] = useState('');
  const [serverPort, setServerPort] = useState(7000);
  const [authToken, setAuthToken] = useState('');
  const [scenario, setScenario] = useState<'web' | 'tcp' | 'udp' | 'private'>('web');
  const [localIp, setLocalIp] = useState('127.0.0.1');
  const [localPort, setLocalPort] = useState(8080);
  const [remotePort, setRemotePort] = useState(18080);
  const [domain, setDomain] = useState('');
  const [profileName, setProfileName] = useState('Quick Tunnel');
  const [secretKey, setSecretKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [createdProfileId, setCreatedProfileId] = useState<string | null>(null);
  const [validation, setValidation] = useState<Awaited<ReturnType<typeof validateProfile>> | null>(
    null,
  );

  const buildEntities = (tokCredId: string | null, skCredId: string | null) => {
    const now = Date.now();
    const srvId = `srv_wiz_${now.toString(36)}`;
    const pxType: ProxyType =
      scenario === 'web'
        ? 'http'
        : scenario === 'udp'
          ? 'udp'
          : scenario === 'private'
            ? 'stcp'
            : 'tcp';

    const server = {
      id: srvId,
      name: `${profileName} Server`,
      description: 'Created via Setup Wizard',
      serverAddr: serverAddr.trim(),
      serverPort,
      user: null,
      tags: ['wizard'],
      authMethod: tokCredId ? ('token' as const) : ('none' as const),
      tokenCredId: tokCredId,
      oidc: null,
      dnsServer: null,
      natHoleStunServer: null,
      transport: {
        protocol: 'tcp' as const,
        tcpMux: true,
        heartbeatInterval: 30,
        heartbeatTimeout: 90,
        dialServerTimeout: 10,
        tls: { enable: true },
      },
      dashboard: null,
      createdAtMs: now,
      updatedAtMs: now,
    };

    const profile = {
      id: `prof_wiz_${now.toString(36)}`,
      name: profileName.trim() || 'Quick Tunnel',
      description: 'Created with FRP Setup Wizard',
      enabled: true,
      favorite: false,
      groupName: 'default',
      environment: 'dev',
      tags: ['wizard'],
      serverId: srvId,
      versionId: versions.find((v) => v.isDefault)?.id ?? versions[0]?.id ?? null,
      runMode: 'managedProcess' as const,
      startupPolicy: 'manual' as const,
      workDir: null,
      configFormat: 'toml' as const,
      enableAdminApi: true,
      preferredAdminPort: null,
      includes: [],
      featureGates: {},
      metadatas: {},
      logPolicy: { level: 'info', maxDays: 7, disablePrintColor: true },
      reconnectPolicy: {
        loginFailExit: true,
        autoRestartOnCrash: true,
        maxRetries: 5,
        initialBackoffSecs: 3,
        maxBackoffSecs: 60,
        stabilityResetSecs: 180,
      },
      proxies: [
        {
          id: `px_wiz_${now.toString(36)}`,
          name: `${scenario}-tunnel`,
          enabled: true,
          proxyType: pxType,
          localIp,
          localPort,
          remotePort: pxType === 'tcp' || pxType === 'udp' ? remotePort : null,
          customDomains: pxType === 'http' && domain.trim() ? [domain.trim()] : [],
          subdomain: null,
          locations: [],
          httpUser: null,
          httpPasswordCredId: null,
          hostHeaderRewrite: null,
          requestHeaders: {},
          responseHeaders: {},
          routeByHttpUser: null,
          multiplexer: null,
          secretKeyCredId: skCredId,
          allowUsers: [],
          useEncryption: false,
          useCompression: false,
          bandwidthLimit: null,
          bandwidthLimitMode: null,
          group: null,
          groupKeyCredId: null,
          proxyProtocolVersion: null,
          healthCheck: null,
          plugin: null,
          metadatas: {},
          annotations: {},
          unknownFields: {},
        },
      ],
      visitors: [],
      unknownFields: {},
      rawSourceOverride: null,
      hasUnrepresentableSource: false,
      pendingRestart: false,
      configRevision: 1,
      createdAtMs: now,
      updatedAtMs: now,
    };

    return { server, profile };
  };

  const handleSaveAndVerify = async () => {
    setBusy(true);
    try {
      let tokCredId: string | null = null;
      if (authToken.trim()) {
        const c = await saveCredential({
          id: `wiz_tok_${Date.now().toString(36)}`,
          label: `${profileName} Token`,
          kind: 'authToken',
          secretValue: authToken,
        });
        tokCredId = c.id;
      }
      let skCredId: string | null = null;
      if (scenario === 'private' && secretKey.trim()) {
        const c = await saveCredential({
          id: `wiz_sk_${Date.now().toString(36)}`,
          label: `${profileName} STCP Key`,
          kind: 'proxySecretKey',
          secretValue: secretKey,
        });
        skCredId = c.id;
      }
      const { server, profile } = buildEntities(tokCredId, skCredId);
      await saveServer(server);
      const savedProf = await saveProfile(profile, 'Created by Setup Wizard');
      const report = await validateProfile(savedProf, null, true);
      setValidation(report);
      setCreatedProfileId(savedProf.id);
      setStep(8);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader className="pe-8">
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-[var(--dt-brand-primary)]" />
            {t('wizard.title')}
          </DialogTitle>
          <DialogDescription>
            {t('wizard.stepIndicator', { step, total: 8 })} —{' '}
            {translateDynamicKey(`frp:wizard.steps.${step}`)}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-[260px] space-y-4 px-6 py-4">
          {step === 1 ? (
            <div className="space-y-3">
              <div className="text-xs text-[var(--dt-text-secondary)]">{t('wizard.step1Body')}</div>
              {versions.length === 0 ? (
                <Alert variant="warning">
                  <AlertTriangle className="size-4" />
                  <AlertDescription className="space-y-2 text-xs">
                    <div>{t('wizard.noFrpcYet')}</div>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        onOpenChange(false);
                        setActiveTab('versions');
                      }}
                    >
                      {t('wizard.goDownloadVersion')}
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert variant="success">
                  <CheckCircle2 className="size-4" />
                  <AlertDescription className="text-xs">
                    {t('wizard.frpcReady', {
                      version: (versions.find((v) => v.isDefault) ?? versions[0])?.version ?? '',
                    })}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>{t('servers.fields.addr')}</Label>
                  <Input
                    value={serverAddr}
                    onChange={(e) => setServerAddr(e.target.value)}
                    placeholder="frp.example.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t('servers.fields.port')}</Label>
                  <Input
                    type="number"
                    value={serverPort}
                    onChange={(e) => setServerPort(Number(e.target.value) || 7000)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>{t('wizard.tokenLabel')}</Label>
                <PasswordInput
                  value={authToken}
                  onValueChange={setAuthToken}
                  placeholder={t('credentials.secretPlaceholder')}
                />
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(['web', 'tcp', 'udp', 'private'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setScenario(sc)}
                  className={`rounded-[var(--dt-radius-md)] border p-3 text-left ${
                    scenario === sc
                      ? 'border-[var(--dt-brand-primary)] bg-[var(--dt-brand-primary-soft)]'
                      : 'border-[var(--dt-border-subtle)]'
                  }`}
                >
                  <div className="text-xs font-semibold">{t(`wizard.scenarios.${sc}.title`)}</div>
                  <div className="mt-1 text-[11px] text-[var(--dt-text-muted)]">
                    {t(`wizard.scenarios.${sc}.desc`)}
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {step === 4 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t('proxies.fields.localIp')}</Label>
                <Input value={localIp} onChange={(e) => setLocalIp(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t('proxies.fields.localPort')}</Label>
                <Input
                  type="number"
                  value={localPort}
                  onChange={(e) => setLocalPort(Number(e.target.value) || 8080)}
                />
              </div>
            </div>
          ) : null}

          {step === 5 ? (
            <div className="space-y-3">
              {scenario === 'web' ? (
                <div className="space-y-1.5">
                  <Label>{t('proxies.fields.customDomains')}</Label>
                  <Input
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="app.example.com"
                  />
                </div>
              ) : scenario === 'private' ? (
                <div className="space-y-1.5">
                  <Label>{t('wizard.stcpSecretLabel')}</Label>
                  <PasswordInput value={secretKey} onValueChange={setSecretKey} />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label>{t('proxies.fields.remotePort')}</Label>
                  <Input
                    type="number"
                    value={remotePort}
                    onChange={(e) => setRemotePort(Number(e.target.value) || 18080)}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label>{t('profiles.fields.name')}</Label>
                <Input value={profileName} onChange={(e) => setProfileName(e.target.value)} />
              </div>
            </div>
          ) : null}

          {step === 6 ? (
            <div className="space-y-2.5">
              <Alert variant="warning">
                <ShieldAlert className="size-4" />
                <AlertDescription className="text-xs">
                  {t('wizard.securityChecklist')}
                </AlertDescription>
              </Alert>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="outline">TLS: ON</Badge>
                <Badge variant="outline">Mode: {scenario.toUpperCase()}</Badge>
                <Badge variant="outline">
                  Local: {localIp}:{localPort}
                </Badge>
              </div>
            </div>
          ) : null}

          {step === 7 ? (
            <div className="space-y-2 text-xs">
              <p className="text-[var(--dt-text-secondary)]">{t('wizard.step7Summary')}</p>
              <div className="rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-3 font-mono">
                serverAddr = &quot;{serverAddr || '127.0.0.1'}&quot;:{serverPort}
                <br />
                proxy = {scenario}-tunnel ({localIp}:{localPort})
              </div>
            </div>
          ) : null}

          {step === 8 ? (
            <div className="space-y-3">
              <ConfigValidationPanel report={validation} />
              {createdProfileId ? (
                <Button
                  size="sm"
                  onClick={async () => {
                    try {
                      await startProfile(createdProfileId);
                      toastManager.add({ title: t('profiles.startedToast'), type: 'success' });
                      onOpenChange(false);
                      setActiveTab('logs');
                    } catch (err) {
                      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
                    }
                  }}
                >
                  <Play className="size-3.5" />
                  {t('wizard.startAndWatchLogs')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {translateDynamicKey('common:actions.close')}
          </Button>
          {step > 1 && step < 8 ? (
            <Button variant="outline" onClick={() => setStep((s) => s - 1)}>
              {t('wizard.prev')}
            </Button>
          ) : null}
          {step < 7 ? (
            <Button
              disabled={step === 2 && !serverAddr.trim()}
              onClick={() => setStep((s) => s + 1)}
            >
              {t('wizard.next')}
            </Button>
          ) : step === 7 ? (
            <Button
              disabled={busy || !serverAddr.trim()}
              onClick={() => void handleSaveAndVerify()}
            >
              {t('wizard.saveAndVerify')}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
