import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { DualSeriesChart, MemoryComposition, RealtimeChart } from '@/components/charts';
import { PropertyGrid } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Panel } from '@/components/ui/panel';
import { Progress } from '@/components/ui/progress';
import { formatFileSize, formatLatencyMs } from '@/i18n/formatters';
import type { MonitorSampleDto, MonitorStaticInfoDto } from '@/shared/ipc';
import type { MonitorLiveRingBuffer } from '../types/monitorTypes';
import { AvailabilityBadge } from '../components/AvailabilityBadge';

export interface MemoryStorageViewProps {
  readonly sample: MonitorSampleDto | null;
  readonly staticInfo: MonitorStaticInfoDto | null;
  readonly live: MonitorLiveRingBuffer;
}

export function MemoryStorageView({
  sample,
  staticInfo,
  live,
}: MemoryStorageViewProps): ReactElement {
  const { t, i18n } = useTranslation('monitor');
  const mem = sample?.memory ?? null;

  const kernelTotal = mem?.kernelTotalBytes ?? 0;
  const cachedOnly = mem ? Math.max(0, mem.systemCacheBytes) : 0;
  const userInUse = mem ? Math.max(0, mem.usedPhysicalBytes - kernelTotal) : 0;
  const availBytes = mem?.availablePhysicalBytes ?? 0;

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-3">
        <Panel className="lg:col-span-2" title={t('memory.compositionAndTrend')}>
          <div className="space-y-4">
            {mem ? (
              <MemoryComposition
                totalBytes={mem.totalPhysicalBytes}
                segments={[
                  {
                    id: 'in-use',
                    label: t('memory.inUse'),
                    bytes: userInUse,
                    formattedValue: formatFileSize(userInUse, i18n.language),
                    colorClass: 'bg-[var(--dt-brand-primary)]',
                  },
                  {
                    id: 'kernel',
                    label: t('memory.kernel'),
                    bytes: kernelTotal,
                    formattedValue: formatFileSize(kernelTotal, i18n.language),
                    colorClass: 'bg-[var(--dt-status-warning)]',
                  },
                  {
                    id: 'cached',
                    label: t('memory.cached'),
                    bytes: Math.min(cachedOnly, availBytes),
                    formattedValue: formatFileSize(cachedOnly, i18n.language),
                    colorClass: 'bg-[var(--dt-brand-accent)]',
                  },
                  {
                    id: 'free',
                    label: t('memory.available'),
                    bytes: Math.max(0, availBytes - Math.min(cachedOnly, availBytes)),
                    formattedValue: formatFileSize(availBytes, i18n.language),
                    colorClass: 'bg-[var(--dt-border-strong)]',
                  },
                ]}
              />
            ) : null}

            <RealtimeChart
              labels={live.labels}
              min={0}
              max={100}
              unit="%"
              height={180}
              series={[
                {
                  id: 'mem-usage',
                  name: t('overview.memoryCard'),
                  data: live.memPercent,
                  color: 'var(--dt-brand-accent)',
                  area: true,
                },
              ]}
            />
          </div>
        </Panel>

        <Panel title={t('memory.details')}>
          <PropertyGrid
            rows={[
              {
                id: 'total',
                label: t('memory.totalPhysical'),
                value: mem ? formatFileSize(mem.totalPhysicalBytes, i18n.language) : '--',
                mono: true,
              },
              {
                id: 'commit',
                label: t('memory.commitCharge'),
                value: mem
                  ? `${formatFileSize(mem.committedBytes, i18n.language)} / ${formatFileSize(mem.commitLimitBytes, i18n.language)}`
                  : '--',
                mono: true,
              },
              {
                id: 'commitPeak',
                label: t('memory.commitPeak'),
                value: mem ? formatFileSize(mem.commitPeakBytes, i18n.language) : '--',
                mono: true,
              },
              {
                id: 'pageFile',
                label: t('memory.pageFile'),
                value: mem
                  ? `${formatFileSize(mem.pageFileUsedBytes, i18n.language)} / ${formatFileSize(mem.pageFileTotalBytes, i18n.language)}`
                  : '--',
                mono: true,
              },
              {
                id: 'pools',
                label: t('memory.pools'),
                value: mem
                  ? `${formatFileSize(mem.kernelPagedBytes, i18n.language)} / ${formatFileSize(mem.kernelNonpagedBytes, i18n.language)}`
                  : '--',
                mono: true,
              },
              {
                id: 'hwReserved',
                label: t('memory.hardwareReserved'),
                value:
                  mem?.hardwareReservedBytes !== null && mem?.hardwareReservedBytes !== undefined
                    ? formatFileSize(mem.hardwareReservedBytes, i18n.language)
                    : '--',
                mono: true,
              },
            ]}
          />
        </Panel>
      </div>

      {staticInfo && staticInfo.memoryDimms.length > 0 ? (
        <Panel title={t('memory.dimmSlots')} flush>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] text-[var(--dt-text-secondary)]">
                <tr>
                  <th className="px-3 py-2 font-medium">{t('memory.locator')}</th>
                  <th className="px-3 py-2 font-medium">{t('memory.type')}</th>
                  <th className="px-3 py-2 font-medium">{t('memory.capacity')}</th>
                  <th className="px-3 py-2 font-medium">{t('memory.speed')}</th>
                  <th className="px-3 py-2 font-medium">{t('memory.manufacturer')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dt-border-subtle)]">
                {staticInfo.memoryDimms.map((d, idx) => (
                  <tr key={`${d.locator}-${idx}`}>
                    <td className="px-3 py-2 font-mono">{d.locator}</td>
                    <td className="px-3 py-2">{d.memoryType}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {d.capacityBytes > 0
                        ? formatFileSize(d.capacityBytes, i18n.language)
                        : t('memory.emptySlot')}
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {d.speedMts ? `${d.speedMts} MT/s` : '--'}
                    </td>
                    <td className="px-3 py-2 text-[var(--dt-text-secondary)]">
                      {d.manufacturer ?? '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      <Panel title={t('storage.ioTrend')}>
        <DualSeriesChart
          labels={live.labels}
          primaryName={t('storage.read')}
          primaryData={live.diskReadBps}
          secondaryName={t('storage.write')}
          secondaryData={live.diskWriteBps}
          height={190}
          formatValue={(v) => `${formatFileSize(v, i18n.language)}/s`}
        />
      </Panel>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-2">
        <Panel title={t('storage.physicalDisks')}>
          <div className="space-y-3">
            {(sample?.disks ?? []).map((disk) => (
              <div
                key={disk.id}
                className="space-y-2 rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium text-[var(--dt-text-primary)]">{disk.model}</div>
                  <div className="flex items-center gap-1.5">
                    <Badge size="sm" variant="outline">
                      {disk.mediaType}
                    </Badge>
                    <Badge size="sm" variant="outline">
                      {disk.busType}
                    </Badge>
                    <AvailabilityBadge availability={disk.availability} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums sm:grid-cols-4">
                  <div>
                    <span className="text-[var(--dt-text-muted)]">{t('storage.read')}: </span>
                    <span>
                      {disk.readBytesPerSec !== null
                        ? `${formatFileSize(disk.readBytesPerSec, i18n.language)}/s`
                        : '--'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--dt-text-muted)]">{t('storage.write')}: </span>
                    <span>
                      {disk.writeBytesPerSec !== null
                        ? `${formatFileSize(disk.writeBytesPerSec, i18n.language)}/s`
                        : '--'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--dt-text-muted)]">{t('storage.active')}: </span>
                    <span>
                      {disk.activeTimePercent !== null
                        ? `${disk.activeTimePercent.toFixed(1)}%`
                        : '--'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--dt-text-muted)]">{t('storage.latency')}: </span>
                    <span>
                      {disk.avgResponseMs !== null
                        ? formatLatencyMs(disk.avgResponseMs, i18n.language)
                        : '--'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title={t('storage.logicalVolumes')}>
          <div className="space-y-3">
            {(sample?.volumes ?? []).map((vol) => (
              <div
                key={vol.id}
                className="space-y-1.5 rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--dt-text-primary)]">
                      {vol.mountPoint}
                    </span>
                    <span className="text-[var(--dt-text-secondary)]">{vol.label}</span>
                    <Badge size="sm" variant="outline">
                      {vol.fileSystem}
                    </Badge>
                  </div>
                  <span className="font-mono tabular-nums text-[var(--dt-text-primary)]">
                    {formatFileSize(vol.availableBytes, i18n.language)} {t('storage.freeOf')}{' '}
                    {formatFileSize(vol.totalBytes, i18n.language)}
                  </span>
                </div>
                <Progress value={Math.min(100, vol.usagePercent)} />
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
