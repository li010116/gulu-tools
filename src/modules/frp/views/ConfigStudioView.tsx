import { lazy, Suspense, useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  GitCompare,
  History,
  LayoutTemplate,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { ConfigEditor } from '@/components/editors';
import { LoadingState } from '@/components/feedback';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import type { ConfigFormat, FrpTemplateDto, ValidationReportDto } from '@/shared/ipc';
import { useSettingsStore } from '@/stores';
import { ConfigValidationPanel } from '../components/ConfigValidationPanel';
import { readFrpModuleSettings } from '../settings/registerFrpSettings';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpDateTime, formatFrpErrorMessage } from '../utils/frpFormatters';

const LazyDiffViewer = lazy(async () => {
  const mod = await import('@/components/editors');
  return { default: mod.ConfigDiffViewer };
});

export function ConfigStudioView(): ReactElement {
  const { t } = useTranslation('frp');
  const moduleSettings = useSettingsStore((s) => s.moduleSettings);
  const frpCfg = readFrpModuleSettings(moduleSettings);

  const profiles = useFrpStore((s) => s.profiles);
  const selectedProfileId = useFrpStore((s) => s.selectedProfileId);
  const templates = useFrpStore((s) => s.templates);
  const profileHistory = useFrpStore((s) => s.profileHistory);
  const capabilities = useFrpStore((s) => s.capabilities);

  const renderProfileSource = useFrpStore((s) => s.renderProfileSource);
  const saveProfile = useFrpStore((s) => s.saveProfile);
  const validateProfile = useFrpStore((s) => s.validateProfile);
  const loadTemplates = useFrpStore((s) => s.loadTemplates);
  const loadProfileHistory = useFrpStore((s) => s.loadProfileHistory);
  const markLastKnownGood = useFrpStore((s) => s.markLastKnownGood);
  const restoreConfigHistory = useFrpStore((s) => s.restoreConfigHistory);

  const activeProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;

  const [format, setFormat] = useState<ConfigFormat>('toml');
  const [source, setSource] = useState('');
  const [renderedBaseline, setRenderedBaseline] = useState('');
  const [validation, setValidation] = useState<ValidationReportDto | null>(null);
  const [subPanel, setSubPanel] = useState<'editor' | 'diff' | 'history' | 'templates'>('editor');
  const [compareTarget, setCompareTarget] = useState<string>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    if (!activeProfile) return;
    let cancelled = false;
    void loadProfileHistory(activeProfile.id);
    void renderProfileSource(activeProfile, activeProfile.configFormat)
      .then((src) => {
        if (cancelled) return;
        setFormat(activeProfile.configFormat);
        setSource(src);
        setRenderedBaseline(src);
        setCompareTarget(src);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeProfile, renderProfileSource, loadProfileHistory]);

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

  if (!activeProfile) {
    return (
      <Alert variant="info">
        <AlertDescription>{t('editor.selectProfileFirst')}</AlertDescription>
      </Alert>
    );
  }

  const isModified = source !== renderedBaseline;

  const handleFormatSwitch = async (nextFmt: ConfigFormat) => {
    setFormat(nextFmt);
    try {
      const nextSrc = await renderProfileSource(activeProfile, nextFmt);
      setSource(nextSrc);
      setRenderedBaseline(nextSrc);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  const handleSaveSource = async () => {
    setBusy(true);
    try {
      await saveProfile(
        {
          ...activeProfile,
          configFormat: format,
          rawSourceOverride: source,
        },
        `Edited ${format.toUpperCase()} source`,
      );
      setRenderedBaseline(source);
      toastManager.add({ title: t('editor.savedToast'), type: 'success' });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async (runVerify: boolean) => {
    setBusy(true);
    try {
      const report = await validateProfile(
        { ...activeProfile, configFormat: format },
        source,
        runVerify,
      );
      setValidation(report);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const applyTemplateToProfile = async (tpl: FrpTemplateDto) => {
    const nextProxy = buildProxyFromTemplate(tpl);
    await saveProfile(
      {
        ...activeProfile,
        proxies: [...activeProfile.proxies, nextProxy],
      },
      `Applied template ${tpl.id}`,
    );
    toastManager.add({ title: t('templates.appliedToast'), type: 'success' });
    setSubPanel('editor');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{activeProfile.name}</Badge>
          {isModified ? (
            <Badge variant="warning">{t('editor.status.modified')}</Badge>
          ) : (
            <Badge variant="success">{t('editor.status.saved')}</Badge>
          )}
          {activeProfile.pendingRestart ? (
            <Badge variant="warning">{t('editor.status.pendingRestart')}</Badge>
          ) : null}
          {capabilities ? (
            <Badge variant="secondary">
              {t('editor.compatBadge', { ver: capabilities.versionLabel })}
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="xs"
            variant={subPanel === 'editor' ? 'default' : 'outline'}
            onClick={() => setSubPanel('editor')}
          >
            {t('editor.tabs.source')}
          </Button>
          <Button
            size="xs"
            variant={subPanel === 'diff' ? 'default' : 'outline'}
            onClick={() => setSubPanel('diff')}
          >
            <GitCompare className="size-3.5" />
            {t('editor.tabs.diff')}
          </Button>
          <Button
            size="xs"
            variant={subPanel === 'history' ? 'default' : 'outline'}
            onClick={() => setSubPanel('history')}
          >
            <History className="size-3.5" />
            {t('editor.tabs.history')} ({profileHistory.length})
          </Button>
          <Button
            size="xs"
            variant={subPanel === 'templates' ? 'default' : 'outline'}
            onClick={() => setSubPanel('templates')}
          >
            <LayoutTemplate className="size-3.5" />
            {t('editor.tabs.templates')}
          </Button>
        </div>
      </div>

      {subPanel === 'editor' ? (
        <>
          <ConfigEditor
            title={t('editor.monacoTitle')}
            value={source}
            onChange={setSource}
            language={format}
            modelUri={`frp/${activeProfile.id}.${format}`}
            userFontSizePx={frpCfg.editorFontSizePx}
            markers={markers}
            height={410}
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
                  onClick={() => void handleValidate(true)}
                >
                  <ShieldCheck className="size-3.5" />
                  {t('editor.actions.verify')}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void markLastKnownGood(activeProfile.id)}
                >
                  <BookmarkCheck className="size-3.5" />
                  {t('editor.actions.markLkg')}
                </Button>
                <Button size="xs" disabled={busy} onClick={() => void handleSaveSource()}>
                  <Save className="size-3.5" />
                  {translateDynamicKey('common:actions.save')}
                </Button>
              </div>
            }
            footer={
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--dt-text-muted)]">
                <span>{t('editor.highlightHonestyNote')}</span>
                <span>{t('editor.secretRedactedPreviewNote')}</span>
              </div>
            }
          />
          <ConfigValidationPanel report={validation} />
        </>
      ) : null}

      {subPanel === 'diff' ? (
        <Panel title={t('editor.diffTitle')}>
          <Suspense fallback={<LoadingState />}>
            <LazyDiffViewer
              original={compareTarget}
              modified={source}
              language={format}
              height={420}
            />
          </Suspense>
        </Panel>
      ) : null}

      {subPanel === 'history' ? (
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
                      <Badge variant="outline" className="uppercase text-[10px]">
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
                        setSubPanel('diff');
                      }}
                    >
                      {t('editor.actions.compareDiff')}
                    </Button>
                    <Button
                      size="xs"
                      onClick={async () => {
                        await restoreConfigHistory(row.id);
                        toastManager.add({ title: t('editor.restoredToast'), type: 'success' });
                        setSubPanel('editor');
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

      {subPanel === 'templates' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => (
            <Panel key={tpl.id} className="flex flex-col justify-between p-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    {translateDynamicKey(`frp:${tpl.titleKey}`)}
                  </span>
                  <Badge variant="outline" className="uppercase text-[10px]">
                    {tpl.proxyType}
                  </Badge>
                </div>
                <p className="text-[11px] text-[var(--dt-text-secondary)]">
                  {translateDynamicKey(`frp:${tpl.descKey}`)}
                </p>
                {tpl.securityWarningKey ? (
                  <Alert variant="warning">
                    <AlertTriangle className="size-4" />
                    <AlertTitle className="text-[11px]">
                      {translateDynamicKey(`frp:${tpl.securityWarningKey}`)}
                    </AlertTitle>
                  </Alert>
                ) : null}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-[var(--dt-border-subtle)] pt-2.5">
                <span className="font-mono text-[11px] text-[var(--dt-text-muted)]">
                  {tpl.defaultLocalIp}:{tpl.defaultLocalPort}
                </span>
                <Button size="xs" onClick={() => void applyTemplateToProfile(tpl)}>
                  {t('templates.apply')}
                </Button>
              </div>
            </Panel>
          ))}
        </div>
      ) : null}
    </div>
  );
}

type FrpcProfileDtoProxyType =
  'tcp' | 'udp' | 'http' | 'https' | 'tcpmux' | 'stcp' | 'sudp' | 'xtcp';

function buildProxyFromTemplate(tpl: FrpTemplateDto) {
  const now = Date.now();
  return {
    id: `px_tpl_${now.toString(36)}`,
    name: `${tpl.id}-${now.toString(36).slice(-3)}`,
    enabled: true,
    proxyType: tpl.proxyType as FrpcProfileDtoProxyType,
    localIp: tpl.defaultLocalIp,
    localPort: tpl.defaultLocalPort,
    remotePort: tpl.defaultRemotePort ?? null,
    customDomains: tpl.suggestedDomains,
    subdomain: null,
    locations: [],
    httpUser: null,
    httpPasswordCredId: null,
    hostHeaderRewrite: null,
    requestHeaders: {},
    responseHeaders: {},
    routeByHttpUser: null,
    multiplexer: tpl.proxyType === 'tcpmux' ? 'httpconnect' : null,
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
