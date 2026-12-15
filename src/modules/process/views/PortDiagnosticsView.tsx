'use client';

import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Play,
  Search,
  ShieldOff,
  Wrench,
} from 'lucide-react';
import { useState, type FormEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, KeyValueList } from '@/components/data-display';
import { LoadingState } from '@/components/feedback';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { translateDynamicKey } from '@/i18n';
import type {
  NetworkEndpointDto,
  PortDiagnosticsReportDto,
  PortLookupResultDto,
  PortReleaseResultDto,
  ProcessSummaryDto,
} from '@/shared/ipc';
import { PortStatusBadge, ProcessStatusBadge } from '../components/ProcessBadges';

export interface PortDiagnosticsViewProps {
  readonly initialQuery: string;
  readonly lookupResult: PortLookupResultDto | null;
  readonly loadingLookup: boolean;
  readonly diagnosticsPort: number;
  readonly diagnosticsReport: PortDiagnosticsReportDto | null;
  readonly loadingDiagnostics: boolean;
  readonly lastReleaseResult: PortReleaseResultDto | null;
  readonly onRunLookup: (query: string) => void;
  readonly onRunDiagnostics: (port: number) => void;
  readonly onInspectPid: (pid: number) => void;
  readonly onRequestReleasePort: (
    port: number,
    proc: ProcessSummaryDto,
    mode: 'graceful' | 'terminate' | 'service_stop',
    serviceName?: string | null,
  ) => void;
}

