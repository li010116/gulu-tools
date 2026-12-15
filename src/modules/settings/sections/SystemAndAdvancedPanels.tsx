import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Info,
  Monitor,
  Puzzle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { useMaterialPreference } from '@/design-system/materials';
import { translateDynamicKey } from '@/i18n';
import { formatFileSize } from '@/i18n/formatters';
import {
  invokeGetRuntimeInfo,
  invokeSettingsClearStorageDir,
  invokeSettingsGetStorageInfo,
  invokeSettingsOpenStorageDir,
  isTauriRuntime,
  type CleanupResultDto,
  type DiagnosticLogLevel,
  type ImportApplyMode,
  type ImportPreviewResultDto,
  type RuntimeInfoDto,
  type StorageDiagnosticsDto,
  type StorageDirKind,
} from '@/shared/ipc';
import {
  DEFAULT_DEVELOPER_PREFS,
  useDensityStore,
  useEffectsStore,
  useLayoutStore,
  useLocaleStore,
  useSettingsStore,
  useThemeStore,
  useWindowStore,
} from '@/stores';
import { SettingRow, SettingSection } from '../components/SettingControlPrimitives';
import { getRegisteredModuleContributions } from '../registry/settingsRegistry';
import {
  applyImportBundleJson,
  exportSettingsToFile,
  pickImportSettingsFile,
  previewImportBundleJson,
} from '../services/settingsImportExport';

export function PerformanceSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation('settingsCenter');
  const effects = useEffectsStore();
  const materialState = useMaterialPreference();
  const windows = useWindowStore((s) => s.windows);
  const monitors = useWindowStore((s) => s.monitors);

  const activePreset = effects.lowPerformanceMode
    ? 'low-resource'
    : effects.materialQuality === 'high' && effects.shaderEffects
      ? 'high'
      : effects.materialQuality === 'auto' && effects.glassMaterials
        ? 'balanced'
        : 'custom';

  const applyPreset = (preset: 'balanced' | 'high' | 'low-resource') => {
    if (preset === 'low-resource') {
      void effects.updateEffects({
        lowPerformanceMode: true,
        pauseNonEssentialAnimations: true,
        shaderEffects: false,
        materialQuality: 'low',
        dynamicMaterialLighting: false,
      });
    } else if (preset === 'high') {
      void effects.updateEffects({
        lowPerformanceMode: false,
        pauseNonEssentialAnimations: false,
        glassMaterials: true,
        shaderEffects: true,
        materialQuality: 'high',
        dynamicMaterialLighting: true,
      });
    } else {
      void effects.updateEffects({
        lowPerformanceMode: false,
        pauseNonEssentialAnimations: false,
        glassMaterials: true,
        shaderEffects: true,
        materialQuality: 'auto',
        dynamicMaterialLighting: true,
      });
    }
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <SettingSection
        description={t('categoryDescriptions.performance')}
        onResetSection={() => void effects.resetEffects()}
        resetLabel={t('common.resetCategory')}
        title={t('sections.performanceControls')}
      >
        <SettingRow description={t('performance.presetDesc')} title={t('performance.presetTitle')}>
          <Select
            onValueChange={(v) => {
              if (v === 'balanced' || v === 'high' || v === 'low-resource') {
                applyPreset(v);
              }
            }}
            value={activePreset}
          >
            <SelectTrigger className="w-48" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="balanced">{t('performance.presets.balanced')}</SelectItem>
              <SelectItem value="high">{t('performance.presets.high')}</SelectItem>
              <SelectItem value="low-resource">{t('performance.presets.lowResource')}</SelectItem>
              <SelectItem disabled value="custom">
                {t('performance.presets.custom')}
              </SelectItem>
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('items.performance.lowPerformanceMode.desc')}
          highlighted={highlightedId === 'setting-performance-lowPerformanceMode'}
          id="setting-performance-lowPerformanceMode"
          modified={effects.lowPerformanceMode}
          onReset={() => void effects.updateEffects({ lowPerformanceMode: false })}
          title={t('items.performance.lowPerformanceMode.title')}
        >
          <Switch
            checked={effects.lowPerformanceMode}
            onCheckedChange={(v) => void effects.updateEffects({ lowPerformanceMode: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('performance.pauseHiddenDesc')}
          modified={effects.pauseNonEssentialAnimations}
          onReset={() => void effects.updateEffects({ pauseNonEssentialAnimations: false })}
          title={t('performance.pauseHiddenTitle')}
        >
          <Switch
            checked={effects.pauseNonEssentialAnimations}
            onCheckedChange={(v) => void effects.updateEffects({ pauseNonEssentialAnimations: v })}
          />
        </SettingRow>
      </SettingSection>

      <Panel title={t('performance.runtimeFactsTitle')}>
        <p className="mb-3 text-(--dt-font-size-caption) text-muted-foreground">
          {t('performance.runtimeFactsNote')}
        </p>
        <dl className="dt-tabular grid grid-cols-1 gap-2 text-(--dt-font-size-caption) sm:grid-cols-2">
          <div className="flex justify-between rounded border border-border/70 bg-(--dt-surface-subtle) px-3 py-2">
            <dt className="text-muted-foreground">{t('performance.activeRenderTier')}</dt>
            <dd className="font-mono font-medium text-foreground">
              {materialState.effectiveQuality.toUpperCase()}
            </dd>
          </div>
          <div className="flex justify-between rounded border border-border/70 bg-(--dt-surface-subtle) px-3 py-2">
            <dt className="text-muted-foreground">{t('performance.trackedWindows')}</dt>
            <dd className="font-mono font-medium text-foreground">{windows.length}</dd>
          </div>
          <div className="flex justify-between rounded border border-border/70 bg-(--dt-surface-subtle) px-3 py-2">
            <dt className="text-muted-foreground">{t('performance.detectedMonitors')}</dt>
            <dd className="font-mono font-medium text-foreground">{monitors.length}</dd>
          </div>
          <div className="flex justify-between rounded border border-border/70 bg-(--dt-surface-subtle) px-3 py-2">
            <dt className="text-muted-foreground">{t('performance.systemTelemetryReserved')}</dt>
            <dd className="font-mono text-muted-foreground">TASK-016</dd>
          </div>
        </dl>
      </Panel>
    </div>
  );
}

