import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ChevronDown, FolderOpen, Info, Sparkles } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@/components/ui/collapsible';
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
  CredentialKind,
  CredentialMetadataDto,
  FrpTemplateDto,
  ProxyConfigDto,
  ProxyPluginType,
  ProxyType,
} from '@/shared/ipc';
import { useFrpStore } from '../stores/useFrpStore';
import { SecretField } from './SecretField';

export interface ProxyEditorDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly initial: ProxyConfigDto | null;
  readonly credentials: readonly CredentialMetadataDto[];
  readonly onPickDirectory: (title?: string) => Promise<string | null>;
  readonly onSaveCredential: (args: {
    id: string;
    label: string;
    kind: CredentialKind;
    secretValue: string;
  }) => Promise<CredentialMetadataDto>;
  readonly onSave: (proxy: ProxyConfigDto) => Promise<void>;
}

function makeDefaultProxy(): ProxyConfigDto {
  const now = Date.now();
  return {
    id: `px_${now.toString(36)}`,
    name: '',
    enabled: true,
    proxyType: 'tcp',
    localIp: '127.0.0.1',
    localPort: 8080,
    remotePort: 6000,
    customDomains: [],
    subdomain: null,
    locations: [],
    httpUser: null,
    httpPasswordCredId: null,
    hostHeaderRewrite: null,
    requestHeaders: {},
    responseHeaders: {},
    routeByHttpUser: null,
    multiplexer: 'httpconnect',
    secretKeyCredId: null,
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
  };
}

export function ProxyEditorDialog({
  open,
  onOpenChange,
  ...rest
}: ProxyEditorDialogProps): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <ProxyEditorDialogContent
          key={`${String(open)}-${rest.initial?.id ?? 'new'}`}
          onOpenChange={onOpenChange}
          {...rest}
        />
      </DialogPopup>
    </Dialog>
  );
}

