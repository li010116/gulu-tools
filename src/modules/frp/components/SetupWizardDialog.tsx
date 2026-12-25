import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileUp,
  Import,
  Play,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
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
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import type { FrpTransportProtocol, ProxyType } from '@/shared/ipc';
import { useSettingsStore } from '@/stores';
import { readFrpModuleSettings } from '../settings/registerFrpSettings';
import { useFrpStore } from '../stores/useFrpStore';
import { resolveEffectiveMirrorUrl } from '../types/frpTypes';
import { formatFrpBytes, formatFrpErrorMessage, parseFrpPort } from '../utils/frpFormatters';
import { generateRandomSecret } from '../utils/frpStatus';
import { ConfigValidationPanel } from './ConfigValidationPanel';

export function SetupWizardDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <SetupWizardContent key={String(open)} open={open} onOpenChange={onOpenChange} />
      </DialogPopup>
    </Dialog>
  );
}

function SetupWizardContent({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactElement {
  const { t } = useTranslation('frp');
  const moduleSettings = useSettingsStore((s) => s.moduleSettings);
  const frpCfg = readFrpModuleSettings(moduleSettings);

  const versions = useFrpStore((s) => s.versions);
  const servers = useFrpStore((s) => s.servers);
  const releases = useFrpStore((s) => s.releases);
  const hostArch = useFrpStore((s) => s.hostArch);
  const downloadProgress = useFrpStore((s) => s.downloadProgress);

  const fetchReleases = useFrpStore((s) => s.fetchReleases);
  const downloadInstallVersion = useFrpStore((s) => s.downloadInstallVersion);
  const importLocalBinary = useFrpStore((s) => s.importLocalBinary);
  const saveCredential = useFrpStore((s) => s.saveCredential);
  const saveServer = useFrpStore((s) => s.saveServer);
  const saveProfile = useFrpStore((s) => s.saveProfile);
  const validateProfile = useFrpStore((s) => s.validateProfile);
  const startProfile = useFrpStore((s) => s.startProfile);
  const selectInstance = useFrpStore((s) => s.selectInstance);
  const openConsole = useFrpStore((s) => s.openConsole);
  const openImportExport = useFrpStore((s) => s.openImportExport);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [serverMode, setServerMode] = useState<'existing' | 'new'>(
    servers.length > 0 ? 'existing' : 'new',
  );
  const [existingServerId, setExistingServerId] = useState<string>(servers[0]?.id ?? '');
  const [serverName, setServerName] = useState('');
  const [serverAddr, setServerAddr] = useState('');
  const [serverPort, setServerPort] = useState('7000');
  const [protocol, setProtocol] = useState<FrpTransportProtocol>('tcp');
  const [authToken, setAuthToken] = useState('');

  const [scenario, setScenario] = useState<'web' | 'tcp' | 'udp' | 'private'>('web');
  const [profileName, setProfileName] = useState('');
  const [tunnelName, setTunnelName] = useState('web-tunnel');
  const [localIp, setLocalIp] = useState('127.0.0.1');
  const [localPort, setLocalPort] = useState('8080');
  const [remotePort, setRemotePort] = useState('18080');
  const [domain, setDomain] = useState('');
  const [secretKey, setSecretKey] = useState('');

  const [downloadingBinary, setDownloadingBinary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createdProfileId, setCreatedProfileId] = useState<string | null>(null);
  const [validation, setValidation] = useState<Awaited<ReturnType<typeof validateProfile>> | null>(
    null,
  );

  useEffect(() => {
    if (!open || versions.length > 0 || releases.length > 0) return;
    void fetchReleases(false, false).catch(() => {});
  }, [open, versions.length, releases.length, fetchReleases]);

  const parsedServerPort = parseFrpPort(serverPort);
  const parsedLocalPort = parseFrpPort(localPort);
  const parsedRemotePort = parseFrpPort(remotePort);
  const needsRemotePort = scenario === 'tcp' || scenario === 'udp';

  const step1Valid =
    serverMode === 'existing'
      ? Boolean(existingServerId && servers.some((s) => s.id === existingServerId))
      : Boolean(serverAddr.trim() && parsedServerPort !== null);
  const step2Valid =
    Boolean(localIp.trim()) &&
    parsedLocalPort !== null &&
    (!needsRemotePort || parsedRemotePort !== null);

  const selectedExistingServer = servers.find((s) => s.id === existingServerId) ?? null;
  const defaultVersion = versions.find((v) => v.isDefault) ?? versions[0] ?? null;

  const handleQuickDownloadFrpc = async () => {
    setDownloadingBinary(true);
    try {
      let rels = releases;
      if (rels.length === 0) {
        await fetchReleases(false, true);
        rels = useFrpStore.getState().releases;
      }
      const candidate = rels.find(
        (r) => !r.prerelease && r.assets.some((a) => a.arch === hostArch),
      );
      const asset = candidate?.assets.find((a) => a.arch === hostArch);
      if (!candidate || !asset) {
        toastManager.add({ title: t('wizard.noReleaseMatch'), type: 'warning' });
        return;
      }
      const rec = await downloadInstallVersion({
        tagName: candidate.tagName,
        version: candidate.version,
        arch: asset.arch,
        assetName: asset.name,
        downloadUrl: asset.downloadUrl,
        mirrorUrl: resolveEffectiveMirrorUrl(frpCfg) || null,
        checksumsUrl: candidate.checksumsUrl ?? null,
        officialDigest: asset.officialDigest ?? null,
        prerelease: candidate.prerelease,
        setAsDefault: true,
      });
      toastManager.add({
        title: t('versions.installedToast', { version: rec.version }),
        type: 'success',
      });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setDownloadingBinary(false);
    }
  };

  const handleScenarioSelect = (sc: 'web' | 'tcp' | 'udp' | 'private') => {
    setScenario(sc);
    if (sc === 'web') {
      setTunnelName('web-tunnel');
      setLocalPort('8080');
    } else if (sc === 'tcp') {
      setTunnelName('tcp-tunnel');
      setLocalPort('22');
      setRemotePort('16022');
    } else if (sc === 'udp') {
      setTunnelName('udp-tunnel');
      setLocalPort('5353');
      setRemotePort('15353');
    } else {
      setTunnelName('private-tunnel');
      setLocalPort('3389');
      if (!secretKey) {
        setSecretKey(generateRandomSecret(20));
      }
    }
  };

  const handleCreateAndVerify = async () => {
    if (!step1Valid || !step2Valid || parsedLocalPort === null) return;
    setBusy(true);
    try {
      const now = Date.now();
      const resolvedProfileName =
        profileName.trim() ||
        (serverMode === 'existing'
          ? `${selectedExistingServer?.name ?? 'FRP'} - ${tunnelName.trim() || scenario}`
          : `${serverAddr.trim()} Tunnel`);

      let linkedServerId: string;
      if (serverMode === 'existing' && selectedExistingServer) {
        linkedServerId = selectedExistingServer.id;
      } else {
        let tokCredId: string | null = null;
        if (authToken.trim()) {
          const c = await saveCredential({
            id: `cred_tok_${now.toString(36)}`,
            label: `${serverName.trim() || serverAddr.trim()} Token`,
            kind: 'authToken',
            secretValue: authToken.trim(),
          });
          tokCredId = c.id;
        }
        const srv = await saveServer({
          id: `srv_${now.toString(36)}`,
          name: serverName.trim() || serverAddr.trim(),
          description: '',
          serverAddr: serverAddr.trim(),
          serverPort: parsedServerPort ?? 7000,
          user: null,
          tags: [],
          authMethod: tokCredId ? 'token' : 'none',
          tokenCredId: tokCredId,
          oidc: null,
          dnsServer: null,
          natHoleStunServer: null,
          transport: {
            protocol,
            tcpMux: true,
            heartbeatInterval: 30,
            heartbeatTimeout: 90,
            dialServerTimeout: 10,
            tls: { enable: true },
          },
          dashboard: null,
          createdAtMs: now,
          updatedAtMs: now,
        });
        linkedServerId = srv.id;
      }

      let skCredId: string | null = null;
      if (scenario === 'private' && secretKey.trim()) {
        const c = await saveCredential({
          id: `cred_sk_${now.toString(36)}`,
          label: `${tunnelName.trim() || 'STCP'} SecretKey`,
          kind: 'proxySecretKey',
          secretValue: secretKey.trim(),
        });
        skCredId = c.id;
      }

      const pxType: ProxyType =
        scenario === 'web'
          ? 'http'
          : scenario === 'udp'
            ? 'udp'
            : scenario === 'private'
              ? 'stcp'
              : 'tcp';

      const savedProf = await saveProfile(
        {
          id: `prof_${now.toString(36)}`,
          name: resolvedProfileName,
          description: '',
          enabled: true,
          favorite: false,
          groupName: 'default',
          environment: 'dev',
          tags: [],
          serverId: linkedServerId,
          versionId: defaultVersion?.id ?? null,
          runMode: 'managedProcess',
          startupPolicy: 'manual',
          workDir: null,
          configFormat: 'toml',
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
              id: `px_${now.toString(36)}`,
              name: tunnelName.trim() || `${scenario}-tunnel`,
              enabled: true,
              proxyType: pxType,
              localIp: localIp.trim(),
              localPort: parsedLocalPort,
              remotePort: pxType === 'tcp' || pxType === 'udp' ? parsedRemotePort : null,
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
              useEncryption: scenario === 'private',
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
        },
        'Created via Quick Setup',
      );

      const report = await validateProfile(savedProf, null, true);
      setValidation(report);
      setCreatedProfileId(savedProf.id);
      selectInstance(savedProf.id, 'tunnels');
      setStep(3);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader className="pe-8">
        <DialogTitle className="flex items-center gap-2">
          <Sparkles className="size-4 text-[var(--dt-brand-primary)]" />
          {t('wizard.quickTitle')}
        </DialogTitle>
        <DialogDescription>
          {t('wizard.stepIndicator', { step, total: 3 })} —{' '}
          {translateDynamicKey(`frp:wizard.quickSteps.${step}`)}
        </DialogDescription>
      </DialogHeader>

      <div className="max-h-[68vh] space-y-4 overflow-y-auto px-6 py-4">
        {step === 1 ? (
          <div className="space-y-4">
            {/* 已有配置文件一键导入捷径 */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--dt-radius-md)] border border-dashed border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] px-3 py-2 text-xs">
              <span className="text-[var(--dt-text-secondary)]">
                {t('wizard.haveExistingConfigHint')}
              </span>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  openImportExport('import');
                }}
              >
                <FileUp className="size-3.5" />
                {t('wizard.importExistingCta')}
              </Button>
            </div>

            {/* FRPC 内核就绪态（行内可一键安装，无需跳出向导） */}
            {defaultVersion ? (
              <div className="flex items-center justify-between gap-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-2 text-[var(--dt-text-primary)]">
                  <CheckCircle2 className="size-4 text-[var(--dt-status-success-fg)]" />
                  {t('wizard.frpcReady', { version: defaultVersion.version })}
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {defaultVersion.arch}
                </Badge>
              </div>
            ) : (
              <Alert variant="warning">
                <AlertTriangle className="size-4" />
                <AlertDescription className="space-y-2 text-xs">
                  <div>{t('wizard.noFrpcYet')}</div>
                  {downloadProgress ? (
                    <div className="font-mono text-[11px]">
                      {translateDynamicKey(`frp:versions.downloadStage.${downloadProgress.stage}`)}{' '}
                      · {formatFrpBytes(downloadProgress.downloadedBytes)}
                      {downloadProgress.totalBytes
                        ? ` / ${formatFrpBytes(downloadProgress.totalBytes)}`
                        : ''}
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="xs"
                      disabled={downloadingBinary}
                      onClick={() => void handleQuickDownloadFrpc()}
                    >
                      <Download className="size-3.5" />
                      {downloadingBinary
                        ? t('wizard.downloadingBinary')
                        : t('wizard.installRecommendedBinary')}
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={downloadingBinary}
                      onClick={async () => {
                        try {
                          const rec = await importLocalBinary(true);
                          if (rec) {
                            toastManager.add({
                              title: t('versions.importedLocalToast', { version: rec.version }),
                              type: 'success',
                            });
                          }
                        } catch (err) {
                          toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
                        }
                      }}
                    >
                      <Import className="size-3.5" />
                      {t('versions.importLocal')}
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            )}

            {/* 选择已有服务端 OR 新建服务端 */}
            {servers.length > 0 ? (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant={serverMode === 'existing' ? 'default' : 'outline'}
                  onClick={() => setServerMode('existing')}
                >
                  {t('wizard.reuseServer')} ({servers.length})
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={serverMode === 'new' ? 'default' : 'outline'}
                  onClick={() => setServerMode('new')}
                >
                  {t('wizard.newServer')}
                </Button>
              </div>
            ) : null}

            {serverMode === 'existing' && servers.length > 0 ? (
              <div className="space-y-1.5">
                <Label className="text-xs">{t('profiles.fields.server')}</Label>
                <Select
                  value={existingServerId}
                  onValueChange={(v) => {
                    if (v) setExistingServerId(v);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue>
                      {selectedExistingServer
                        ? `${selectedExistingServer.name} (${selectedExistingServer.serverAddr}:${selectedExistingServer.serverPort})`
                        : t('servers.empty')}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {servers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.serverAddr}:{s.serverPort})
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">{t('servers.fields.addr')}</Label>
                    <Input
                      value={serverAddr}
                      onChange={(e) => setServerAddr(e.target.value)}
                      placeholder="frp.example.com"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('servers.fields.port')}</Label>
                    <Input
                      type="number"
                      min={1}
                      max={65535}
                      value={serverPort}
                      aria-invalid={parsedServerPort === null ? true : undefined}
                      onChange={(e) => setServerPort(e.target.value)}
                      placeholder="7000"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">{t('servers.fields.name')}</Label>
                    <Input
                      value={serverName}
                      onChange={(e) => setServerName(e.target.value)}
                      placeholder={serverAddr || 'My FRPS'}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('servers.fields.protocol')}</Label>
                    <Select
                      value={protocol}
                      onValueChange={(v) => setProtocol(v as FrpTransportProtocol)}
                    >
                      <SelectTrigger>
                        <SelectValue>{protocol.toUpperCase()}</SelectValue>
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
                  <Label className="text-xs">{t('wizard.tokenLabel')}</Label>
                  <PasswordInput
                    value={authToken}
                    onValueChange={setAuthToken}
                    placeholder={t('secretField.inputPlaceholder')}
                  />
                </div>
              </div>
            )}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['web', 'tcp', 'private', 'udp'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => handleScenarioSelect(sc)}
                  className={`rounded-[var(--dt-radius-md)] border p-2.5 text-left transition-colors ${
                    scenario === sc
                      ? 'border-[var(--dt-brand-primary)] bg-[var(--dt-brand-primary-soft)]'
                      : 'border-[var(--dt-border-subtle)] hover:bg-[var(--dt-bg-subtle)]'
                  }`}
                >
                  <div className="text-xs font-semibold">{t(`wizard.scenarios.${sc}.title`)}</div>
                  <div className="mt-0.5 text-[10px] text-[var(--dt-text-muted)]">
                    {t(`wizard.scenarios.${sc}.desc`)}
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">{t('profiles.fields.name')}</Label>
                <Input
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder={t('wizard.instanceNamePlaceholder')}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{t('proxies.fields.name')}</Label>
                <Input
                  value={tunnelName}
                  onChange={(e) => setTunnelName(e.target.value)}
                  placeholder="web-tunnel"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">{t('proxies.fields.localIp')}</Label>
                <Input value={localIp} onChange={(e) => setLocalIp(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{t('proxies.fields.localPort')}</Label>
                <Input
                  type="number"
                  min={1}
                  max={65535}
                  value={localPort}
                  aria-invalid={parsedLocalPort === null ? true : undefined}
                  onChange={(e) => setLocalPort(e.target.value)}
                />
              </div>
              {scenario === 'web' ? (
                <div className="space-y-1">
                  <Label className="text-xs">{t('proxies.fields.customDomains')}</Label>
                  <Input
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="app.example.com"
                  />
                </div>
              ) : scenario === 'private' ? (
                <div className="space-y-1">
                  <Label className="text-xs">{t('wizard.stcpSecretLabel')}</Label>
                  <div className="flex gap-1">
                    <div className="min-w-0 flex-1">
                      <PasswordInput value={secretKey} onValueChange={setSecretKey} />
                    </div>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="outline"
                      title={t('secretField.generateRandom')}
                      onClick={() => setSecretKey(generateRandomSecret(20))}
                    >
                      <Sparkles className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <Label className="text-xs">{t('proxies.fields.remotePort')}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={65535}
                    value={remotePort}
                    aria-invalid={parsedRemotePort === null ? true : undefined}
                    onChange={(e) => setRemotePort(e.target.value)}
                  />
                </div>
              )}
            </div>

            <Alert variant="info">
              <ShieldAlert className="size-4" />
              <AlertDescription className="text-xs">
                {t('wizard.securityChecklist')}
              </AlertDescription>
            </Alert>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-3">
            <ConfigValidationPanel report={validation} />
            {createdProfileId ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  size="sm"
                  disabled={!defaultVersion}
                  onClick={async () => {
                    try {
                      await startProfile(createdProfileId);
                      toastManager.add({ title: t('profiles.startedToast'), type: 'success' });
                      onOpenChange(false);
                      selectInstance(createdProfileId, 'tunnels');
                      openConsole('logs');
                    } catch (err) {
                      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
                    }
                  }}
                >
                  <Play className="size-3.5" />
                  {t('wizard.startAndWatchLogs')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    selectInstance(createdProfileId, 'tunnels');
                  }}
                >
                  {t('wizard.openWithoutStarting')}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <DialogFooter>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {translateDynamicKey('common:actions.close')}
        </Button>
        {step === 2 ? (
          <Button variant="outline" onClick={() => setStep(1)}>
            {t('wizard.prev')}
          </Button>
        ) : null}
        {step === 1 ? (
          <Button disabled={!step1Valid} onClick={() => setStep(2)}>
            {t('wizard.next')}
          </Button>
        ) : step === 2 ? (
          <Button disabled={busy || !step2Valid} onClick={() => void handleCreateAndVerify()}>
            {t('wizard.saveAndVerify')}
          </Button>
        ) : null}
      </DialogFooter>
    </>
  );
}
