'use client';

import {
  Activity,
  Cpu,
  GitFork,
  MemoryStick,
  Network,
  Radio,
  Search,
  Server,
  Terminal,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MetricCard } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { formatNumber } from '@/i18n/formatters';
import type { ProcessSnapshotDto, ProcessSummaryDto } from '@/shared/ipc';
import type { CpuDisplayMode, MemoryUnitMode, ProcessSubView } from '../types/processTypes';
import { formatCpuPercent, formatMemoryBytes } from '../utils/processFormatters';
import { ProcessIconBadge } from '../components/ProcessBadges';

export interface OverviewViewProps {
  readonly snapshot: ProcessSnapshotDto | null;
  readonly iconsByExePath: Readonly<Record<string, string | null>>;
  readonly cpuMode: CpuDisplayMode;
  readonly memoryUnit: MemoryUnitMode;
  readonly onQuickPortLookup: (query: string) => void;
  readonly onNavigateView: (view: ProcessSubView) => void;
  readonly onInspectPid: (pid: number) => void;
  readonly onDiagnosePort: (port: number) => void;
}

export function OverviewView({
  snapshot,
  iconsByExePath,
  cpuMode,
  memoryUnit,
  onQuickPortLookup,
  onNavigateView,
  onInspectPid,
  onDiagnosePort,
}: OverviewViewProps): ReactElement {
  const { t, i18n } = useTranslation(['process', 'common']);
  const locale = i18n.language;
  const [quickPortInput, setQuickPortInput] = useState('');
  const [quickPidInput, setQuickPidInput] = useState('');

  const metrics = snapshot?.metrics;

  const topCpuProcesses = useMemo<readonly ProcessSummaryDto[]>(() => {
    if (!snapshot) return [];
    return [...snapshot.processes]
      .filter((p) => p.cpuTotalPercent !== null && p.pid !== 0)
      .sort((a, b) => (b.cpuTotalPercent ?? 0) - (a.cpuTotalPercent ?? 0))
      .slice(0, 6);
  }, [snapshot]);

  const topMemoryProcesses = useMemo<readonly ProcessSummaryDto[]>(() => {
    if (!snapshot) return [];
    return [...snapshot.processes]
      .filter((p) => p.workingSetBytes !== null && p.pid !== 0)
      .sort((a, b) => (b.workingSetBytes ?? 0) - (a.workingSetBytes ?? 0))
      .slice(0, 6);
  }, [snapshot]);

  const handleQuickLookup = () => {
    const trimmed = quickPortInput.trim();
    if (!trimmed) return;
    onQuickPortLookup(trimmed);
    const singleNum = Number(trimmed);
    if (Number.isInteger(singleNum) && singleNum >= 0 && singleNum <= 65535) {
      onDiagnosePort(singleNum);
    }
  };

  const handleInspectPid = () => {
    const parsed = Number(quickPidInput.trim());
    if (Number.isInteger(parsed) && parsed >= 0) {
      onInspectPid(parsed);
    }
  };

  return (
    <div className="space-y-(--dt-space-section) overflow-y-auto pr-1">
      {/* Quick Operations Bar */}
      <Panel className="space-y-3 p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-sm text-foreground">
              {t('process:overview.quickActionsTitle')}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t('process:overview.quickActionsDesc')}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="xs" variant="outline" onClick={() => onNavigateView('processes')}>
              <Activity className="size-3.5" aria-hidden="true" />
              {t('process:tabs.processes')}
            </Button>
            <Button size="xs" variant="outline" onClick={() => onNavigateView('ports')}>
              <Radio className="size-3.5" aria-hidden="true" />
              {t('process:tabs.ports')}
            </Button>
            <Button size="xs" variant="outline" onClick={() => onNavigateView('tree')}>
              <GitFork className="size-3.5" aria-hidden="true" />
              {t('process:tabs.tree')}
            </Button>
            <Button size="xs" variant="outline" onClick={() => onNavigateView('services')}>
              <Server className="size-3.5" aria-hidden="true" />
              {t('process:tabs.services')}
            </Button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex items-center gap-2">
            <Input
              size="sm"
              value={quickPortInput}
              placeholder={t('process:overview.quickPortPlaceholder')}
              aria-label={t('process:overview.quickPortPlaceholder')}
              onChange={(e) => setQuickPortInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleQuickLookup();
              }}
            />
            <Button size="sm" onClick={handleQuickLookup} disabled={!quickPortInput.trim()}>
              <Search className="size-3.5" aria-hidden="true" />
              {t('process:actions.lookupPort')}
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Input
              size="sm"
              value={quickPidInput}
              placeholder={t('process:overview.quickPidPlaceholder')}
              aria-label={t('process:overview.quickPidPlaceholder')}
              onChange={(e) => setQuickPidInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleInspectPid();
              }}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={handleInspectPid}
              disabled={!quickPidInput.trim()}
            >
              {t('process:actions.inspectPid')}
            </Button>
          </div>
        </div>
      </Panel>

      {/* Primary KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label={t('process:overview.metrics.processes')}
          value={metrics ? formatNumber(metrics.totalProcesses, locale) : '—'}
          subtitle={
            metrics
              ? t('process:overview.metrics.accessibleThreads', {
                  accessible: formatNumber(metrics.accessibleProcesses, locale),
                  threads: formatNumber(metrics.totalThreads, locale),
                })
              : undefined
          }
          icon={<Cpu className="size-4" aria-hidden="true" />}
        />
        <MetricCard
          label={t('process:overview.metrics.listeningPorts')}
          value={
            metrics ? formatNumber(metrics.tcpListeningCount + metrics.udpBoundCount, locale) : '—'
          }
          subtitle={
            metrics
              ? `TCP ${formatNumber(metrics.tcpListeningCount, locale)} · UDP ${formatNumber(metrics.udpBoundCount, locale)}`
              : undefined
          }
          icon={<Radio className="size-4" aria-hidden="true" />}
        />
        <MetricCard
          label={t('process:overview.metrics.establishedTcp')}
          value={metrics ? formatNumber(metrics.tcpEstablishedCount, locale) : '—'}
          subtitle={
            metrics
              ? `IPv4 ${formatNumber(metrics.ipv4EndpointCount, locale)} · IPv6 ${formatNumber(metrics.ipv6EndpointCount, locale)}`
              : undefined
          }
          icon={<Network className="size-4" aria-hidden="true" />}
        />
        <MetricCard
          label={t('process:overview.metrics.runningServices')}
          value={metrics ? formatNumber(metrics.runningServicesCount, locale) : '—'}
          subtitle={
            metrics
              ? `${t('process:overview.metrics.logicalCores', { cores: metrics.logicalProcessors })} · ${
                  metrics.selfElevated
                    ? t('process:overview.metrics.elevated')
                    : t('process:overview.metrics.standardUser')
                }`
              : undefined
          }
          icon={<Server className="size-4" aria-hidden="true" />}
        />
      </div>

      {/* Top Resource Consumers */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel className="space-y-2.5 p-(--dt-space-panel)">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-sm text-foreground">
                {t('process:overview.topCpuTitle')}
              </h3>
            </div>
            <Badge size="sm" variant="outline">
              {cpuMode === 'singleCore'
                ? t('process:fields.cpuSingleCore')
                : t('process:fields.cpuTotal')}
            </Badge>
          </div>
          {!metrics?.cpuSamplingReady ? (
            <p className="text-xs text-muted-foreground">{t('process:overview.cpuSamplingHint')}</p>
          ) : topCpuProcesses.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t('process:overview.noDataYet')}</p>
          ) : (
            <div className="divide-y divide-(--dt-border-subtle) rounded-(--dt-radius-md) border border-(--dt-border-subtle)">
              {topCpuProcesses.map((proc) => (
                <button
                  key={proc.pid}
                  type="button"
                  onClick={() => onInspectPid(proc.pid)}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-muted/50"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ProcessIconBadge
                      iconDataUrl={proc.exePath ? iconsByExePath[proc.exePath] : undefined}
                      alt={proc.name}
                    />
                    <span className="truncate font-medium text-foreground">{proc.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{proc.pid}</span>
                  </span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatCpuPercent(proc, cpuMode, locale) ?? t('process:availability.sampling')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Panel>

        <Panel className="space-y-2.5 p-(--dt-space-panel)">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MemoryStick className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-sm text-foreground">
                {t('process:overview.topMemoryTitle')}
              </h3>
            </div>
            <Badge size="sm" variant="outline">
              {t('process:fields.workingSet')}
            </Badge>
          </div>
          <div className="divide-y divide-(--dt-border-subtle) rounded-(--dt-radius-md) border border-(--dt-border-subtle)">
            {topMemoryProcesses.map((proc) => (
              <button
                key={proc.pid}
                type="button"
                onClick={() => onInspectPid(proc.pid)}
                className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-muted/50"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ProcessIconBadge
                    iconDataUrl={proc.exePath ? iconsByExePath[proc.exePath] : undefined}
                    alt={proc.name}
                  />
                  <span className="truncate font-medium text-foreground">{proc.name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{proc.pid}</span>
                </span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatMemoryBytes(proc.workingSetBytes, memoryUnit, locale)}
                </span>
              </button>
            ))}
          </div>
        </Panel>
      </div>

      {/* Detected Development Services (strictly executable-evidenced) */}
      <Panel className="space-y-2.5 p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="size-4 text-primary" aria-hidden="true" />
            <h3 className="font-semibold text-sm text-foreground">
              {t('process:overview.devEnvTitle')}
            </h3>
          </div>
          <span className="text-xs text-muted-foreground">
            {t('process:overview.devEnvEvidenceNote')}
          </span>
        </div>

        {!snapshot || snapshot.devServices.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('process:overview.noDevEnvDetected')}</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {snapshot.devServices.map((svc) => (
              <button
                key={`${svc.kind}-${svc.pid}`}
                type="button"
                onClick={() => onInspectPid(svc.pid)}
                className="flex flex-col gap-1 rounded-(--dt-radius-md) border border-(--dt-border-subtle) bg-(--dt-surface-base) p-2.5 text-left text-xs transition-colors hover:border-primary/40 hover:bg-muted/35"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge size="sm" variant="info">
                    {svc.kind}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">{`PID ${svc.pid}`}</span>
                </div>
                <div className="truncate font-medium text-foreground">{svc.processName}</div>
                <div className="truncate text-[11px] text-muted-foreground">{svc.evidence}</div>
                {svc.listeningPorts.length > 0 ? (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {svc.listeningPorts.slice(0, 5).map((port) => (
                      <Badge key={port} size="sm" variant="success" className="font-mono">
                        {`:${port}`}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