function ProxyEditorDialogContent({
  onOpenChange,
  initial,
  credentials,
  onPickDirectory,
  onSaveCredential,
  onSave,
}: Omit<ProxyEditorDialogProps, 'open'>): ReactElement {
  const { t } = useTranslation('frp');
  const templates = useFrpStore((s) => s.templates);

  const [draft, setDraft] = useState<ProxyConfigDto>(() => initial ?? makeDefaultProxy());
  const [domainsText, setDomainsText] = useState(() => (initial?.customDomains ?? []).join(', '));
  const [pendingSecretKey, setPendingSecretKey] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<FrpTemplateDto | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() =>
    Boolean(
      initial &&
      ((initial.plugin && initial.plugin.pluginType !== 'none') ||
        initial.useEncryption ||
        initial.useCompression ||
        initial.bandwidthLimit ||
        initial.group ||
        initial.httpUser ||
        initial.hostHeaderRewrite),
    ),
  );
  const [saving, setSaving] = useState(false);

  const pluginType = draft.plugin?.pluginType ?? 'none';
  const isPrivateType =
    draft.proxyType === 'stcp' || draft.proxyType === 'sudp' || draft.proxyType === 'xtcp';
  const isWebType =
    draft.proxyType === 'http' || draft.proxyType === 'https' || draft.proxyType === 'tcpmux';
  const isPortMapped = draft.proxyType === 'tcp' || draft.proxyType === 'udp';

  const applyTemplate = (tpl: FrpTemplateDto) => {
    setSelectedTemplate(tpl);
    setDraft((prev) => ({
      ...prev,
      name: prev.name.trim() || tpl.id.replace(/_/g, '-'),
      proxyType: tpl.proxyType as ProxyType,
      localIp: tpl.defaultLocalIp,
      localPort: tpl.defaultLocalPort,
      remotePort: tpl.defaultRemotePort ?? prev.remotePort,
      useEncryption: tpl.recommendsPrivateMode ? true : prev.useEncryption,
    }));
    if (tpl.suggestedDomains.length > 0) {
      setDomainsText(tpl.suggestedDomains.join(', '));
    }
  };

  const handleSave = async () => {
    if (!draft.name.trim()) return;
    setSaving(true);
    try {
      let secretKeyCredId = draft.secretKeyCredId;
      if (isPrivateType && pendingSecretKey.trim()) {
        const saved = await onSaveCredential({
          id:
            secretKeyCredId ||
            `cred_sk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          label: `${draft.name.trim()} SecretKey`,
          kind: 'proxySecretKey',
          secretValue: pendingSecretKey.trim(),
        });
        secretKeyCredId = saved.id;
      }

      const customDomains = domainsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await onSave({ ...draft, customDomains, secretKeyCredId });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{initial ? t('proxies.editTitle') : t('proxies.createTitle')}</DialogTitle>
        <DialogDescription>{t('proxies.editorDesc')}</DialogDescription>
      </DialogHeader>

      <div className="max-h-[65vh] space-y-4 overflow-y-auto px-6 py-4">
        {/* 新增时前置常用场景模板快捷预设 */}
        {!initial && templates.length > 0 ? (
          <div className="space-y-1.5 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--dt-text-secondary)]">
              <Sparkles className="size-3.5 text-[var(--dt-brand-primary)]" />
              <span>{t('proxies.quickTemplatesLabel')}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {templates.map((tpl) => {
                const active = selectedTemplate?.id === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className={`inline-flex items-center gap-1 rounded-[var(--dt-radius-sm)] border px-2 py-1 text-[11px] transition-colors ${
                      active
                        ? 'border-[var(--dt-brand-primary)] bg-[var(--dt-brand-primary-soft)] font-medium text-[var(--dt-brand-primary)]'
                        : 'border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] text-[var(--dt-text-secondary)] hover:text-[var(--dt-text-primary)]'
                    }`}
                  >
                    <span>{translateDynamicKey(`frp:${tpl.titleKey}`)}</span>
                    <Badge variant="outline" className="px-1 py-0 font-mono text-[9px] uppercase">
                      {tpl.proxyType}
                    </Badge>
                  </button>
                );
              })}
            </div>
            {selectedTemplate?.securityWarningKey ? (
              <Alert variant="warning" className="mt-1.5">
                <AlertTriangle className="size-3.5" />
                <AlertDescription className="text-[11px]">
                  {translateDynamicKey(`frp:${selectedTemplate.securityWarningKey}`)}
                </AlertDescription>
              </Alert>
            ) : null}
          </div>
        ) : null}

        {/* 基础必填区 */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t('proxies.fields.name')}</Label>
            <Input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="ssh-service"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('proxies.fields.type')}</Label>
            <Select
              value={draft.proxyType}
              onValueChange={(v) => setDraft({ ...draft, proxyType: v as ProxyType })}
            >
              <SelectTrigger>
                <SelectValue>{draft.proxyType.toUpperCase()}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="tcp">TCP</SelectItem>
                <SelectItem value="udp">UDP</SelectItem>
                <SelectItem value="http">HTTP</SelectItem>
                <SelectItem value="https">HTTPS</SelectItem>
                <SelectItem value="tcpmux">TCPMUX</SelectItem>
                <SelectItem value="stcp">STCP</SelectItem>
                <SelectItem value="sudp">SUDP</SelectItem>
                <SelectItem value="xtcp">XTCP (P2P)</SelectItem>
              </SelectPopup>
            </Select>
          </div>
        </div>

        {draft.proxyType === 'xtcp' ? (
          <Alert variant="info">
            <Info className="size-4" />
            <AlertDescription className="text-xs">{t('proxies.xtcpNotice')}</AlertDescription>
          </Alert>
        ) : null}
        {draft.proxyType === 'tcpmux' ? (
          <Alert variant="info">
            <Info className="size-4" />
            <AlertDescription className="text-xs">{t('proxies.tcpmuxNotice')}</AlertDescription>
          </Alert>
        ) : null}
        {draft.proxyType === 'udp' || draft.proxyType === 'sudp' ? (
          <Alert variant="info">
            <Info className="size-4" />
            <AlertDescription className="text-xs">{t('proxies.udpNotice')}</AlertDescription>
          </Alert>
        ) : null}

        {pluginType === 'none' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>{t('proxies.fields.localIp')}</Label>
              <Input
                value={draft.localIp}
                onChange={(e) => setDraft({ ...draft, localIp: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t('proxies.fields.localPort')}</Label>
              <Input
                type="number"
                value={draft.localPort ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    localPort: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </div>
            {isPortMapped ? (
              <div className="space-y-1.5">
                <Label>{t('proxies.fields.remotePort')}</Label>
                <Input
                  type="number"
                  value={draft.remotePort ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      remotePort: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {isWebType ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t('proxies.fields.customDomains')}</Label>
              <Input
                value={domainsText}
                onChange={(e) => setDomainsText(e.target.value)}
                placeholder="app.example.com, alt.example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t('proxies.fields.subdomain')}</Label>
              <Input
                value={draft.subdomain ?? ''}
                onChange={(e) => setDraft({ ...draft, subdomain: e.target.value || null })}
                placeholder="my-app"
              />
            </div>
          </div>
        ) : null}

        {isPrivateType ? (
          <div className="space-y-1.5">
            <Label>{t('proxies.fields.secretKeyCred')}</Label>
            <SecretField
              ariaLabel={t('proxies.fields.secretKeyCred')}
              value={draft.secretKeyCredId}
              onChange={(id) => setDraft({ ...draft, secretKeyCredId: id })}
              credentials={credentials.filter(
                (c) => c.kind === 'proxySecretKey' || c.kind === 'visitorSecretKey',
              )}
              kind="proxySecretKey"
              defaultLabel={`${draft.name || 'Proxy'} SecretKey`}
              pendingSecret={pendingSecretKey}
              onPendingSecretChange={setPendingSecretKey}
              onSaveCredential={onSaveCredential}
            />
          </div>
        ) : null}

        {/* 可折叠高级选项与插件区 */}
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger className="flex w-full items-center justify-between rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--dt-text-secondary)] hover:text-[var(--dt-text-primary)]">
            <span>{t('proxies.advancedSectionTitle')}</span>
            <ChevronDown
              className={`size-4 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
            />
          </CollapsibleTrigger>

          <CollapsiblePanel className="mt-2 space-y-3 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] p-3">
            {draft.proxyType === 'http' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">{t('proxies.fields.httpUser')}</Label>
                  <Input
                    value={draft.httpUser ?? ''}
                    onChange={(e) => setDraft({ ...draft, httpUser: e.target.value || null })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('proxies.fields.hostHeaderRewrite')}</Label>
                  <Input
                    value={draft.hostHeaderRewrite ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, hostHeaderRewrite: e.target.value || null })
                    }
                  />
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <Label className="text-xs">{t('proxies.fields.plugin')}</Label>
              <Select
                value={pluginType}
                onValueChange={(v) => {
                  const pt = v as ProxyPluginType;
                  setDraft({
                    ...draft,
                    plugin:
                      pt === 'none'
                        ? null
                        : {
                            pluginType: pt,
                            extra: {},
                          },
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue>{t(`proxies.plugins.${pluginType}`)}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="none">{t('proxies.plugins.none')}</SelectItem>
                  <SelectItem value="httpProxy">HTTP Proxy</SelectItem>
                  <SelectItem value="socks5">SOCKS5</SelectItem>
                  <SelectItem value="staticFile">Static File</SelectItem>
                  <SelectItem value="https2http">HTTPS → HTTP</SelectItem>
                  <SelectItem value="https2https">HTTPS → HTTPS</SelectItem>
                  <SelectItem value="http2https">HTTP → HTTPS</SelectItem>
                  <SelectItem value="http2http">HTTP → HTTP</SelectItem>
                  <SelectItem value="tls2raw">TLS → Raw</SelectItem>
                  <SelectItem value="unixDomainSocket">Unix Domain Socket</SelectItem>
                </SelectPopup>
              </Select>

              {pluginType === 'staticFile' ? (
                <div className="space-y-2">
                  <Label className="text-xs">{t('proxies.fields.staticFileDir')}</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={draft.plugin?.localPath ?? ''}
                      placeholder={t('proxies.fields.staticFileDirPlaceholder')}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const picked = await onPickDirectory(t('proxies.fields.staticFileDir'));
                        if (picked && draft.plugin) {
                          setDraft({
                            ...draft,
                            plugin: { ...draft.plugin, localPath: picked },
                          });
                        }
                      }}
                    >
                      <FolderOpen className="size-3.5" />
                      {t('proxies.fields.chooseFolder')}
                    </Button>
                  </div>
                  {draft.plugin?.localPath ? (
                    <Alert variant="warning">
                      <AlertDescription className="text-xs">
                        {t('proxies.staticFileExposureNotice', { path: draft.plugin.localPath })}
                      </AlertDescription>
                    </Alert>
                  ) : null}
                </div>
              ) : null}

              {pluginType === 'https2http' || pluginType === 'https2https' ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input
                    value={draft.plugin?.localAddr ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        plugin: { ...draft.plugin!, localAddr: e.target.value || null },
                      })
                    }
                    placeholder="127.0.0.1:80"
                  />
                  <Input
                    value={draft.plugin?.crtPath ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        plugin: { ...draft.plugin!, crtPath: e.target.value || null },
                      })
                    }
                    placeholder="C:\certs\server.crt"
                  />
                  <Input
                    value={draft.plugin?.keyPath ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        plugin: { ...draft.plugin!, keyPath: e.target.value || null },
                      })
                    }
                    placeholder="C:\certs\server.key"
                  />
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex items-center justify-between text-xs">
                <span>{t('proxies.fields.useEncryption')}</span>
                <Switch
                  checked={draft.useEncryption}
                  onCheckedChange={(useEncryption) => setDraft({ ...draft, useEncryption })}
                />
              </label>
              <label className="flex items-center justify-between text-xs">
                <span>{t('proxies.fields.useCompression')}</span>
                <Switch
                  checked={draft.useCompression}
                  onCheckedChange={(useCompression) => setDraft({ ...draft, useCompression })}
                />
              </label>
              <div className="space-y-1">
                <Label className="text-xs">{t('proxies.fields.bandwidthLimit')}</Label>
                <Input
                  value={draft.bandwidthLimit ?? ''}
                  onChange={(e) => setDraft({ ...draft, bandwidthLimit: e.target.value || null })}
                  placeholder="2MB"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{t('proxies.fields.group')}</Label>
                <Input
                  value={draft.group ?? ''}
                  onChange={(e) => setDraft({ ...draft, group: e.target.value || null })}
                  placeholder="web-cluster"
                />
              </div>
            </div>
          </CollapsiblePanel>
        </Collapsible>
      </div>

      <DialogFooter>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {translateDynamicKey('common:actions.cancel')}
        </Button>
        <Button disabled={saving || !draft.name.trim()} onClick={() => void handleSave()}>
          {translateDynamicKey('common:actions.save')}
        </Button>
      </DialogFooter>
    </>
  );
}