export function PrivacySecurityPanel(): ReactElement {
  const { t } = useTranslation('settingsCenter');
  const recentModuleIds = useLayoutStore((s) => s.recentModuleIds);
  const clearRecentModules = useLayoutStore((s) => s.clearRecentModules);
  const updateGeneral = useSettingsStore((s) => s.updateGeneral);
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="space-y-(--dt-space-section)">
      <Alert variant="success">
        <ShieldCheck aria-hidden="true" />
        <AlertTitle>{t('privacy.localFirstTitle')}</AlertTitle>
        <AlertDescription>{t('privacy.localFirstDesc')}</AlertDescription>
      </Alert>

      <SettingSection title={t('sections.privacyBoundaries')}>
        <SettingRow
          description={t('privacy.credentialsDesc')}
          title={t('privacy.credentialsTitle')}
        >
          <Badge size="sm" variant="info">
            Windows Credential Store
          </Badge>
        </SettingRow>
        <SettingRow
          description={t('privacy.capabilitiesDesc')}
          title={t('privacy.capabilitiesTitle')}
        >
          <Badge size="sm" variant="outline">
            Least-Privilege IPC
          </Badge>
        </SettingRow>
        <SettingRow
          description={t('privacy.clearHistoryDesc', { count: recentModuleIds.length })}
          title={t('privacy.clearHistoryTitle')}
        >
          <Button
            disabled={recentModuleIds.length === 0}
            onClick={() => setConfirmClear(true)}
            size="sm"
            variant="outline"
          >
            <Trash2 className="size-3.5" />
            {t('general.clearRecent')}
          </Button>
        </SettingRow>
      </SettingSection>

      <DangerDialog
        confirmLabel={t('general.clearRecent')}
        description={t('general.clearRecentConfirmDesc')}
        onConfirm={() => {
          clearRecentModules();
          void updateGeneral({ lastVisitedRoute: null });
        }}
        onOpenChange={setConfirmClear}
        open={confirmClear}
        title={t('general.clearRecentConfirmTitle')}
      />
    </div>
  );
}

