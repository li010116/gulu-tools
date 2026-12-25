import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderCog,
  FolderOpen,
  HardDrive,
  Import,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Wifi,
} from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import type {
  FrpMirrorProbeTargetDto,
  FrpProxyMode,
  InstalledVersionRecordDto,
  ReleaseAssetDto,
  ReleaseInfoDto,
} from '@/shared/ipc';
import { useSettingsStore } from '@/stores';
import { CommittedInput } from '../components/CommittedInput';
import { readFrpModuleSettings } from '../settings/registerFrpSettings';
import { useFrpStore } from '../stores/useFrpStore';
import {
  FRP_MIRROR_PRESET_URLS,
  resolveEffectiveMirrorUrl,
  type FrpMirrorPreset,
} from '../types/frpTypes';
import { formatFrpBytes, formatFrpDateTime, formatFrpErrorMessage } from '../utils/frpFormatters';

const PRESET_ORDER: ReadonlyArray<Exclude<FrpMirrorPreset, 'custom'>> = [
  'none',
  'ghproxy',
  'ghproxyHk',
  'ghproxyOrg',
  'ghproxyCn',
  'githubproxyCc',
  'ghfast',
  'ghddlc',
  'yylx',
];

export function VersionsView(): ReactElement {
  const { t } = useTranslation(['frp', 'common']);
  const moduleSettings = useSettingsStore((s) => s.moduleSettings);
  const updateModuleConfig = useSettingsStore((s) => s.updateModuleConfig);
  const frpCfg = readFrpModuleSettings(moduleSettings);

  const hostArch = useFrpStore((s) => s.hostArch);
  const versions = useFrpStore((s) => s.versions);
  const releases = useFrpStore((s) => s.releases);
  const releasesLoading = useFrpStore((s) => s.releasesLoading);
  const releasesError = useFrpStore((s) => s.releasesError);
  const mirrorProbeResults = useFrpStore((s) => s.mirrorProbeResults);
  const mirrorProbing = useFrpStore((s) => s.mirrorProbing);
  const defaultBinariesDir = useFrpStore((s) => s.defaultBinariesDir);
  const downloadProgress = useFrpStore((s) => s.downloadProgress);
  const binaryHealthMap = useFrpStore((s) => s.binaryHealthMap);

  const fetchReleases = useFrpStore((s) => s.fetchReleases);
  const probeMirrors = useFrpStore((s) => s.probeMirrors);
  const downloadInstallVersion = useFrpStore((s) => s.downloadInstallVersion);
  const downloadByVersion = useFrpStore((s) => s.downloadByVersion);
  const importLocalBinary = useFrpStore((s) => s.importLocalBinary);
  const pickBinariesDirectory = useFrpStore((s) => s.pickBinariesDirectory);
  const migrateBinaries = useFrpStore((s) => s.migrateBinaries);
  const setDefaultVersion = useFrpStore((s) => s.setDefaultVersion);
  const removeVersion = useFrpStore((s) => s.removeVersion);
  const checkBinaryHealth = useFrpStore((s) => s.checkBinaryHealth);
  const openDataDir = useFrpStore((s) => s.openDataDir);

  const [removeTarget, setRemoveTarget] = useState<InstalledVersionRecordDto | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [versionQuery, setVersionQuery] = useState('');
  const [directArch, setDirectArch] = useState<string>(hostArch);
  const [directBusy, setDirectBusy] = useState(false);

  const [storageDialogOpen, setStorageDialogOpen] = useState(false);
  const [networkDialogOpen, setNetworkDialogOpen] = useState(false);
  const [securityDialogOpen, setSecurityDialogOpen] = useState(false);

  const didAutoLoadRef = useRef(false);
  useEffect(() => {
    if (didAutoLoadRef.current) return;
    didAutoLoadRef.current = true;
    if (releases.length === 0 && !releasesLoading) {
      void fetchReleases(frpCfg.includePrereleases, false).catch(() => {});
    }
  }, [fetchReleases, frpCfg.includePrereleases, releases.length, releasesLoading]);

  const patchFrpSettings = (patch: Record<string, unknown>) => {
    const existing =
      moduleSettings?.frp && typeof moduleSettings.frp === 'object'
        ? (moduleSettings.frp as Record<string, unknown>)
        : {};
    void updateModuleConfig('frp', {
      ...existing,
      ...patch,
    });
  };

  const activeMirrorUrl = resolveEffectiveMirrorUrl(frpCfg);
  const activeStoragePath =
    frpCfg.binariesDir || defaultBinariesDir || '%APPDATA%\\com.desktoptools.app\\frp\\binaries';

  const defaultInstalled = useMemo(
    () => versions.find((v) => v.isDefault) ?? versions[0] ?? null,
    [versions],
  );

  const installedKeySet = useMemo(() => {
    const map = new Map<string, InstalledVersionRecordDto>();
    for (const v of versions) {
      map.set(`${v.version}::${v.arch}`, v);
    }
    return map;
  }, [versions]);

  const filteredReleases = useMemo(() => {
    const q = versionQuery.trim().toLowerCase().replace(/^v/, '');
    if (!q) return releases;
    return releases.filter(
      (rel) =>
        rel.version.toLowerCase().includes(q) ||
        rel.tagName.toLowerCase().includes(q) ||
        rel.name.toLowerCase().includes(q),
    );
  }, [releases, versionQuery]);

  const sortedProbeResults = useMemo(() => {
    return [...mirrorProbeResults].sort((a, b) => {
      if (a.downloadReachable !== b.downloadReachable) {
        return a.downloadReachable ? -1 : 1;
      }
      if (a.listReachable !== b.listReachable) {
        return a.listReachable ? -1 : 1;
      }
      return (a.latencyMs ?? Number.MAX_SAFE_INTEGER) - (b.latencyMs ?? Number.MAX_SAFE_INTEGER);
    });
  }, [mirrorProbeResults]);

  const fastestReachableNode = useMemo(
    () => sortedProbeResults.find((r) => r.downloadReachable) ?? null,
    [sortedProbeResults],
  );

  const handleDownload = async (rel: ReleaseInfoDto, asset: ReleaseAssetDto) => {
    try {
      const rec = await downloadInstallVersion({
        tagName: rel.tagName,
        version: rel.version,
        arch: asset.arch,
        assetName: asset.name,
        downloadUrl: asset.downloadUrl,
        mirrorUrl: activeMirrorUrl || null,
        checksumsUrl: rel.checksumsUrl ?? null,
        officialDigest: asset.officialDigest ?? null,
        prerelease: rel.prerelease,
        setAsDefault: versions.length === 0,
      });
      toastManager.add({
        title: t('versions.installedToast', { version: rec.version }),
        type: 'success',
      });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  const handleDirectVersionInstall = async () => {
    if (!versionQuery.trim()) return;
    setDirectBusy(true);
    try {
      const rec = await downloadByVersion({
        version: versionQuery.trim(),
        arch: directArch || hostArch,
        mirrorUrl: activeMirrorUrl || null,
        setAsDefault: versions.length === 0,
      });
      setVersionQuery('');
      toastManager.add({
        title: t('versions.installedToast', { version: rec.version }),
        type: 'success',
      });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setDirectBusy(false);
    }
  };

  const handlePickBinariesDir = async () => {
    try {
      const chosen = await pickBinariesDirectory();
      if (chosen) {
        patchFrpSettings({ binariesDir: chosen });
        toastManager.add({
          title: t('versions.storageUpdatedToast'),
          description: chosen,
          type: 'success',
        });
      }
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  const handleMigrateExisting = async () => {
    setMigrating(true);
    try {
      const res = await migrateBinaries(frpCfg.binariesDir || null);
      if (res.failedItems.length > 0) {
        toastManager.add({
          title: t('versions.migratedToast', {
            migrated: res.migratedCount,
            skipped: res.skippedCount,
            dir: res.targetDir,
          }),
          description: res.failedItems.join('; '),
          type: 'warning',
        });
      } else {
        toastManager.add({
          title: t('versions.migratedToast', {
            migrated: res.migratedCount,
            skipped: res.skippedCount,
            dir: res.targetDir,
          }),
          type: 'success',
        });
      }
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setMigrating(false);
    }
  };

  const handleSwitchToPublicAndRetry = async () => {
    patchFrpSettings({ mirrorPreset: 'ghproxy' });
    try {
      await fetchReleases(frpCfg.includePrereleases, true, {
        proxyMode: frpCfg.proxyMode,
        customProxyUrl: frpCfg.customProxyUrl.trim() || null,
        mirrorUrl: 'https://gh-proxy.com/',
      });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  const handleProbeMirrors = async () => {
    const targets: FrpMirrorProbeTargetDto[] = PRESET_ORDER.map((id) => ({
      id,
      label: translateDynamicKey(`frp:versions.mirrorPresets.${id}`),
      mirrorUrl: FRP_MIRROR_PRESET_URLS[id] || null,
    }));
    const customUrl = frpCfg.customMirrorUrl.trim();
    if (frpCfg.mirrorPreset === 'custom' && customUrl) {
      targets.push({
        id: 'custom',
        label: customUrl,
        mirrorUrl: customUrl,
      });
    }
    try {
      await probeMirrors(targets, {
        proxyMode: frpCfg.proxyMode,
        customProxyUrl: frpCfg.customProxyUrl.trim() || null,
        mirrorUrl: null,
      });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  const renderProgressBar = () => {
    if (!downloadProgress) return null;
    return (
      <Panel className="p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold">
            {translateDynamicKey(`frp:versions.downloadStage.${downloadProgress.stage}`)} — FRPC{' '}
            {downloadProgress.version} ({downloadProgress.arch})
          </span>
          <span className="font-mono tabular-nums text-[var(--dt-text-secondary)]">
            {formatFrpBytes(downloadProgress.downloadedBytes)}
            {downloadProgress.totalBytes
              ? ` / ${formatFrpBytes(downloadProgress.totalBytes)}`
              : ''}{' '}
            ({formatFrpBytes(downloadProgress.speedBps)}/s)
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--dt-bg-subtle)]">
          <div
            className="h-full bg-[var(--dt-brand-primary)] transition-all"
            style={{
              width: downloadProgress.totalBytes
                ? `${Math.min(100, (downloadProgress.downloadedBytes / downloadProgress.totalBytes) * 100)}%`
                : '45%',
            }}
          />
        </div>
      </Panel>
    );
  };

  const latestStableMatch = (() => {
    for (const rel of releases) {
      if (rel.prerelease) continue;
      const asset = rel.assets.find((a) => a.arch === hostArch);
      if (asset) return { rel, asset };
    }
    return null;
  })();

  return (
    <div className="h-full overflow-auto p-(--dt-space-page) space-y-(--dt-space-section)">
      {versions.length === 0 && latestStableMatch ? (
        <Alert variant="info">
          <Sparkles className="size-4" />
          <AlertTitle>{t('versions.quickInstallBannerTitle')}</AlertTitle>
          <AlertDescription className="text-xs">
            {t('versions.quickInstallBannerDesc', {
              version: latestStableMatch.rel.version,
              arch: latestStableMatch.asset.arch,
            })}
          </AlertDescription>
          <AlertAction>
            <Button
              size="xs"
              disabled={Boolean(downloadProgress)}
              onClick={() => void handleDownload(latestStableMatch.rel, latestStableMatch.asset)}
            >
              <Download className="size-3.5" />
              {t('versions.quickInstallLatest', { version: latestStableMatch.rel.version })}
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      {/* 顶部紧凑状态栏 */}
      <Panel className="p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-[var(--dt-text-muted)]">
                {t('versions.currentDefaultLabel')}:
              </span>
              {defaultInstalled ? (
                <Badge variant="success" className="font-mono text-[11px]">
                  v{defaultInstalled.version} · {defaultInstalled.arch}
                </Badge>
              ) : (
                <Badge variant="warning" className="text-[11px]">
                  {t('versions.noDefaultVersion')}
                </Badge>
              )}
            </div>

            <div className="hidden h-3.5 w-px bg-[var(--dt-border-subtle)] sm:block" />

            <div className="flex min-w-0 items-center gap-1.5">
              <HardDrive className="size-3.5 shrink-0 text-[var(--dt-text-muted)]" />
              <span
                className="max-w-56 truncate font-mono text-[11px] text-[var(--dt-text-secondary)]"
                title={activeStoragePath}
              >
                {activeStoragePath}
              </span>
              <Button size="xs" variant="ghost" onClick={() => setStorageDialogOpen(true)}>
                {t('versions.manageStorage')}
              </Button>
            </div>

            <div className="hidden h-3.5 w-px bg-[var(--dt-border-subtle)] md:block" />

            <div className="flex items-center gap-1.5">
              <Wifi className="size-3.5 shrink-0 text-[var(--dt-text-muted)]" />
              <span className="max-w-60 truncate text-[11px] text-[var(--dt-text-secondary)]">
                {translateDynamicKey(`frp:versions.mirrorPresets.${frpCfg.mirrorPreset}`)}
              </span>
              <Button size="xs" variant="outline" onClick={() => setNetworkDialogOpen(true)}>
                {t('versions.networkAndMirrors')}
              </Button>
            </div>
          </div>

          <Button size="xs" variant="ghost" onClick={() => setSecurityDialogOpen(true)}>
            <ShieldAlert className="size-3.5 text-[var(--dt-status-info-fg)]" />
            {t('versions.securityHintButton')}
          </Button>
        </div>
      </Panel>

      {renderProgressBar()}

      {/* 主工作区：左栏已安装 + 右栏版本列表 */}
      <div className="grid grid-cols-1 gap-(--dt-space-section) xl:grid-cols-12">
        <div className="xl:col-span-5">
          <Panel
            title={`${t('versions.installedTitle')} (${versions.length})`}
            actions={
              <div className="flex flex-wrap gap-1.5">
                <Button size="xs" variant="outline" onClick={() => void openDataDir('binaries')}>
                  <FolderOpen className="size-3.5" />
                  {t('versions.openBinariesDir')}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={async () => {
                    try {
                      const rec = await importLocalBinary(versions.length === 0);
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
            }
            flush
          >
            <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
              {versions.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--dt-text-muted)]">
                  {t('versions.emptyInstalled')}
                </div>
              ) : (
                versions.map((ver) => {
                  const health = binaryHealthMap[ver.id];
                  return (
                    <div key={ver.id} className="space-y-1.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold">v{ver.version}</span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {ver.arch}
                          </Badge>
                          {ver.isDefault ? (
                            <Badge variant="success" className="gap-1 text-[10px]">
                              <Star className="size-3" />
                              {t('versions.defaultBadge')}
                            </Badge>
                          ) : null}
                          <Badge
                            variant={ver.officialVerified ? 'success' : 'warning'}
                            className="gap-1 text-[10px]"
                          >
                            <ShieldCheck className="size-3" />
                            {ver.officialVerified
                              ? t('versions.officialVerified')
                              : t('versions.unverifiedSource')}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => void checkBinaryHealth(ver.id)}
                          >
                            {t('versions.verifyHealth')}
                          </Button>
                          {!ver.isDefault ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => void setDefaultVersion(ver.id)}
                            >
                              {t('versions.setDefault')}
                            </Button>
                          ) : null}
                          <Button size="xs" variant="ghost" onClick={() => setRemoveTarget(ver)}>
                            <Trash2 className="size-3.5 text-[var(--dt-status-error-fg)]" />
                          </Button>
                        </div>
                      </div>
                      <div
                        className="truncate font-mono text-[11px] text-[var(--dt-text-muted)]"
                        title={ver.binaryPath}
                      >
                        {ver.binaryPath} · SHA256: {ver.sha256.slice(0, 12)}… ·{' '}
                        {formatFrpDateTime(ver.installedAtMs)}
                      </div>
                      {health ? (
                        <Alert
                          variant={
                            health.exists && health.hashMatchesRecord ? 'success' : 'warning'
                          }
                        >
                          {health.exists && health.hashMatchesRecord ? (
                            <CheckCircle2 className="size-4" />
                          ) : (
                            <AlertTriangle className="size-4" />
                          )}
                          <AlertDescription className="text-xs">
                            {translateDynamicKey(`frp:${health.messageKey}`)}
                          </AlertDescription>
                        </Alert>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </Panel>
        </div>

        <div className="xl:col-span-7">
          <Panel
            title={t('versions.officialReleasesTitle')}
            actions={
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs">
                  <Switch
                    checked={frpCfg.includePrereleases}
                    onCheckedChange={(checked) => patchFrpSettings({ includePrereleases: checked })}
                  />
                  <span>{t('versions.includePrereleases')}</span>
                </label>
                <Button
                  size="xs"
                  disabled={releasesLoading}
                  onClick={async () => {
                    try {
                      await fetchReleases(frpCfg.includePrereleases, true);
                    } catch (err) {
                      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
                    }
                  }}
                >
                  <RefreshCw className={`size-3.5 ${releasesLoading ? 'animate-spin' : ''}`} />
                  {t('versions.fetchReleases')}
                </Button>
              </div>
            }
          >
            <div className="space-y-3">
              {/* 搜索过滤 + 按版本号直装合一工具栏 */}
              <div className="flex flex-wrap items-center gap-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-2">
                <div className="min-w-44 flex-1">
                  <Input
                    value={versionQuery}
                    onChange={(e) => setVersionQuery(e.target.value)}
                    placeholder={t('versions.searchOrDirectPlaceholder')}
                  />
                </div>
                <div className="w-36">
                  <Select value={directArch} onValueChange={(v) => v && setDirectArch(v)}>
                    <SelectTrigger>
                      <SelectValue>{directArch}</SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="windows-amd64">windows-amd64</SelectItem>
                      <SelectItem value="windows-arm64">windows-arm64</SelectItem>
                      <SelectItem value="windows-386">windows-386</SelectItem>
                    </SelectPopup>
                  </Select>
                </div>
                <Button
                  size="sm"
                  disabled={directBusy || !versionQuery.trim()}
                  onClick={() => void handleDirectVersionInstall()}
                >
                  <Download className="size-3.5" />
                  {t('versions.directVersionInstall')}
                </Button>
              </div>

              {releasesError && frpCfg.mirrorPreset === 'none' ? (
                <Alert variant="warning">
                  <AlertTriangle className="size-4" />
                  <AlertTitle>{t('versions.directFetchFailedSwitchTitle')}</AlertTitle>
                  <AlertDescription className="text-xs">
                    {t('versions.directFetchFailedSwitchDesc')}
                  </AlertDescription>
                  <AlertAction>
                    <Button size="xs" onClick={() => void handleSwitchToPublicAndRetry()}>
                      {t('versions.switchToPublicAndRetry')}
                    </Button>
                  </AlertAction>
                </Alert>
              ) : null}

              <div className="divide-y divide-[var(--dt-border-subtle)]">
                {filteredReleases.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--dt-text-muted)]">
                    {t('versions.clickFetchPrompt')}
                  </div>
                ) : (
                  filteredReleases.map((rel) => {
                    const hostAsset = rel.assets.find((a) => a.arch === hostArch) ?? null;
                    const otherAssets = rel.assets.filter((a) => a.arch !== hostArch);
                    const installedHost = installedKeySet.get(`${rel.version}::${hostArch}`);

                    return (
                      <div key={rel.tagName} className="space-y-2 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold">{rel.tagName}</span>
                            {rel.prerelease ? (
                              <Badge variant="warning" className="text-[10px]">
                                Pre-release
                              </Badge>
                            ) : (
                              <Badge variant="success" className="text-[10px]">
                                Stable
                              </Badge>
                            )}
                            {installedHost ? (
                              <Badge
                                variant={installedHost.isDefault ? 'info' : 'secondary'}
                                className="text-[10px]"
                              >
                                {installedHost.isDefault
                                  ? t('versions.defaultBadge')
                                  : t('versions.alreadyInstalledBadge')}
                              </Badge>
                            ) : null}
                            <span className="text-[11px] text-[var(--dt-text-muted)]">
                              {rel.publishedAt}
                            </span>
                          </div>

                          <a
                            href={rel.htmlUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--dt-brand-primary)] hover:underline"
                          >
                            Release Notes
                            <ExternalLink className="size-3" />
                          </a>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {hostAsset ? (
                            <Button
                              size="xs"
                              variant={installedHost ? 'outline' : 'default'}
                              onClick={() => void handleDownload(rel, hostAsset)}
                            >
                              <Download className="size-3" />
                              {installedHost
                                ? t('versions.reinstallHostArch', { arch: hostAsset.arch })
                                : t('versions.installHostArch', { arch: hostAsset.arch })}
                              {hostAsset.sizeBytes > 0
                                ? ` (${formatFrpBytes(hostAsset.sizeBytes)})`
                                : ''}
                            </Button>
                          ) : null}

                          {otherAssets.map((asset) => (
                            <Button
                              key={asset.name}
                              size="xs"
                              variant="ghost"
                              onClick={() => void handleDownload(rel, asset)}
                            >
                              <Download className="size-3" />
                              {asset.arch}
                              {asset.sizeBytes > 0 ? ` (${formatFrpBytes(asset.sizeBytes)})` : ''}
                            </Button>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </Panel>
        </div>
      </div>

      {/* 存储目录与版本迁移弹窗 */}
      <Dialog open={storageDialogOpen} onOpenChange={setStorageDialogOpen}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('versions.storageDialogTitle')}</DialogTitle>
            <DialogDescription>{t('versions.storageDialogDesc')}</DialogDescription>
          </DialogHeader>
          <DialogPanel className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-2.5 text-xs">
              <Badge variant={frpCfg.binariesDir ? 'info' : 'secondary'} className="text-[10px]">
                {frpCfg.binariesDir
                  ? t('versions.customStorageBadge')
                  : t('versions.defaultStorageBadge')}
              </Badge>
              <span className="min-w-0 flex-1 break-all font-mono text-[11px]">
                {activeStoragePath}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void handlePickBinariesDir()}>
                <FolderCog className="size-3.5" />
                {t('versions.pickStorageDir')}
              </Button>
              {frpCfg.binariesDir ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => patchFrpSettings({ binariesDir: '' })}
                >
                  <RotateCcw className="size-3.5" />
                  {t('versions.resetStorageDir')}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                disabled={migrating || versions.length === 0}
                onClick={() => void handleMigrateExisting()}
              >
                <ArrowRightLeft className="size-3.5" />
                {t('versions.migrateExisting')}
              </Button>
            </div>
          </DialogPanel>
          <DialogFooter variant="bare">
            <Button size="sm" variant="outline" onClick={() => setStorageDialogOpen(false)}>
              {t('common:actions.close')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* 网络代理、加速源与并发测速弹窗 */}
      <Dialog open={networkDialogOpen} onOpenChange={setNetworkDialogOpen}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('versions.networkDialogTitle')}</DialogTitle>
            <DialogDescription>{t('versions.networkDialogDesc')}</DialogDescription>
          </DialogHeader>
          <DialogPanel className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('versions.proxyModeLabel')}</Label>
                <Select
                  value={frpCfg.proxyMode}
                  onValueChange={(v) => patchFrpSettings({ proxyMode: v as FrpProxyMode })}
                >
                  <SelectTrigger>
                    <SelectValue>
                      {translateDynamicKey(`frp:versions.proxyModes.${frpCfg.proxyMode}`)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="system">{t('versions.proxyModes.system')}</SelectItem>
                    <SelectItem value="direct">{t('versions.proxyModes.direct')}</SelectItem>
                    <SelectItem value="custom">{t('versions.proxyModes.custom')}</SelectItem>
                  </SelectPopup>
                </Select>
                {frpCfg.proxyMode === 'custom' ? (
                  <CommittedInput
                    value={frpCfg.customProxyUrl}
                    onCommit={(customProxyUrl) => patchFrpSettings({ customProxyUrl })}
                    placeholder={t('versions.customProxyPlaceholder')}
                  />
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">{t('versions.mirrorPresetLabel')}</Label>
                <Select
                  value={frpCfg.mirrorPreset}
                  onValueChange={(v) => patchFrpSettings({ mirrorPreset: v as FrpMirrorPreset })}
                >
                  <SelectTrigger>
                    <SelectValue>
                      {translateDynamicKey(`frp:versions.mirrorPresets.${frpCfg.mirrorPreset}`)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="none">{t('versions.mirrorPresets.none')}</SelectItem>
                    <SelectItem value="ghproxy">{t('versions.mirrorPresets.ghproxy')}</SelectItem>
                    <SelectItem value="ghproxyHk">
                      {t('versions.mirrorPresets.ghproxyHk')}
                    </SelectItem>
                    <SelectItem value="ghproxyOrg">
                      {t('versions.mirrorPresets.ghproxyOrg')}
                    </SelectItem>
                    <SelectItem value="ghproxyCn">
                      {t('versions.mirrorPresets.ghproxyCn')}
                    </SelectItem>
                    <SelectItem value="githubproxyCc">
                      {t('versions.mirrorPresets.githubproxyCc')}
                    </SelectItem>
                    <SelectItem value="ghfast">{t('versions.mirrorPresets.ghfast')}</SelectItem>
                    <SelectItem value="ghddlc">{t('versions.mirrorPresets.ghddlc')}</SelectItem>
                    <SelectItem value="yylx">{t('versions.mirrorPresets.yylx')}</SelectItem>
                    <SelectItem value="custom">{t('versions.mirrorPresets.custom')}</SelectItem>
                  </SelectPopup>
                </Select>
                {frpCfg.mirrorPreset === 'custom' ? (
                  <CommittedInput
                    value={frpCfg.customMirrorUrl}
                    onCommit={(customMirrorUrl) => patchFrpSettings({ customMirrorUrl })}
                    placeholder="https://gh-proxy.com/"
                  />
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-[var(--dt-text-muted)]">
                {t('versions.publicMirrorNote')}
              </p>
              <div className="flex flex-wrap gap-2">
                {fastestReachableNode ? (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      patchFrpSettings({
                        mirrorPreset: fastestReachableNode.id as FrpMirrorPreset,
                      });
                      setNetworkDialogOpen(false);
                    }}
                  >
                    <Sparkles className="size-3" />
                    {t('versions.autoSelectFastest')}
                  </Button>
                ) : null}
                <Button
                  size="xs"
                  disabled={mirrorProbing}
                  onClick={() => void handleProbeMirrors()}
                >
                  <Wifi className={`size-3 ${mirrorProbing ? 'animate-pulse' : ''}`} />
                  {mirrorProbing ? t('versions.probingMirrors') : t('versions.probeMirrorsButton')}
                </Button>
              </div>
            </div>

            {sortedProbeResults.length > 0 ? (
              <div className="space-y-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">{t('versions.probePanelTitle')}</span>
                  <span className="text-[11px] text-[var(--dt-text-muted)]">
                    {t('versions.probeSummary', {
                      reachable: sortedProbeResults.filter((r) => r.downloadReachable).length,
                      total: sortedProbeResults.length,
                    })}
                  </span>
                </div>
                <div className="divide-y divide-[var(--dt-border-subtle)]">
                  {sortedProbeResults.map((item) => {
                    const isCurrent = frpCfg.mirrorPreset === item.id;
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-medium">{item.label}</span>
                            <Badge
                              variant={item.downloadReachable ? 'success' : 'error'}
                              className="text-[10px]"
                            >
                              {item.downloadReachable
                                ? t('versions.probeDownloadOk')
                                : t('versions.probeDownloadFail')}
                              {item.downloadStatus ? ` (${item.downloadStatus})` : ''}
                            </Badge>
                            {item.downloadReachable ? (
                              <Badge
                                variant={item.listReachable ? 'info' : 'secondary'}
                                className="text-[10px]"
                              >
                                {item.listReachable
                                  ? t('versions.probeListSupported')
                                  : t('versions.probeDownloadOnly')}
                              </Badge>
                            ) : null}
                            {item.latencyMs !== null && item.latencyMs !== undefined ? (
                              <span className="font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                                {item.latencyMs} ms
                              </span>
                            ) : null}
                          </div>
                          {item.errorDetail && !item.downloadReachable ? (
                            <div className="truncate font-mono text-[11px] text-[var(--dt-text-muted)]">
                              {item.errorDetail}
                            </div>
                          ) : null}
                        </div>
                        <Button
                          size="xs"
                          variant={isCurrent ? 'secondary' : 'outline'}
                          disabled={isCurrent || !item.downloadReachable}
                          onClick={() =>
                            patchFrpSettings({ mirrorPreset: item.id as FrpMirrorPreset })
                          }
                        >
                          {isCurrent ? t('versions.probeInUse') : t('versions.probeUseNode')}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </DialogPanel>
          <DialogFooter variant="bare">
            <Button size="sm" variant="outline" onClick={() => setNetworkDialogOpen(false)}>
              {t('common:actions.close')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* 安全提示弹窗 */}
      <Dialog open={securityDialogOpen} onOpenChange={setSecurityDialogOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('versions.securityNoticeTitle')}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <p className="text-xs leading-relaxed text-[var(--dt-text-secondary)]">
              {t('versions.securityNoticeDesc')}
            </p>
          </DialogPanel>
          <DialogFooter variant="bare">
            <Button size="sm" variant="outline" onClick={() => setSecurityDialogOpen(false)}>
              {t('common:actions.close')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <DangerDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
        title={t('versions.removeConfirmTitle')}
        description={t('versions.removeConfirmDesc', { version: removeTarget?.version ?? '' })}
        confirmLabel={t('actions.delete')}
        onConfirm={async () => {
          if (!removeTarget) return;
          try {
            await removeVersion(removeTarget.id);
            setRemoveTarget(null);
          } catch (err) {
            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
          }
        }}
      />
    </div>
  );
}
