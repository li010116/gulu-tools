import {
  ArrowDown,
  ArrowUp,
  Cpu,
  ExternalLink,
  HardDrive,
  Layers,
  MemoryStick,
  Network,
  Zap,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { navigateToModule } from '@/app/navigation';
import { DualSeriesChart, ResourceGauge, Sparkline } from '@/components/charts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { translateDynamicKey } from '@/i18n';
import {
  formatFileSize,
  formatLatencyMs,
  formatNetworkRate,
  formatUptime,
} from '@/i18n/formatters';
import type { MonitorSampleDto, MonitorStaticInfoDto } from '@/shared/ipc';
import type { MonitorLiveRingBuffer, MonitorSectionTab } from '../types/monitorTypes';
import { AvailabilityBadge } from '../components/AvailabilityBadge';
import { formatOptionalFreqMhz } from '../utils/monitorFormatters';

export interface OverviewViewProps {
  readonly sample: MonitorSampleDto | null;
  readonly staticInfo: MonitorStaticInfoDto | null;
  readonly live: MonitorLiveRingBuffer;
  readonly onSelectTab: (tab: MonitorSectionTab) => void;
}

export function OverviewView({
  sample,
  staticInfo,
  live,
  onSelectTab,
}: OverviewViewProps): ReactElement {
  const { t, i18n } = useTranslation('monitor');
  const navigate = useNavigate();

  const cpuVal = sample?.cpu.totalPercent ?? null;
  const memVal = sample?.memory.usagePercent ?? null;
  const primaryGpu = sample?.gpus[0] ?? null;
  const gpuVal = primaryGpu?.totalUtilizationPercent ?? null;

  const totalDiskReadBps = sample
    ? sample.disks.reduce((acc, d) => acc + (d.readBytesPerSec ?? 0), 0)
    : null;
  const totalDiskWriteBps = sample
    ? sample.disks.reduce((acc, d) => acc + (d.writeBytesPerSec ?? 0), 0)
    : null;
  const peakDiskActive = sample
    ? sample.disks.reduce<number | null>(
        (max, d) =>
          typeof d.activeTimePercent === 'number'
            ? max === null
              ? d.activeTimePercent
              : Math.max(max, d.activeTimePercent)
            : max,
        null,
      )
    : null;

  const primaryAdapter =
    sample?.adapters.find((a) => a.luid === sample.primaryAdapterLuid) ??
    sample?.adapters[0] ??
    null;

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="grid grid-cols-1 gap-(--dt-space-grid) md:grid-cols-2 xl:grid-cols-4">
        <Panel
          title={
            <button
              type="button"
              onClick={() => onSelectTab('cpu-gpu')}
              className="flex items-center gap-1.5 hover:text-[var(--dt-brand-primary)]"
            >
              <Cpu className="size-3.5 text-[var(--dt-brand-primary)]" />
              <span>{t('overview.cpuCard')}</span>
            </button>
          }
          actions={
            sample ? <AvailabilityBadge availability={sample.cpu.availability} /> : undefined
          }
        >
          <div className="flex items-center gap-3">
            <ResourceGauge
              value={cpuVal}
              label={t('overview.total')}
              subLabel={formatOptionalFreqMhz(sample?.cpu.currentFrequencyMhz)}
              size={108}
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="truncate text-xs font-medium text-[var(--dt-text-secondary)]">
                {staticInfo?.cpu.modelName ?? '--'}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                <span>
                  {t('overview.cores', {
                    physical: staticInfo?.cpu.physicalCores ?? 0,
                    logical: staticInfo?.cpu.logicalProcessors ?? 0,
                  })}
                </span>
                <span>
                  {t('overview.uptime')}:{' '}
                  {sample ? formatUptime(sample.cpu.uptimeMs / 1000, i18n.language) : '--'}
                </span>
              </div>
              <Sparkline values={live.cpuTotal} max={100} height={32} />
            </div>
          </div>
        </Panel>

        <Panel
          title={
            <button
              type="button"
              onClick={() => onSelectTab('memory-storage')}
              className="flex items-center gap-1.5 hover:text-[var(--dt-brand-primary)]"
            >
              <MemoryStick className="size-3.5 text-[var(--dt-brand-accent)]" />
              <span>{t('overview.memoryCard')}</span>
            </button>
          }
        >
          <div className="flex items-center gap-3">
            <ResourceGauge
              value={memVal}
              label={t('overview.physical')}
              subLabel={
                sample
                  ? `${formatFileSize(sample.memory.usedPhysicalBytes, i18n.language)} / ${formatFileSize(sample.memory.totalPhysicalBytes, i18n.language)}`
                  : '--'
              }
              size={108}
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[var(--dt-text-secondary)]">{t('overview.available')}</span>
                <span className="font-mono tabular-nums text-[var(--dt-text-primary)]">
                  {sample
                    ? formatFileSize(sample.memory.availablePhysicalBytes, i18n.language)
                    : '--'}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[var(--dt-text-secondary)]">{t('overview.committed')}</span>
                <span className="font-mono tabular-nums text-[var(--dt-text-muted)]">
                  {sample ? formatFileSize(sample.memory.committedBytes, i18n.language) : '--'}
                </span>
              </div>
              <Sparkline
                values={live.memPercent}
                color="var(--dt-brand-accent)"
                max={100}
                height={32}
              />
            </div>
          </div>
        </Panel>

        <Panel
          title={
            <button
              type="button"
              onClick={() => onSelectTab('cpu-gpu')}
              className="flex items-center gap-1.5 hover:text-[var(--dt-brand-primary)]"
            >
              <Layers className="size-3.5 text-[var(--dt-status-info)]" />
              <span>{t('overview.gpuCard')}</span>
            </button>
          }
          actions={
            primaryGpu ? <AvailabilityBadge availability={primaryGpu.availability} /> : undefined
          }
        >
          <div className="flex items-center gap-3">
            <ResourceGauge
              value={gpuVal}
              label={t('overview.compute')}
              subLabel={
                primaryGpu?.temperatureC !== null && primaryGpu?.temperatureC !== undefined
                  ? `${primaryGpu.temperatureC.toFixed(0)}°C`
                  : undefined
              }
              size={108}
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="truncate text-xs font-medium text-[var(--dt-text-secondary)]">
                {primaryGpu?.name ?? t('gpu.noneDetected')}
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[var(--dt-text-secondary)]">{t('gpu.vram')}</span>
                <span className="font-mono tabular-nums text-[var(--dt-text-primary)]">
                  {primaryGpu && primaryGpu.dedicatedVramTotalBytes > 0
                    ? `${primaryGpu.dedicatedVramUsedBytes !== null ? formatFileSize(primaryGpu.dedicatedVramUsedBytes, i18n.language) : '--'} / ${formatFileSize(primaryGpu.dedicatedVramTotalBytes, i18n.language)}`
                    : '--'}
                </span>
              </div>
              <Sparkline
                values={live.gpuPercent}
                color="var(--dt-status-info)"
                max={100}
                height={32}
              />
            </div>
          </div>
        </Panel>

        <Panel
          title={
            <button
              type="button"
              onClick={() => onSelectTab('network')}
              className="flex items-center gap-1.5 hover:text-[var(--dt-brand-primary)]"
            >
              <Network className="size-3.5 text-[var(--dt-status-success)]" />
              <span>{t('overview.networkCard')}</span>
            </button>
          }
        >
          <div className="space-y-2">
            <div className="truncate text-xs font-medium text-[var(--dt-text-secondary)]">
              {primaryAdapter
                ? `${primaryAdapter.friendlyName} (${primaryAdapter.adapterType})`
                : t('network.noActiveAdapter')}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-2 py-1.5">
                <div className="flex items-center gap-1 text-[11px] text-[var(--dt-text-muted)]">
                  <ArrowUp className="size-3 text-[var(--dt-brand-accent)]" />
                  <span>{t('network.upload')}</span>
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {sample?.totalNetUpBps !== null && sample?.totalNetUpBps !== undefined
                    ? formatNetworkRate(sample.totalNetUpBps, i18n.language)
                    : '--'}
                </div>
              </div>
              <div className="rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-2 py-1.5">
                <div className="flex items-center gap-1 text-[11px] text-[var(--dt-text-muted)]">
                  <ArrowDown className="size-3 text-[var(--dt-brand-primary)]" />
                  <span>{t('network.download')}</span>
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {sample?.totalNetDownBps !== null && sample?.totalNetDownBps !== undefined
                    ? formatNetworkRate(sample.totalNetDownBps, i18n.language)
                    : '--'}
                </div>
              </div>
            </div>
            <Sparkline values={live.netDownBps} color="var(--dt-brand-primary)" height={32} />
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title={t('overview.cpuAndMemTrend')}
          actions={
            <span className="font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
              {sample
                ? t('overview.collectorTiming', {
                    ms: formatLatencyMs(sample.collectorDurationMs, i18n.language),
                  })
                : '--'}
            </span>
          }
        >
          <DualSeriesChart
            labels={live.labels}
            primaryName={t('overview.cpuCard')}
            primaryData={live.cpuTotal}
            secondaryName={t('overview.memoryCard')}
            secondaryData={live.memPercent}
            height={210}
            unit="%"
          />
        </Panel>

        <Panel
          title={t('overview.storageAndSystem')}
          actions={
            <Button size="xs" variant="ghost" onClick={() => onSelectTab('hardware')}>
              {t('actions.inspect')}
            </Button>
          }
        >
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[var(--dt-text-secondary)]">
                <HardDrive className="size-3.5" />
                {t('storage.readWrite')}
              </span>
              <span className="font-mono tabular-nums text-[var(--dt-text-primary)]">
                {totalDiskReadBps !== null
                  ? `${formatFileSize(totalDiskReadBps, i18n.language)}/s · ${formatFileSize(totalDiskWriteBps ?? 0, i18n.language)}/s`
                  : '--'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--dt-text-secondary)]">{t('storage.peakActive')}</span>
              <span className="font-mono tabular-nums text-[var(--dt-text-primary)]">
                {peakDiskActive !== null ? `${peakDiskActive.toFixed(0)}%` : '--'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--dt-text-secondary)]">{t('overview.processes')}</span>
              <button
                type="button"
                onClick={() => navigateToModule(navigate, 'process', { from: 'monitor' })}
                className="font-mono tabular-nums text-[var(--dt-brand-primary)] hover:underline"
              >
                {sample?.socketSummary.totalProcesses ?? '--'}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--dt-text-secondary)]">{t('overview.sockets')}</span>
              <button
                type="button"
                onClick={() =>
                  navigateToModule(navigate, 'process', { view: 'ports', from: 'monitor' })
                }
                className="font-mono tabular-nums text-[var(--dt-brand-primary)] hover:underline"
              >
                {sample
                  ? `${sample.socketSummary.tcpListeningCount} ${t('overview.listening')} / ${sample.socketSummary.tcpEstablishedCount} ${t('overview.established')}`
                  : '--'}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[var(--dt-text-secondary)]">
                <Zap className="size-3.5" />
                {t('power.title')}
              </span>
              <span className="font-mono tabular-nums text-[var(--dt-text-primary)]">
                {sample?.power.hasBattery
                  ? `${sample.power.chargePercent ?? '--'}% (${translateDynamicKey(`monitor:power.status.${sample.power.chargingStatus}`)})`
                  : t('power.acDesktop')}
              </span>
            </div>
            <div className="border-t border-[var(--dt-border-subtle)] pt-2 text-[11px] text-[var(--dt-text-muted)]">
              {staticInfo
                ? `${staticInfo.systemHardware.osName} · ${staticInfo.systemHardware.osBuild}`
                : '--'}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-2">
        <Panel
          title={t('overview.topCpuProcesses')}
          actions={
            <Button
              size="xs"
              variant="ghost"
              onClick={() => navigateToModule(navigate, 'process', { from: 'monitor' })}
            >
              {t('actions.openProcessManager')}
              <ExternalLink className="ml-1 size-3" />
            </Button>
          }
          flush
        >
          <div className="divide-y divide-[var(--dt-border-subtle)]">
            {(sample?.topCpuProcesses ?? []).slice(0, 5).map((proc) => (
              <button
                key={proc.pid}
                type="button"
                onClick={() =>
                  navigateToModule(navigate, 'process', { pid: proc.pid, from: 'monitor' })
                }
                className="flex w-full items-center justify-between px-(--dt-space-panel) py-2 text-left text-xs transition-colors hover:bg-[var(--dt-bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium text-[var(--dt-text-primary)]">
                    {proc.name}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                    #{proc.pid}
                  </span>
                  {proc.isSelf ? (
                    <Badge size="sm" variant="secondary">
                      {t('overview.self')}
                    </Badge>
                  ) : null}
                </div>
                <span className="font-mono font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {proc.cpuPercent !== null ? `${proc.cpuPercent.toFixed(1)}%` : '--'}
                </span>
              </button>
            ))}
          </div>
        </Panel>

        <Panel
          title={t('overview.topMemoryProcesses')}
          actions={
            <Button
              size="xs"
              variant="ghost"
              onClick={() => navigateToModule(navigate, 'process', { from: 'monitor' })}
            >
              {t('actions.openProcessManager')}
              <ExternalLink className="ml-1 size-3" />
            </Button>
          }
          flush
        >
          <div className="divide-y divide-[var(--dt-border-subtle)]">
            {(sample?.topMemoryProcesses ?? []).slice(0, 5).map((proc) => (
              <button
                key={proc.pid}
                type="button"
                onClick={() =>
                  navigateToModule(navigate, 'process', { pid: proc.pid, from: 'monitor' })
                }
                className="flex w-full items-center justify-between px-(--dt-space-panel) py-2 text-left text-xs transition-colors hover:bg-[var(--dt-bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium text-[var(--dt-text-primary)]">
                    {proc.name}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                    #{proc.pid}
                  </span>
                </div>
                <span className="font-mono font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {proc.workingSetBytes !== null
                    ? formatFileSize(proc.workingSetBytes, i18n.language)
                    : '--'}
                </span>
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