export function DataStoragePanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation('settingsCenter');
  const formattingLocale = useLocaleStore((s) => s.formattingLocale);
  const fileSizeStandard = useSettingsStore((s) => s.localeFormat.fileSizeStandard);
  const desktopRuntime = isTauriRuntime();

  const [storageInfo, setStorageInfo] = useState<StorageDiagnosticsDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [cleanupTarget, setCleanupTarget] = useState<StorageDirKind | null>(null);
  const [lastCleanup, setLastCleanup] = useState<CleanupResultDto | null>(null);

  const loadStorageInfo = useCallback(async () => {
    if (!desktopRuntime) {
      return;
    }
    setLoading(true);
    try {
      const info = await invokeSettingsGetStorageInfo();
      setStorageInfo(info);
    } catch {
      // Errors handled gracefully without breaking panel rendering.
    } finally {
      setLoading(false);
    }
  }, [desktopRuntime]);

  useEffect(() => {
    if (!desktopRuntime) {
      return;
    }
    let cancelled = false;
    void invokeSettingsGetStorageInfo()
      .then((info) => {
        if (!cancelled) {
          setStorageInfo(info);
        }
      })
      .catch(() => {
        // Errors handled gracefully without breaking panel rendering.
      });
    return () => {
      cancelled = true;
    };
  }, [desktopRuntime]);

  const handleCopyPath = async (path: string) => {
    try {
      await navigator.clipboard.writeText(path);
      toastManager.add({
        title: t('storage.copiedPath'),
        type: 'success',
      });
    } catch {
      // Ignore clipboard permission failure.
    }
  };

  const handleOpenDir = async (kind: StorageDirKind) => {
    try {
      await invokeSettingsOpenStorageDir(kind);
    } catch {
      toastManager.add({
        title: t('storage.openDirFailed'),
        type: 'error',
      });
    }
  };

  const handleConfirmCleanup = async () => {
    if (!cleanupTarget) return;
    try {
      const result = await invokeSettingsClearStorageDir(cleanupTarget);
      setLastCleanup(result);
      await loadStorageInfo();
      toastManager.add({
        title: t('storage.cleanupDone', {
          count: result.removedFiles,
          size: formatFileSize(result.freedBytes, formattingLocale, {
            standard: fileSizeStandard,
          }),
        }),
        type: 'success',
      });
    } catch {
      toastManager.add({
        title: t('storage.cleanupFailed'),
        type: 'error',
      });
    }
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel
        actions={
          desktopRuntime ? (
            <Button
              loading={loading}
              onClick={() => void loadStorageInfo()}
              size="xs"
              variant="outline"
            >
              <RefreshCw className="size-3.5" />
              {t('storage.refresh')}
            </Button>
          ) : undefined
        }
        title={
          <span className="inline-flex items-center gap-2">
            <HardDrive className="size-4 text-primary" />
            <span>{t('items.storage.directories.title')}</span>
          </span>
        }
      >
        {!desktopRuntime ? (
          <Alert variant="info">
            <Info aria-hidden="true" />
            <AlertTitle>{t('storage.browserNoticeTitle')}</AlertTitle>
            <AlertDescription>{t('storage.browserNoticeDesc')}</AlertDescription>
          </Alert>
        ) : (
          <div
            className={
              highlightedId === 'setting-storage-directories'
                ? 'space-y-3 rounded-md ring-2 ring-(--dt-focus-ring) p-1'
                : 'space-y-3'
            }
            id="setting-storage-directories"
          >
            {storageInfo ? (
              <div className="rounded-md border border-border/70 bg-(--dt-surface-subtle) px-3 py-2 text-(--dt-font-size-caption)">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{t('storage.settingsFile')}</span>
                  <span className="dt-tabular font-mono text-muted-foreground">
                    {formatFileSize(storageInfo.settingsFileBytes, formattingLocale, {
                      standard: fileSizeStandard,
                    })}
                  </span>
                </div>
                <p className="mt-1 truncate font-mono text-(--dt-font-size-xs) text-muted-foreground">
                  {storageInfo.settingsFilePath}
                </p>
              </div>
            ) : null}

            <div className="space-y-2">
              {storageInfo?.directories.map((dir) => (
                <div
                  className="flex flex-col gap-2 rounded-md border border-border/80 bg-(--dt-surface-base) p-3 sm:flex-row sm:items-center sm:justify-between"
                  key={dir.kind}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-(--dt-font-size-body) text-foreground">
                        {t(`storage.dirs.${dir.kind}`)}
                      </span>
                      <Badge className="dt-tabular font-mono" size="sm" variant="outline">
                        {dir.fileCount} ·{' '}
                        {formatFileSize(dir.bytes, formattingLocale, {
                          standard: fileSizeStandard,
                        })}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-(--dt-font-size-xs) text-muted-foreground">
                      {dir.path}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button onClick={() => void handleCopyPath(dir.path)} size="xs" variant="ghost">
                      <Copy className="size-3.5" />
                      {t('storage.copyPath')}
                    </Button>
                    <Button
                      onClick={() => void handleOpenDir(dir.kind)}
                      size="xs"
                      variant="outline"
                    >
                      <FolderOpen className="size-3.5" />
                      {t('storage.openDir')}
                    </Button>
                    {dir.kind === 'cache' || dir.kind === 'logs' ? (
                      <Button
                        disabled={!dir.exists || dir.fileCount === 0}
                        onClick={() => setCleanupTarget(dir.kind)}
                        size="xs"
                        variant="outline"
                      >
                        <Trash2 className="size-3.5 text-destructive" />
                        {t('storage.clean')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {lastCleanup ? (
              <p className="dt-tabular text-(--dt-font-size-caption) text-muted-foreground">
                {t('storage.cleanupDone', {
                  count: lastCleanup.removedFiles,
                  size: formatFileSize(lastCleanup.freedBytes, formattingLocale, {
                    standard: fileSizeStandard,
                  }),
                })}
              </p>
            ) : null}
          </div>
        )}
      </Panel>

      <DangerDialog
        confirmLabel={t('storage.clean')}
        description={t('storage.cleanConfirmDesc', {
          target: cleanupTarget ? t(`storage.dirs.${cleanupTarget}`) : '',
        })}
        onConfirm={handleConfirmCleanup}
        onOpenChange={(open) => {
          if (!open) setCleanupTarget(null);
        }}
        open={cleanupTarget !== null}
        title={t('storage.cleanConfirmTitle')}
      />
    </div>
  );
}

export function ModuleSettingsPanel(): ReactElement {
  const { t } = useTranslation('settingsCenter');
  const contributions = getRegisteredModuleContributions();
  const moduleSettingsMap = useSettingsStore((s) => s.moduleSettings);
  const updateModuleConfig = useSettingsStore((s) => s.updateModuleConfig);

  return (
    <div className="space-y-(--dt-space-section)">
      <Alert variant="info">
        <Puzzle aria-hidden="true" />
        <AlertTitle>{t('modules.registryTitle')}</AlertTitle>
        <AlertDescription>{t('modules.registryDesc')}</AlertDescription>
      </Alert>

      {contributions
        .filter((item) => item.implemented && item.settings.length > 0)
        .map((item) => {
          const currentMap =
            moduleSettingsMap[item.moduleId] && typeof moduleSettingsMap[item.moduleId] === 'object'
              ? (moduleSettingsMap[item.moduleId] as Record<string, unknown>)
              : {};

          const patchField = (settingKey: string, value: unknown) => {
            const fieldName = settingKey.startsWith(`${item.moduleId}.`)
              ? settingKey.slice(item.moduleId.length + 1)
              : settingKey;
            void updateModuleConfig(item.moduleId, {
              ...currentMap,
              [fieldName]: value,
            });
          };

          return (
            <SettingSection
              description={translateDynamicKey(item.descriptionKey)}
              key={`active-${item.moduleId}`}
              title={translateDynamicKey(item.titleKey)}
            >
              {item.settings.map((desc) => {
                const fieldName = desc.key.startsWith(`${item.moduleId}.`)
                  ? desc.key.slice(item.moduleId.length + 1)
                  : desc.key;
                const currentValue =
                  currentMap[fieldName] !== undefined ? currentMap[fieldName] : desc.defaultValue;
                const isModified = currentValue !== desc.defaultValue;

                return (
                  <SettingRow
                    description={translateDynamicKey(desc.descriptionKey)}
                    id={`setting-${item.moduleId}-${fieldName}`}
                    key={desc.key}
                    modified={isModified}
                    onReset={() => patchField(desc.key, desc.defaultValue)}
                    title={translateDynamicKey(desc.titleKey)}
                  >
                    {desc.valueType === 'boolean' ? (
                      <Switch
                        checked={Boolean(currentValue)}
                        onCheckedChange={(checked) => patchField(desc.key, checked)}
                      />
                    ) : desc.valueType === 'enum' && desc.options ? (
                      <Select
                        onValueChange={(val) => {
                          if (!val) return;
                          const matched = desc.options?.find((opt) => String(opt.value) === val);
                          patchField(desc.key, matched ? matched.value : val);
                        }}
                        value={String(currentValue)}
                      >
                        <SelectTrigger className="w-44" size="sm">
                          <SelectValue>
                            {(() => {
                              const matched = desc.options?.find(
                                (opt) => String(opt.value) === String(currentValue),
                              );
                              return matched
                                ? translateDynamicKey(matched.labelKey)
                                : String(currentValue);
                            })()}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectPopup>
                          {desc.options.map((opt) => (
                            <SelectItem key={String(opt.value)} value={String(opt.value)}>
                              {translateDynamicKey(opt.labelKey)}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    ) : null}
                  </SettingRow>
                );
              })}
            </SettingSection>
          );
        })}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {contributions.map((item) => (
          <Panel
            actions={
              <Badge size="sm" variant={item.implemented ? 'success' : 'outline'}>
                {item.implemented ? t('common.active') : item.targetTask}
              </Badge>
            }
            key={item.moduleId}
            title={translateDynamicKey(item.titleKey)}
          >
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {translateDynamicKey(item.descriptionKey)}
            </p>
            <p className="mt-2 font-mono text-(--dt-font-size-xs) text-muted-foreground">
              namespace: moduleSettings.{item.moduleId}
            </p>
          </Panel>
        ))}
      </div>
    </div>
  );
}

export function AdvancedSettingsPanel({
  highlightedId,
  onAfterGlobalResetOrImport,
}: {
  readonly highlightedId?: string;
  readonly onAfterGlobalResetOrImport: () => Promise<void>;
}): ReactElement {
  const { t } = useTranslation(['settingsCenter', 'common']);
  const developer = useSettingsStore((s) => s.developer);
  const schemaVersion = useSettingsStore((s) => s.schemaVersion);
  const migration = useSettingsStore((s) => s.migration);
  const updateDeveloper = useSettingsStore((s) => s.updateDeveloper);
  const resetCategory = useSettingsStore((s) => s.resetCategory);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importFileName, setImportFileName] = useState<string>('');
  const [importRawJson, setImportRawJson] = useState<string>('');
  const [importPreview, setImportPreview] = useState<ImportPreviewResultDto | null>(null);
  const [importMode, setImportMode] = useState<ImportApplyMode>('merge');
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const handleExport = async () => {
    try {
      const result = await exportSettingsToFile(
        t('settingsCenter:advanced.exportDialogTitle'),
        'desktop-tools-settings.json',
      );
      if (result.saved) {
        toastManager.add({
          title: t('settingsCenter:advanced.exportSuccess'),
          description: result.fileName,
          type: 'success',
        });
      }
    } catch {
      toastManager.add({
        title: t('settingsCenter:advanced.exportFailed'),
        type: 'error',
      });
    }
  };

  const handleOpenImportPicker = async () => {
    setImportError(null);
    if (isTauriRuntime()) {
      try {
        const picked = await pickImportSettingsFile(t('settingsCenter:advanced.importDialogTitle'));
        if (picked && picked.picked && picked.rawJson && picked.preview) {
          setImportFileName(picked.fileName ?? 'settings.json');
          setImportRawJson(picked.rawJson);
          setImportPreview(picked.preview);
          setImportDialogOpen(true);
        }
      } catch (err) {
        toastManager.add({
          title: t('settingsCenter:advanced.importInvalidTitle'),
          description: err instanceof Error ? err.message : String(err),
          type: 'error',
        });
      }
      return;
    }

    fileInputRef.current?.click();
  };

  const handleBrowserFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const preview = await previewImportBundleJson(text);
      setImportFileName(file.name);
      setImportRawJson(text);
      setImportPreview(preview);
      setImportError(null);
      setImportDialogOpen(true);
    } catch (err) {
      toastManager.add({
        title: t('settingsCenter:advanced.importInvalidTitle'),
        description: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!importRawJson) return;
    try {
      await applyImportBundleJson(importRawJson, importMode);
      await onAfterGlobalResetOrImport();
      setImportDialogOpen(false);
      toastManager.add({
        title: t('settingsCenter:advanced.importAppliedSuccess'),
        type: 'success',
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetAll = async () => {
    await resetCategory('all');
    if (!isTauriRuntime()) {
      await Promise.all([
        useThemeStore.getState().setThemeMode('system', { skipAnimation: true }),
        useLocaleStore.getState().setLanguageMode('system'),
        useDensityStore.getState().resetDensityMode(),
        useEffectsStore.getState().resetEffects(),
        useLayoutStore.getState().resetLayout(),
      ]);
    } else {
      await onAfterGlobalResetOrImport();
    }
    toastManager.add({
      title: t('settingsCenter:advanced.resetAllSuccess'),
      type: 'success',
    });
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <SettingSection
        description={t('settingsCenter:categoryDescriptions.advanced')}
        onResetSection={() => void resetCategory('developer')}
        resetLabel={t('settingsCenter:common.resetCategory')}
        title={t('settingsCenter:sections.advancedDiagnostics')}
      >
        <SettingRow
          description={t('settingsCenter:items.advanced.diagnosticLogLevel.desc')}
          highlighted={highlightedId === 'setting-advanced-diagnosticLogLevel'}
          id="setting-advanced-diagnosticLogLevel"
          modified={developer.diagnosticLogLevel !== DEFAULT_DEVELOPER_PREFS.diagnosticLogLevel}
          onReset={() =>
            void updateDeveloper({
              diagnosticLogLevel: DEFAULT_DEVELOPER_PREFS.diagnosticLogLevel,
            })
          }
          title={t('settingsCenter:items.advanced.diagnosticLogLevel.title')}
        >
          <Select
            onValueChange={(v) => {
              if (v) void updateDeveloper({ diagnosticLogLevel: v as DiagnosticLogLevel });
            }}
            value={developer.diagnosticLogLevel}
          >
            <SelectTrigger className="w-40" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="error">Error</SelectItem>
              <SelectItem value="warn">Warn</SelectItem>
              <SelectItem value="info">Info</SelectItem>
              <SelectItem value="debug">Debug</SelectItem>
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.advanced.importExport.desc')}
          highlighted={highlightedId === 'setting-advanced-importExport'}
          id="setting-advanced-importExport"
          title={t('settingsCenter:items.advanced.importExport.title')}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void handleExport()} size="sm" variant="outline">
              <Download className="size-3.5" />
              {t('settingsCenter:advanced.exportAction')}
            </Button>
            <Button onClick={() => void handleOpenImportPicker()} size="sm" variant="outline">
              <Upload className="size-3.5" />
              {t('settingsCenter:advanced.importAction')}
            </Button>
            <input
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleBrowserFileSelected(e)}
              ref={fileInputRef}
              type="file"
            />
          </div>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:advanced.schemaInfoDesc', {
            version: schemaVersion,
            fromVersion: migration.fromVersion,
          })}
          title={t('settingsCenter:advanced.schemaInfoTitle')}
        >
          <Badge className="font-mono" size="sm" variant="outline">
            schema v{schemaVersion} {migration.migrated ? '(migrated)' : ''}
          </Badge>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:advanced.resetAllDesc')}
          title={t('settingsCenter:advanced.resetAllTitle')}
        >
          <Button onClick={() => setConfirmResetAll(true)} size="sm" variant="destructive">
            <RotateCcw className="size-3.5" />
            {t('settingsCenter:advanced.resetAllAction')}
          </Button>
        </SettingRow>
      </SettingSection>

      {/* Import Validation & Preview Dialog */}
      <Dialog onOpenChange={setImportDialogOpen} open={importDialogOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>{t('settingsCenter:advanced.importPreviewTitle')}</DialogTitle>
            <DialogDescription>{importFileName}</DialogDescription>
          </DialogHeader>
          <DialogPanel className="space-y-3 text-(--dt-font-size-caption)">
            {importPreview ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <Badge size="sm" variant="success">
                    <CheckCircle2 className="size-3" />v{importPreview.formatVersion} ·{' '}
                    {importPreview.appVersion}
                  </Badge>
                  {importPreview.migratedFromVersion ? (
                    <Badge size="sm" variant="warning">
                      {t('settingsCenter:advanced.willMigrate', {
                        from: importPreview.migratedFromVersion,
                      })}
                    </Badge>
                  ) : null}
                </div>
                <div>
                  <p className="mb-1 font-medium text-foreground">
                    {t('settingsCenter:advanced.importCategories')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {importPreview.categories.map((cat) => (
                      <Badge className="font-mono" key={cat} size="sm" variant="outline">
                        {cat}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1 font-medium text-foreground">
                    {t('settingsCenter:advanced.importModeLabel')}
                  </p>
                  <Select
                    onValueChange={(v) => {
                      if (v === 'merge' || v === 'replace') setImportMode(v);
                    }}
                    value={importMode}
                  >
                    <SelectTrigger className="w-full" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="merge">
                        {t('settingsCenter:advanced.importModeMerge')}
                      </SelectItem>
                      <SelectItem value="replace">
                        {t('settingsCenter:advanced.importModeReplace')}
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </div>
                <p className="text-muted-foreground">
                  {t('settingsCenter:advanced.excludedSafetyNote')}
                </p>
              </>
            ) : null}
            {importError ? (
              <Alert variant="error">
                <AlertTitle>{t('settingsCenter:advanced.importInvalidTitle')}</AlertTitle>
                <AlertDescription>{importError}</AlertDescription>
              </Alert>
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {t('common:actions.cancel')}
            </DialogClose>
            <Button onClick={() => void handleConfirmImport()}>
              {t('common:actions.confirm')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <DangerDialog
        confirmLabel={t('settingsCenter:advanced.resetAllAction')}
        description={t('settingsCenter:advanced.resetAllConfirmDesc')}
        onConfirm={handleResetAll}
        onOpenChange={setConfirmResetAll}
        open={confirmResetAll}
        title={t('settingsCenter:advanced.resetAllConfirmTitle')}
      />
    </div>
  );
}

export function DeveloperSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation(['settingsCenter', 'navigation']);
  const navigate = useNavigate();
  const developer = useSettingsStore((s) => s.developer);
  const updateDeveloper = useSettingsStore((s) => s.updateDeveloper);
  const resetCategory = useSettingsStore((s) => s.resetCategory);

  return (
    <div className="space-y-(--dt-space-section)">
      <Alert variant="info">
        <Info aria-hidden="true" />
        <AlertTitle>{t('settingsCenter:developer.boundaryTitle')}</AlertTitle>
        <AlertDescription>{t('settingsCenter:developer.boundaryDesc')}</AlertDescription>
      </Alert>

      <SettingSection
        onResetSection={() => void resetCategory('developer')}
        resetLabel={t('settingsCenter:common.resetCategory')}
        title={t('settingsCenter:categories.developer')}
      >
        <SettingRow
          description={t('settingsCenter:items.developer.developerModeEnabled.desc')}
          highlighted={highlightedId === 'setting-developer-developerModeEnabled'}
          id="setting-developer-developerModeEnabled"
          modified={developer.developerModeEnabled !== DEFAULT_DEVELOPER_PREFS.developerModeEnabled}
          onReset={() =>
            void updateDeveloper({
              developerModeEnabled: DEFAULT_DEVELOPER_PREFS.developerModeEnabled,
            })
          }
          title={t('settingsCenter:items.developer.developerModeEnabled.title')}
        >
          <Switch
            checked={developer.developerModeEnabled}
            onCheckedChange={(v) => void updateDeveloper({ developerModeEnabled: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('navigation:descriptions.devtools')}
          title={t('navigation:routes.devtools')}
        >
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => navigate('/devtools')} size="sm" variant="default">
              <ExternalLink className="size-3.5" />
              {t('navigation:routes.devtools')}
            </Button>
          </div>
        </SettingRow>
      </SettingSection>
    </div>
  );
}

export function AboutSettingsPanel(): ReactElement {
  const { t } = useTranslation(['navigation', 'common', 'settingsCenter']);
  const monitors = useWindowStore((s) => s.monitors);
  const windows = useWindowStore((s) => s.windows);
  const nativeSupport = useWindowStore((s) => s.nativeMaterialSupport);
  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeInfoDto | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void invokeGetRuntimeInfo()
      .then(setRuntimeInfo)
      .catch(() => {
        // Ignore outside desktop runtime.
      });
  }, []);

  return (
    <div className="grid grid-cols-1 gap-(--dt-space-panel) lg:grid-cols-2">
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <span>{t('navigation:aboutPage.runtimeTitle')}</span>
          </span>
        }
      >
        <dl className="dt-tabular space-y-2 text-(--dt-font-size-caption)">
          <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
            <dt className="text-muted-foreground">{t('navigation:aboutPage.appName')}</dt>
            <dd className="font-mono text-foreground">
              {runtimeInfo?.appName ?? t('common:app.name')}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
            <dt className="text-muted-foreground">{t('navigation:aboutPage.appVersion')}</dt>
            <dd className="font-mono text-foreground">v{runtimeInfo?.appVersion ?? '0.1.0'}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
            <dt className="text-muted-foreground">{t('navigation:aboutPage.tauriVersion')}</dt>
            <dd className="font-mono text-foreground">{runtimeInfo?.tauriVersion ?? 'Tauri 2'}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
            <dt className="text-muted-foreground">{t('navigation:aboutPage.osArch')}</dt>
            <dd className="font-mono text-foreground">
              {runtimeInfo ? `${runtimeInfo.os} / ${runtimeInfo.arch}` : nativeSupport.osLabel}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{t('navigation:aboutPage.windowsBuild')}</dt>
            <dd className="font-mono text-foreground">{nativeSupport.windowsBuild}</dd>
          </div>
        </dl>
      </Panel>

      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <Monitor className="size-4 text-primary" />
            <span>{t('navigation:aboutPage.environmentTitle')}</span>
          </span>
        }
      >
        <dl className="dt-tabular space-y-2 text-(--dt-font-size-caption)">
          <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
            <dt className="text-muted-foreground">{t('navigation:aboutPage.monitorsCount')}</dt>
            <dd className="font-mono text-foreground">{monitors.length}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
            <dt className="text-muted-foreground">{t('navigation:aboutPage.openWindowsCount')}</dt>
            <dd className="font-mono text-foreground">{windows.length}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
            <dt className="text-muted-foreground">{t('navigation:aboutPage.nativeBackdrop')}</dt>
            <dd className="font-mono text-foreground">{nativeSupport.activeBackdrop}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{t('settingsCenter:about.updatePolicyLabel')}</dt>
            <dd className="font-mono text-muted-foreground">TASK-024</dd>
          </div>
        </dl>
      </Panel>
    </div>
  );
}
