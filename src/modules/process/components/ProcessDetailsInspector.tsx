'use client';

import {
  AlertTriangle,
  BookmarkPlus,
  FolderOpen,
  GitFork,
  PowerOff,
  ShieldAlert,
  ShieldCheck,
  Skull,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { PropertyGrid, type PropertyGridRow } from '@/components/data-display';
import { InspectorPanel } from '@/components/desktop';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/button-extras';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { formatNumber } from '@/i18n/formatters';
import { translateDynamicKey } from '@/i18n';
import type { ProcessDetailsDto } from '@/shared/ipc';
import type { CpuDisplayMode, MemoryUnitMode } from '../types/processTypes';
import {
  availabilityToTranslationKey,
  formatCpuPercent,
  formatFiletime100ns,
  formatMemoryBytes,
  formatProcessUptime,
  hasPotentialSecretInCmdline,
} from '../utils/processFormatters';
import { PortStatusBadge, ProcessIconBadge, ProcessStatusBadge } from './ProcessBadges';

export interface ProcessDetailsInspectorProps {
  readonly details: ProcessDetailsDto | null;
  readonly loading: boolean;
  readonly iconDataUrl?: string | null;
  readonly cpuMode: CpuDisplayMode;
  readonly memoryUnit: MemoryUnitMode;
  readonly onClose: () => void;
  readonly onSelectPid: (pid: number) => void;
  readonly onLocateInTree: (pid: number) => void;
  readonly onOpenLocation: (exePath: string) => void;
  readonly onAddWatchlist: (details: ProcessDetailsDto) => void;
  readonly onRequestGracefulClose: (details: ProcessDetailsDto) => void;
  readonly onRequestTerminate: (details: ProcessDetailsDto) => void;
  readonly onRequestTerminateTree: (details: ProcessDetailsDto) => void;
}

export function ProcessDetailsInspector({
  details,
  loading,
  iconDataUrl,
  cpuMode,
  memoryUnit,
  onClose,
  onSelectPid,
  onLocateInTree,
  onOpenLocation,
  onAddWatchlist,
  onRequestGracefulClose,
  onRequestTerminate,
  onRequestTerminateTree,
}: ProcessDetailsInspectorProps): ReactElement {
  const { t, i18n } = useTranslation(['process', 'common']);
  const [revealCmdline, setRevealCmdline] = useState(false);

  const locale = i18n.language;
  const summary = details?.summary ?? null;

  const status: 'empty' | 'loading' | 'error' | 'ready' = !details
    ? loading
      ? 'loading'
      : 'empty'
    : 'ready';

  const cmdlineSensitive = hasPotentialSecretInCmdline(details?.commandLine);

  const overviewRows: PropertyGridRow[] = details
    ? [
        {
          id: 'pid',
          label: 'PID',
          value: String(details.pid),
          copyValue: String(details.pid),
          mono: true,
        },
        {
          id: 'ppid',
          label: t('process:fields.parentPid'),
          value: summary ? String(summary.parentPid) : '—',
          mono: true,
        },
        {
          id: 'user',
          label: t('process:fields.user'),
          value: summary?.userName ?? '—',
          availability: summary?.userStatus ?? 'unavailable',
          availabilityLabel: summary
            ? translateDynamicKey(availabilityToTranslationKey(summary.userStatus))
            : undefined,
        },
        {
          id: 'session',
          label: t('process:fields.sessionId'),
          value:
            summary?.sessionId !== null && summary?.sessionId !== undefined
              ? String(summary.sessionId)
              : '—',
          mono: true,
        },
        {
          id: 'arch',
          label: t('process:fields.arch'),
          value: summary?.arch ?? '—',
          mono: true,
        },
        {
          id: 'created',
          label: t('process:fields.createdAt'),
          value: formatFiletime100ns(details.creationTime100ns, locale),
          mono: true,
        },
        {
          id: 'uptime',
          label: t('process:fields.uptime'),
          value: formatProcessUptime(summary?.uptimeMs, locale),
          mono: true,
        },
        {
          id: 'elevated',
          label: t('process:fields.elevated'),
          value:
            details.isElevated === null
              ? '—'
              : details.isElevated
                ? t('process:values.yes')
                : t('process:values.no'),
          availability: details.isElevated === null ? 'permissionDenied' : 'available',
          availabilityLabel:
            details.isElevated === null
              ? translateDynamicKey(availabilityToTranslationKey('permissionDenied'))
              : undefined,
        },
      ]
    : [];

  const resourceRows: PropertyGridRow[] =
    details && summary
      ? [
          {
            id: 'cpu',
            label:
              cpuMode === 'singleCore'
                ? t('process:fields.cpuSingleCore')
                : t('process:fields.cpuTotal'),
            value: formatCpuPercent(summary, cpuMode, locale),
            availability: summary.cpuStatus,
            availabilityLabel: translateDynamicKey(availabilityToTranslationKey(summary.cpuStatus)),
            mono: true,
          },
          {
            id: 'workingSet',
            label: t('process:fields.workingSet'),
            value: formatMemoryBytes(summary.workingSetBytes, memoryUnit, locale),
            availability: summary.memoryStatus,
            availabilityLabel: translateDynamicKey(
              availabilityToTranslationKey(summary.memoryStatus),
            ),
            mono: true,
          },
          {
            id: 'privateBytes',
            label: t('process:fields.privateBytes'),
            value: formatMemoryBytes(summary.privateBytes, memoryUnit, locale),
            availability: summary.memoryStatus,
            mono: true,
          },
          {
            id: 'threads',
            label: t('process:fields.threads'),
            value: formatNumber(summary.threadCount, locale),
            mono: true,
          },
          {
            id: 'handles',
            label: t('process:fields.handles'),
            value: summary.handleCount !== null ? formatNumber(summary.handleCount, locale) : '—',
            availability: summary.handleCount === null ? 'unavailable' : 'available',
            mono: true,
          },
          {
            id: 'ioRead',
            label: t('process:fields.ioRead'),
            value: formatMemoryBytes(summary.ioReadBytes, memoryUnit, locale),
            availability: summary.ioReadBytes === null ? 'unavailable' : 'available',
            mono: true,
          },
          {
            id: 'ioWrite',
            label: t('process:fields.ioWrite'),
            value: formatMemoryBytes(summary.ioWriteBytes, memoryUnit, locale),
            availability: summary.ioWriteBytes === null ? 'unavailable' : 'available',
            mono: true,
          },
        ]
      : [];

  const exeRows: PropertyGridRow[] = details
    ? [
        {
          id: 'exePath',
          label: t('process:fields.exePath'),
          value: details.exePath ?? '—',
          copyValue: details.exePath ?? undefined,
          availability: details.exePath ? 'available' : (summary?.exePathStatus ?? 'unavailable'),
          availabilityLabel: summary
            ? translateDynamicKey(availabilityToTranslationKey(summary.exePathStatus))
            : undefined,
          mono: true,
        },
        {
          id: 'description',
          label: t('process:fields.fileDescription'),
          value: details.fileDescription ?? '—',
        },
        {
          id: 'version',
          label: t('process:fields.fileVersion'),
          value: details.fileVersion ?? '—',
          mono: true,
        },
        {
          id: 'product',
          label: t('process:fields.productName'),
          value: details.productName ?? '—',
        },
        {
          id: 'company',
          label: t('process:fields.companyName'),
          value: details.companyName ?? '—',
        },
        {
          id: 'signature',
          label: t('process:fields.signatureStatus'),
          value: (
            <Badge
              size="sm"
              variant={
                details.signatureStatus === 'verified'
                  ? 'success'
                  : details.signatureStatus === 'untrusted'
                    ? 'error'
                    : 'outline'
              }
            >
              {details.signatureStatus === 'verified' ? (
                <ShieldCheck className="size-3" aria-hidden="true" />
              ) : null}
              {t(`process:signature.${details.signatureStatus}`)}
            </Badge>
          ),
        },
      ]
    : [];

  return (
    <InspectorPanel
      title={t('process:inspector.title')}
      selectedLabel={summary ? `${summary.name} (${summary.pid})` : undefined}
      status={status}
      onClose={onClose}
    >
      {details ? (
        <div className="space-y-3">
          {/* Header summary */}
          <div className="flex items-start gap-2.5 rounded-(--dt-radius-md) border border-(--dt-border-subtle) bg-(--dt-surface-subtle) p-2.5">
            <ProcessIconBadge
              iconDataUrl={iconDataUrl}
              alt={summary?.name ?? String(details.pid)}
              size="md"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate font-semibold text-sm text-foreground">
                  {summary?.name ?? `PID ${details.pid}`}
                </span>
                {!details.exists ? (
                  <Badge size="sm" variant="error">
                    {t('process:availability.exited')}
                  </Badge>
                ) : summary ? (
                  <ProcessStatusBadge
                    accessLevel={summary.accessLevel}
                    isCriticalBlocked={summary.isCriticalBlocked}
                    isSelf={summary.isSelf}
                  />
                ) : null}
              </div>
              {summary?.devServiceHint ? (
                <Badge size="sm" variant="info">
                  {summary.devServiceHint}
                </Badge>
              ) : null}
            </div>
          </div>

          {!details.exists ? (
            <Alert variant="warning">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <AlertTitle>{t('process:inspector.exitedBannerTitle')}</AlertTitle>
              <AlertDescription>{t('process:inspector.exitedBannerDesc')}</AlertDescription>
            </Alert>
          ) : null}

          <Tabs defaultValue="overview">
            <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
              <TabsTab value="overview">{t('process:inspector.tabs.overview')}</TabsTab>
              <TabsTab value="network">
                {`${t('process:inspector.tabs.network')} (${details.endpoints.length})`}
              </TabsTab>
              <TabsTab value="relations">
                {`${t('process:inspector.tabs.relations')} (${details.children.length + details.services.length})`}
              </TabsTab>
              <TabsTab value="executable">{t('process:inspector.tabs.executable')}</TabsTab>
            </TabsList>

            <TabsPanel value="overview" className="space-y-3 pt-2">
              <PropertyGrid rows={overviewRows} />
              <PropertyGrid rows={resourceRows} />

              <div className="space-y-1.5 rounded-(--dt-radius-md) border border-(--dt-border-subtle) p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">
                    {t('process:fields.commandLine')}
                  </span>
                  <div className="flex items-center gap-1">
                    {cmdlineSensitive ? (
                      <Badge size="sm" variant="warning">
                        <ShieldAlert className="size-3" aria-hidden="true" />
                        {t('process:inspector.sensitiveCmdline')}
                      </Badge>
                    ) : null}
                    {details.commandLine && cmdlineSensitive ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setRevealCmdline((prev) => !prev)}
                      >
                        {revealCmdline ? t('process:actions.hide') : t('process:actions.reveal')}
                      </Button>
                    ) : null}
                    {details.commandLine ? (
                      <CopyButton value={details.commandLine} size="icon-xs" />
                    ) : null}
                  </div>
                </div>
                <div className="rounded bg-muted/40 p-2 font-mono text-[11px] break-all text-muted-foreground">
                  {details.commandLineStatus !== 'available'
                    ? translateDynamicKey(availabilityToTranslationKey(details.commandLineStatus))
                    : cmdlineSensitive && !revealCmdline
                      ? t('process:inspector.maskedCmdline')
                      : details.commandLine}
                </div>
              </div>
            </TabsPanel>

            <TabsPanel value="network" className="space-y-2 pt-2">
              {details.endpoints.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('process:inspector.noEndpoints')}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {details.endpoints.map((ep) => (
                    <div
                      key={ep.id}
                      className="space-y-1 rounded-(--dt-radius-md) border border-(--dt-border-subtle) p-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-foreground">
                          {`${ep.localAddr}:${ep.localPort}`}
                          {ep.remoteAddr ? ` -> ${ep.remoteAddr}:${ep.remotePort ?? 0}` : ''}
                        </span>
                      </div>
                      <PortStatusBadge
                        protocol={ep.protocol}
                        bindScope={ep.bindScope}
                        tcpState={ep.tcpState}
                      />
                    </div>
                  ))}
                </div>
              )}
            </TabsPanel>

            <TabsPanel value="relations" className="space-y-2.5 pt-2 text-xs">
              <div className="space-y-1">
                <div className="font-medium text-muted-foreground">
                  {t('process:inspector.parentProcess')}
                </div>
                {details.parentSummary ? (
                  <Button
                    size="xs"
                    variant="outline"
                    className="w-full justify-between"
                    onClick={() => onSelectPid(details.parentSummary!.pid)}
                  >
                    <span className="truncate">{details.parentSummary.name}</span>
                    <span className="font-mono">{`PID ${details.parentSummary.pid}`}</span>
                  </Button>
                ) : (
                  <span className="text-muted-foreground">{t('process:inspector.noParent')}</span>
                )}
              </div>

              <div className="space-y-1">
                <div className="font-medium text-muted-foreground">
                  {t('process:inspector.childProcesses', { count: details.children.length })}
                </div>
                {details.children.length === 0 ? (
                  <span className="text-muted-foreground">{t('process:inspector.noChildren')}</span>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {details.children.map((child) => (
                      <Button
                        key={child.pid}
                        size="xs"
                        variant="ghost"
                        className="w-full justify-between"
                        onClick={() => onSelectPid(child.pid)}
                      >
                        <span className="truncate">{child.name}</span>
                        <span className="font-mono">{`PID ${child.pid}`}</span>
                      </Button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="font-medium text-muted-foreground">
                  {t('process:inspector.linkedServices', { count: details.services.length })}
                </div>
                {details.services.length === 0 ? (
                  <span className="text-muted-foreground">{t('process:inspector.noServices')}</span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {details.services.map((svc) => (
                      <Badge key={svc.serviceName} size="sm" variant="outline">
                        {`${svc.displayName} (${svc.serviceName})`}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </TabsPanel>

            <TabsPanel value="executable" className="space-y-2 pt-2">
              <PropertyGrid rows={exeRows} />
              <p className="text-[11px] text-muted-foreground">
                {t('process:inspector.signatureDisclaimer')}
              </p>
            </TabsPanel>
          </Tabs>

          {/* Actions footer */}
          <div className="space-y-1.5 border-t border-(--dt-border-subtle) pt-2.5">
            <div className="flex flex-wrap gap-1.5">
              {details.exePath ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => onOpenLocation(details.exePath!)}
                >
                  <FolderOpen className="size-3.5" aria-hidden="true" />
                  {t('process:actions.openLocation')}
                </Button>
              ) : null}
              <Button size="xs" variant="outline" onClick={() => onLocateInTree(details.pid)}>
                <GitFork className="size-3.5" aria-hidden="true" />
                {t('process:actions.locateInTree')}
              </Button>
              <Button size="xs" variant="outline" onClick={() => onAddWatchlist(details)}>
                <BookmarkPlus className="size-3.5" aria-hidden="true" />
                {t('process:actions.addWatchlist')}
              </Button>
            </div>

            {details.exists ? (
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  disabled={!details.safety.canRequestClose}
                  onClick={() => onRequestGracefulClose(details)}
                >
                  <PowerOff className="size-3.5" aria-hidden="true" />
                  {t('process:actions.requestClose')}
                </Button>
                <Button
                  size="xs"
                  variant="destructive"
                  disabled={!details.safety.canTerminate}
                  onClick={() => onRequestTerminate(details)}
                >
                  <Skull className="size-3.5" aria-hidden="true" />
                  {t('process:actions.terminate')}
                </Button>
                {details.safety.childPids.length > 0 ? (
                  <Button
                    size="xs"
                    variant="destructive"
                    disabled={!details.safety.canTerminate}
                    onClick={() => onRequestTerminateTree(details)}
                  >
                    <Skull className="size-3.5" aria-hidden="true" />
                    {t('process:actions.terminateTree')}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </InspectorPanel>
  );
}