export function PortDiagnosticsView({
  initialQuery,
  lookupResult,
  loadingLookup,
  diagnosticsPort,
  diagnosticsReport,
  loadingDiagnostics,
  lastReleaseResult,
  onRunLookup,
  onRunDiagnostics,
  onInspectPid,
  onRequestReleasePort,
}: PortDiagnosticsViewProps): ReactElement {
  const { t } = useTranslation(['process', 'common']);
  const [lookupInput, setLookupInput] = useState(initialQuery || '3000');
  const [diagPortInput, setDiagPortInput] = useState(String(diagnosticsPort || 3000));

  const handleLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (lookupInput.trim()) {
      onRunLookup(lookupInput.trim());
    }
  };

  const handleDiagSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(diagPortInput.trim(), 10);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
      onRunDiagnostics(parsed);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel title={t('process:diagnostics.lookupTitle')}>
          <p className="mb-2.5 text-xs text-muted-foreground">
            {t('process:diagnostics.lookupHelp')}
          </p>
          <form className="flex flex-wrap items-center gap-2" onSubmit={handleLookupSubmit}>
            <div className="min-w-48 flex-1">
              <Input
                size="sm"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder={t('process:diagnostics.lookupPlaceholder')}
              />
            </div>
            <Button size="sm" type="submit" disabled={loadingLookup}>
              <Search className="size-3.5" aria-hidden="true" />
              {t('process:actions.queryNow')}
            </Button>
          </form>

          {lookupResult?.hasEphemeralZero ? (
            <Alert className="mt-2.5" variant="info">
              <AlertDescription className="text-xs">
                {t('process:diagnostics.portZeroNotice')}
              </AlertDescription>
            </Alert>
          ) : null}

          {loadingLookup ? (
            <div className="mt-3">
              <LoadingState label={t('common:states.loading')} />
            </div>
          ) : lookupResult ? (
            <div className="mt-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>
                  {t('process:diagnostics.lookupSummary', {
                    endpoints: lookupResult.endpoints.length,
                    processes: lookupResult.processes.length,
                  })}
                </span>
                {lookupResult.parsedPorts.slice(0, 6).map((p) => (
                  <Button key={p} size="xs" variant="outline" onClick={() => onRunDiagnostics(p)}>
                    {t('process:actions.diagnosePort')} :{p}
                  </Button>
                ))}
              </div>

              {lookupResult.endpoints.length === 0 ? (
                <EmptyState
                  title={t('process:diagnostics.lookupEmptyTitle')}
                  description={t('process:diagnostics.lookupEmptyDesc')}
                />
              ) : (
                <div className="max-h-64 divide-y divide-border overflow-auto rounded-(--dt-radius-md) border border-border">
                  {lookupResult.endpoints.map((ep: NetworkEndpointDto) => (
                    <div
                      key={ep.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-foreground tabular-nums">
                            {ep.localAddr}:{ep.localPort}
                          </span>
                          <PortStatusBadge
                            protocol={ep.protocol}
                            bindScope={ep.bindScope}
                            tcpState={ep.tcpState}
                          />
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {ep.processName ?? t('process:availability.unavailable')} (PID{' '}
                          <button
                            type="button"
                            className="font-mono text-primary hover:underline"
                            onClick={() => onInspectPid(ep.pid)}
                          >
                            {ep.pid}
                          </button>
                          ){ep.devServiceHint ? ` · ${ep.devServiceHint}` : ''}
                        </div>
                      </div>

                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => onRunDiagnostics(ep.localPort)}
                      >
                        <Wrench className="size-3" aria-hidden="true" />
                        {t('process:actions.diagnosePort')}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </Panel>

        <Panel title={t('process:diagnostics.diagnoseTitle')}>
          <p className="mb-2.5 text-xs text-muted-foreground">
            {t('process:diagnostics.diagnoseHelp')}
          </p>
          <form className="flex flex-wrap items-center gap-2" onSubmit={handleDiagSubmit}>
            <div className="w-36">
              <Input
                size="sm"
                type="number"
                min={1}
                max={65535}
                value={diagPortInput}
                onChange={(e) => setDiagPortInput(e.target.value)}
                placeholder="3000"
              />
            </div>
            <Button size="sm" type="submit" disabled={loadingDiagnostics}>
              <Play className="size-3.5" aria-hidden="true" />
              {t('process:actions.runBindDiagnostic')}
            </Button>
          </form>

          {lastReleaseResult ? (
            <Alert
              className="mt-2.5"
              variant={lastReleaseResult.portFreeAfter ? 'success' : 'warning'}
            >
              {lastReleaseResult.portFreeAfter ? (
                <CheckCircle2 className="size-4" aria-hidden="true" />
              ) : (
                <AlertTriangle className="size-4" aria-hidden="true" />
              )}
              <AlertTitle>
                {t(`process:outcomes.${lastReleaseResult.outcome}`)} (:{lastReleaseResult.port})
              </AlertTitle>
              <AlertDescription className="text-xs">
                {lastReleaseResult.portFreeAfter
                  ? t('process:release.verifiedFree')
                  : t('process:release.verifiedStillOccupied', {
                      count: lastReleaseResult.remainingEndpoints.length,
                    })}
                {lastReleaseResult.detail ? ` — ${lastReleaseResult.detail}` : ''}
              </AlertDescription>
            </Alert>
          ) : null}

          {loadingDiagnostics ? (
            <div className="mt-3">
              <LoadingState label={t('common:states.loading')} />
            </div>
          ) : diagnosticsReport ? (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge size="sm" variant={diagnosticsReport.isOccupiedTcp ? 'warning' : 'success'}>
                  TCP:{' '}
                  {diagnosticsReport.isOccupiedTcp
                    ? t('process:status.occupied')
                    : t('process:status.free')}
                </Badge>
                <Badge size="sm" variant={diagnosticsReport.isOccupiedUdp ? 'warning' : 'success'}>
                  UDP:{' '}
                  {diagnosticsReport.isOccupiedUdp
                    ? t('process:status.occupied')
                    : t('process:status.free')}
                </Badge>
                {diagnosticsReport.hasTimeWaitOrResidual ? (
                  <Badge size="sm" variant="info">
                    TIME_WAIT / Residual
                  </Badge>
                ) : null}
                {diagnosticsReport.inDynamicEphemeralRange ? (
                  <Badge size="sm" variant="warning">
                    {t('process:diagnostics.inDynamicRange')}
                  </Badge>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {diagnosticsReport.bindProbes.map((probe) => (
                  <div
                    key={`${probe.protocol}-${probe.address}-${probe.port}`}
                    className="flex items-center justify-between rounded-(--dt-radius-md) border border-border bg-muted/25 px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-mono">
                      {probe.protocol.toUpperCase()} {probe.address}:{probe.port}
                    </span>
                    <Badge size="sm" variant={probe.bindSucceeded ? 'success' : 'error'}>
                      {probe.bindSucceeded
                        ? t('process:diagnostics.bindOk')
                        : (probe.errorKind ?? t('process:diagnostics.bindFailed'))}
                    </Badge>
                  </div>
                ))}
              </div>

              <KeyValueList
                items={[
                  {
                    key: t('process:diagnostics.dynamicRangeTcpV4'),
                    value: `${diagnosticsReport.dynamicRange.tcpV4Start}–${
                      diagnosticsReport.dynamicRange.tcpV4Start +
                      diagnosticsReport.dynamicRange.tcpV4Count -
                      1
                    }`,
                    mono: true,
                  },
                  {
                    key: t('process:diagnostics.dynamicRangeUdpV4'),
                    value: `${diagnosticsReport.dynamicRange.udpV4Start}–${
                      diagnosticsReport.dynamicRange.udpV4Start +
                      diagnosticsReport.dynamicRange.udpV4Count -
                      1
                    }`,
                    mono: true,
                  },
                ]}
              />

              {diagnosticsReport.observationKeys.length > 0 ? (
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    {t('process:diagnostics.observationsLabel')}
                  </div>
                  <ul className="list-inside list-disc space-y-0.5 text-xs text-foreground">
                    {diagnosticsReport.observationKeys.map((k) => (
                      <li key={k}>{translateDynamicKey(k)}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {diagnosticsReport.possibleCauseKeys.length > 0 ? (
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    {t('process:diagnostics.causesLabel')}
                  </div>
                  <ul className="list-inside list-disc space-y-0.5 text-xs text-muted-foreground">
                    {diagnosticsReport.possibleCauseKeys.map((k) => (
                      <li key={k}>{translateDynamicKey(k)}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {diagnosticsReport.recommendationKeys.length > 0 ? (
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    {t('process:diagnostics.recommendationsLabel')}
                  </div>
                  <ul className="list-inside list-disc space-y-0.5 text-xs text-foreground">
                    {diagnosticsReport.recommendationKeys.map((k) => (
                      <li key={k}>{translateDynamicKey(k)}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {diagnosticsReport.relatedProcesses.length > 0 ? (
                <div className="space-y-2 border-t border-border pt-2">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    {t('process:diagnostics.occupyingProcesses')}
                  </div>
                  {diagnosticsReport.relatedProcesses.map((proc) => (
                    <div
                      key={proc.pid}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-(--dt-radius-md) border border-border bg-(--dt-surface-subtle) px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">{proc.name}</span>
                          <span className="font-mono text-muted-foreground">PID {proc.pid}</span>
                          <ProcessStatusBadge
                            accessLevel={proc.accessLevel}
                            isCriticalBlocked={proc.isCriticalBlocked}
                            isSelf={proc.isSelf}
                          />
                        </div>
                        {proc.serviceNames.length > 0 ? (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400">
                            {t('process:diagnostics.linkedServices')}:{' '}
                            {proc.serviceNames.join(', ')}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button size="xs" variant="outline" onClick={() => onInspectPid(proc.pid)}>
                          <ExternalLink className="size-3" aria-hidden="true" />
                          {t('process:actions.details')}
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={proc.isCriticalBlocked || proc.isSelf}
                          onClick={() =>
                            onRequestReleasePort(diagnosticsReport.port, proc, 'graceful')
                          }
                        >
                          {t('process:actions.gracefulRelease')}
                        </Button>
                        <Button
                          size="xs"
                          variant="destructive"
                          disabled={proc.isCriticalBlocked || proc.isSelf}
                          onClick={() =>
                            onRequestReleasePort(diagnosticsReport.port, proc, 'terminate')
                          }
                        >
                          <ShieldOff className="size-3" aria-hidden="true" />
                          {t('process:actions.terminateAndRelease')}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {diagnosticsReport.limitationKeys.length > 0 ? (
                <div className="rounded-(--dt-radius-md) border border-border/70 bg-muted/20 p-2 text-[11px] text-muted-foreground">
                  {diagnosticsReport.limitationKeys.map((k) => (
                    <div key={k}>• {translateDynamicKey(k)}</div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}
