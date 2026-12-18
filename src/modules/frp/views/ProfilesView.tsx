import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Copy,
  FileDown,
  FileUp,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Shield,
  Square,
  Star,
  Trash2,
} from 'lucide-react';
import { PropertyGrid } from '@/components/data-display';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { SearchInput } from '@/components/ui/input-extras';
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
import type { FrpcProfileDto, ProfileRunMode, ProfileStartupPolicy } from '@/shared/ipc';
import { CommittedInput } from '../components/CommittedInput';
import { ConnectionStatusBadge, ProcessStateBadge } from '../components/FrpStatusBadges';
import { ImportExportDialog } from '../components/ImportExportDialog';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpErrorMessage } from '../utils/frpFormatters';

function createEmptyProfile(): FrpcProfileDto {
  const now = Date.now();
  return {
    id: `prof_${now.toString(36)}`,
    name: `Profile ${new Date(now).toLocaleTimeString()}`,
    description: '',
    enabled: true,
    favorite: false,
    groupName: 'default',
    environment: 'dev',
    tags: [],
    serverId: null,
    standaloneServerAddr: '127.0.0.1',
    standaloneServerPort: 7000,
    standaloneAuthMethod: 'token',
    standaloneTokenCredId: null,
    standaloneTransport: null,
    versionId: null,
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
    proxies: [],
    visitors: [],
    unknownFields: {},
    rawSourceOverride: null,
    hasUnrepresentableSource: false,
    pendingRestart: false,
    configRevision: 1,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function ProfilesView(): ReactElement {
  const { t } = useTranslation('frp');
  const profiles = useFrpStore((s) => s.profiles);
  const servers = useFrpStore((s) => s.servers);
  const versions = useFrpStore((s) => s.versions);
  const runtimes = useFrpStore((s) => s.runtimes);
  const serviceStatuses = useFrpStore((s) => s.serviceStatuses);
  const selectedProfileId = useFrpStore((s) => s.selectedProfileId);
  const lastBatchResults = useFrpStore((s) => s.lastBatchResults);

  const setSelectedProfileId = useFrpStore((s) => s.setSelectedProfileId);
  const saveProfile = useFrpStore((s) => s.saveProfile);
  const deleteProfile = useFrpStore((s) => s.deleteProfile);
  const startProfile = useFrpStore((s) => s.startProfile);
  const stopProfile = useFrpStore((s) => s.stopProfile);
  const restartProfile = useFrpStore((s) => s.restartProfile);
  const reloadProfile = useFrpStore((s) => s.reloadProfile);
  const batchProfileAction = useFrpStore((s) => s.batchProfileAction);
  const serviceAction = useFrpStore((s) => s.serviceAction);
  const refreshServiceStatus = useFrpStore((s) => s.refreshServiceStatus);

  const [query, setQuery] = useState('');
  const [envFilter, setEnvFilter] = useState<string>('all');
  const [checkedIds, setCheckedIds] = useState<readonly string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<FrpcProfileDto | null>(null);
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [importExportMode, setImportExportMode] = useState<'import' | 'export'>('import');
  const [serviceBusy, setServiceBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return profiles.filter((p) => {
      if (envFilter !== 'all' && p.environment !== envFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.groupName.toLowerCase().includes(q) ||
        p.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [profiles, query, envFilter]);

  const selected = profiles.find((p) => p.id === selectedProfileId) ?? filtered[0] ?? null;
  const selectedRuntime = selected ? runtimes.find((r) => r.profileId === selected.id) : undefined;
  const selectedService = selected
    ? serviceStatuses.find((s) => s.serviceId === selected.id)
    : undefined;

  const isRunning =
    selectedRuntime?.processState === 'running' || selectedRuntime?.processState === 'starting';

  const handleToggleCheck = (id: string, checked: boolean) => {
    setCheckedIds((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-60">
            <SearchInput
              value={query}
              onValueChange={setQuery}
              placeholder={t('profiles.searchPlaceholder')}
            />
          </div>
          <Select value={envFilter} onValueChange={(v) => setEnvFilter(v ?? 'all')}>
            <SelectTrigger className="w-36">
              <SelectValue>{envFilter === 'all' ? t('profiles.allEnvs') : envFilter}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="all">{t('profiles.allEnvs')}</SelectItem>
              <SelectItem value="dev">dev</SelectItem>
              <SelectItem value="test">test</SelectItem>
              <SelectItem value="prod">prod</SelectItem>
              <SelectItem value="home">home</SelectItem>
              <SelectItem value="nas">nas</SelectItem>
            </SelectPopup>
          </Select>

          {checkedIds.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <Button
                size="xs"
                variant="outline"
                onClick={() => void batchProfileAction(checkedIds, 'start')}
              >
                <Play className="size-3" />
                {t('profiles.batch.start', { count: checkedIds.length })}
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => void batchProfileAction(checkedIds, 'stop')}
              >
                <Square className="size-3" />
                {t('profiles.batch.stop')}
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => void batchProfileAction(checkedIds, 'restart')}
              >
                <RotateCw className="size-3" />
                {t('profiles.batch.restart')}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setImportExportMode('import');
              setImportExportOpen(true);
            }}
          >
            <FileUp className="size-3.5" />
            {t('profiles.actions.import')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!selected}
            onClick={() => {
              setImportExportMode('export');
              setImportExportOpen(true);
            }}
          >
            <FileDown className="size-3.5" />
            {t('profiles.actions.export')}
          </Button>
          <Button
            size="sm"
            onClick={async () => {
              try {
                const draft = createEmptyProfile();
                const saved = await saveProfile(draft, 'Created new profile');
                setSelectedProfileId(saved.id);
              } catch (err) {
                toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
              }
            }}
          >
            <Plus className="size-3.5" />
            {t('profiles.actions.create')}
          </Button>
        </div>
      </div>

      {lastBatchResults && lastBatchResults.length > 0 ? (
        <Alert variant={lastBatchResults.every((r) => r.ok) ? 'success' : 'warning'}>
          <AlertDescription className="text-xs">
            {lastBatchResults
              .map(
                (r) => `${r.profileName}: ${r.ok ? 'OK' : (r.errorMessage ?? t('states.failed'))}`,
              )
              .join(' · ')}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Panel title={t('profiles.listTitle')} className="lg:col-span-5" flush>
          <div className="divide-y divide-[var(--dt-border-subtle)] px-3 py-2">
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--dt-text-muted)]">
                {t('profiles.empty')}
              </div>
            ) : (
              filtered.map((prof) => {
                const rt = runtimes.find((r) => r.profileId === prof.id);
                const isSel = selected?.id === prof.id;
                const isChecked = checkedIds.includes(prof.id);
                return (
                  <div
                    key={prof.id}
                    className={`flex items-start gap-2.5 rounded-[var(--dt-radius-md)] px-2.5 py-2.5 transition ${
                      isSel ? 'bg-[var(--dt-brand-primary-soft)]' : 'hover:bg-[var(--dt-bg-subtle)]'
                    }`}
                  >
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={(chk) => handleToggleCheck(prof.id, Boolean(chk))}
                      className="mt-1"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedProfileId(prof.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {prof.favorite ? (
                          <Star className="size-3 fill-amber-400 text-amber-500" />
                        ) : null}
                        <span className="truncate text-xs font-semibold text-[var(--dt-text-primary)]">
                          {prof.name}
                        </span>
                        <Badge
                          variant={prof.environment === 'prod' ? 'warning' : 'outline'}
                          className="text-[10px]"
                        >
                          {prof.environment}
                        </Badge>
                        {prof.pendingRestart ? (
                          <Badge variant="warning" className="text-[10px]">
                            {t('profiles.pendingRestart')}
                          </Badge>
                        ) : null}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {rt ? <ProcessStateBadge state={rt.processState} /> : null}
                        {rt ? <ConnectionStatusBadge state={rt.connectionState} /> : null}
                        <Badge variant="secondary" className="text-[10px]">
                          {t(`profiles.runModes.${prof.runMode}`)}
                        </Badge>
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </Panel>

        <Panel className="lg:col-span-7">
          {selected ? (
            <div className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dt-border-subtle)] pb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold">{selected.name}</h3>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    onClick={() =>
                      void saveProfile(
                        { ...selected, favorite: !selected.favorite },
                        'Toggle favorite',
                      )
                    }
                    aria-label={t('profiles.actions.toggleFavorite')}
                  >
                    <Star
                      className={`size-3.5 ${selected.favorite ? 'fill-amber-400 text-amber-500' : ''}`}
                    />
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {selected.runMode !== 'windowsService' ? (
                    <>
                      {isRunning ? (
                        <>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => void stopProfile(selected.id)}
                          >
                            <Square className="size-3" />
                            {t('profiles.actions.stop')}
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => void restartProfile(selected.id)}
                          >
                            <RotateCw className="size-3" />
                            {t('profiles.actions.restart')}
                          </Button>
                          {selected.enableAdminApi ? (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={async () => {
                                try {
                                  await reloadProfile(selected.id);
                                  toastManager.add({
                                    title: t('profiles.reloadedToast'),
                                    type: 'success',
                                  });
                                } catch (err) {
                                  toastManager.add({
                                    title: formatFrpErrorMessage(err),
                                    type: 'error',
                                  });
                                }
                              }}
                            >
                              <RefreshCw className="size-3" />
                              {t('profiles.actions.hotReload')}
                            </Button>
                          ) : null}
                        </>
                      ) : (
                        <Button
                          size="xs"
                          onClick={async () => {
                            try {
                              await startProfile(selected.id);
                            } catch (err) {
                              toastManager.add({
                                title: formatFrpErrorMessage(err),
                                type: 'error',
                              });
                            }
                          }}
                        >
                          <Play className="size-3" />
                          {t('profiles.actions.start')}
                        </Button>
                      )}
                    </>
                  ) : null}

                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      const now = Date.now();
                      void saveProfile(
                        {
                          ...selected,
                          id: `prof_${now.toString(36)}`,
                          name: `${selected.name} (Copy)`,
                          createdAtMs: now,
                          updatedAtMs: now,
                        },
                        'Duplicated profile',
                      );
                    }}
                  >
                    <Copy className="size-3" />
                    {t('actions.duplicate')}
                  </Button>

                  <Button
                    size="xs"
                    variant="destructive-outline"
                    onClick={() => setDeleteTarget(selected)}
                  >
                    <Trash2 className="size-3" />
                    {t('actions.delete')}
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">{t('profiles.fields.name')}</Label>
                  <CommittedInput
                    entityKey={selected.id}
                    value={selected.name}
                    allowEmpty={false}
                    onCommit={(name) => saveProfile({ ...selected, name }, 'Rename profile')}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('profiles.fields.environment')}</Label>
                  <Select
                    value={selected.environment}
                    onValueChange={(v) =>
                      void saveProfile(
                        { ...selected, environment: v ?? 'dev' },
                        'Update environment',
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue>{selected.environment}</SelectValue>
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
                  <Label className="text-xs">{t('profiles.fields.server')}</Label>
                  <Select
                    value={selected.serverId ?? '__standalone__'}
                    onValueChange={(v) =>
                      void saveProfile(
                        { ...selected, serverId: v === '__standalone__' ? null : v },
                        'Update linked server',
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue>
                        {servers.find((s) => s.id === selected.serverId)?.name ??
                          t('profiles.standaloneServer')}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="__standalone__">
                        {t('profiles.standaloneServer')}
                      </SelectItem>
                      {servers.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} ({s.serverAddr}:{s.serverPort})
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('profiles.fields.version')}</Label>
                  <Select
                    value={selected.versionId ?? '__default__'}
                    onValueChange={(v) =>
                      void saveProfile(
                        { ...selected, versionId: v === '__default__' ? null : v },
                        'Change pinned FRPC version',
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue>
                        {versions.find((v) => v.id === selected.versionId)?.version ??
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
                    value={selected.runMode}
                    onValueChange={(v) =>
                      void saveProfile(
                        { ...selected, runMode: v as ProfileRunMode },
                        'Update run mode',
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue>{t(`profiles.runModes.${selected.runMode}`)}</SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="managedProcess">
                        {t('profiles.runModes.managedProcess')}
                      </SelectItem>
                      <SelectItem value="background">
                        {t('profiles.runModes.background')}
                      </SelectItem>
                      <SelectItem value="windowsService">
                        {t('profiles.runModes.windowsService')}
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('profiles.fields.startupPolicy')}</Label>
                  <Select
                    value={selected.startupPolicy}
                    onValueChange={(v) =>
                      void saveProfile(
                        { ...selected, startupPolicy: v as ProfileStartupPolicy },
                        'Update startup policy',
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue>
                        {t(`profiles.startupPolicies.${selected.startupPolicy}`)}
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
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] px-3 py-2 text-xs">
                  <span>{t('profiles.fields.enableAdminApi')}</span>
                  <Switch
                    checked={selected.enableAdminApi}
                    onCheckedChange={(enableAdminApi) =>
                      void saveProfile({ ...selected, enableAdminApi }, 'Toggle Admin API')
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] px-3 py-2 text-xs">
                  <span>{t('profiles.fields.autoRestartOnCrash')}</span>
                  <Switch
                    checked={selected.reconnectPolicy.autoRestartOnCrash}
                    onCheckedChange={(autoRestartOnCrash) =>
                      void saveProfile(
                        {
                          ...selected,
                          reconnectPolicy: { ...selected.reconnectPolicy, autoRestartOnCrash },
                        },
                        'Toggle crash auto-restart',
                      )
                    }
                  />
                </label>
              </div>

              {selected.runMode === 'windowsService' ? (
                <div className="space-y-2.5 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Shield className="size-4 text-[var(--dt-brand-primary)]" />
                      <span>{t('services.title')}</span>
                    </div>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => void refreshServiceStatus(selected.id)}
                    >
                      <RefreshCw className="size-3" />
                      {translateDynamicKey('common:actions.refresh')}
                    </Button>
                  </div>

                  <p className="text-[11px] text-[var(--dt-text-muted)]">
                    {t('services.securityBoundaryNote')}
                  </p>

                  {selectedService ? (
                    <PropertyGrid
                      rows={[
                        {
                          id: 'svcName',
                          label: t('services.serviceName'),
                          value: selectedService.serviceName,
                          copyValue: selectedService.serviceName,
                          mono: true,
                        },
                        {
                          id: 'svcState',
                          label: t('services.state'),
                          value: selectedService.installed
                            ? `${selectedService.state} (${selectedService.startType})`
                            : t('services.notInstalled'),
                        },
                        {
                          id: 'svcAccount',
                          label: t('services.account'),
                          value: selectedService.accountName ?? 'NT AUTHORITY\\LocalService',
                        },
                        {
                          id: 'svcDir',
                          label: t('services.protectedDir'),
                          value: selectedService.serviceDir,
                          copyValue: selectedService.serviceDir,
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
                          await serviceAction(selected.id, 'install', 'auto');
                          toastManager.add({
                            title: t('services.installedToast'),
                            type: 'success',
                          });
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
                      disabled={serviceBusy || !selectedService?.installed}
                      onClick={() => void serviceAction(selected.id, 'start')}
                    >
                      {t('services.actions.start')}
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={serviceBusy || !selectedService?.installed}
                      onClick={() => void serviceAction(selected.id, 'stop')}
                    >
                      {t('services.actions.stop')}
                    </Button>
                    <Button
                      size="xs"
                      variant="destructive-outline"
                      disabled={serviceBusy || !selectedService?.installed}
                      onClick={() => void serviceAction(selected.id, 'uninstall')}
                    >
                      {t('services.actions.uninstall')}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-[var(--dt-text-muted)]">
              {t('profiles.selectPrompt')}
            </div>
          )}
        </Panel>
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

      <ImportExportDialog
        open={importExportOpen}
        onOpenChange={setImportExportOpen}
        initialMode={importExportMode}
        activeProfileId={selected?.id ?? null}
      />
    </div>
  );
}
