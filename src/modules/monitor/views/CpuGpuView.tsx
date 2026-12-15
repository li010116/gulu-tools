import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { CoreUsageGrid, RealtimeChart } from '@/components/charts';
import { PropertyGrid } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Panel } from '@/components/ui/panel';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatFileSize } from '@/i18n/formatters';
import type { MonitorSampleDto, MonitorStaticInfoDto } from '@/shared/ipc';
import type { MonitorLiveRingBuffer } from '../types/monitorTypes';
import { AvailabilityBadge } from '../components/AvailabilityBadge';
import { formatOptionalFreqMhz, formatOptionalPercent } from '../utils/monitorFormatters';

export interface CpuGpuViewProps {
  readonly sample: MonitorSampleDto | null;
  readonly staticInfo: MonitorStaticInfoDto | null;
  readonly live: MonitorLiveRingBuffer;
  readonly selectedGpuId: string | null;
  readonly onSelectGpuId: (id: string) => void;
}

export function CpuGpuView({
  sample,
  staticInfo,
  live,
  selectedGpuId,
  onSelectGpuId,
}: CpuGpuViewProps): ReactElement {
  const { t, i18n } = useTranslation('monitor');

  const activeGpu = sample?.gpus.find((g) => g.id === selectedGpuId) ?? sample?.gpus[0] ?? null;
  const vramPct =
    activeGpu && activeGpu.dedicatedVramTotalBytes > 0 && activeGpu.dedicatedVramUsedBytes !== null
      ? Math.min(100, (activeGpu.dedicatedVramUsedBytes / activeGpu.dedicatedVramTotalBytes) * 100)
      : null;

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title={t('cpu.realtimeChart')}
          actions={
            sample ? <AvailabilityBadge availability={sample.cpu.availability} /> : undefined
          }
        >
          <RealtimeChart
            labels={live.labels}
            min={0}
            max={100}
            unit="%"
            height={220}
            series={[
              {
                id: 'cpu-total',
                name: t('cpu.total'),
                data: live.cpuTotal,
                area: true,
              },
              {
                id: 'cpu-user',
                name: t('cpu.user'),
                data: live.cpuUser,
              },
              {
                id: 'cpu-kernel',
                name: t('cpu.kernel'),
                data: live.cpuKernel,
                dashed: true,
              },
            ]}
          />
        </Panel>

        <Panel title={t('cpu.specsAndBreakdown')}>
          <PropertyGrid
            rows={[
              {
                id: 'model',
                label: t('cpu.model'),
                value: staticInfo?.cpu.modelName ?? '--',
              },
              {
                id: 'topology',
                label: t('cpu.topology'),
                value: staticInfo
                  ? `${staticInfo.cpu.physicalCores}C / ${staticInfo.cpu.logicalProcessors}T`
                  : '--',
                mono: true,
              },
              {
                id: 'freq',
                label: t('cpu.frequency'),
                value: `${formatOptionalFreqMhz(sample?.cpu.currentFrequencyMhz)} (${t('cpu.base')} ${formatOptionalFreqMhz(staticInfo?.cpu.baseFrequencyMhz)})`,
                mono: true,
              },
              {
                id: 'utility',
                label: t('cpu.utility'),
                value: formatOptionalPercent(sample?.cpu.utilityPercent),
                mono: true,
              },
              {
                id: 'dpc',
                label: t('cpu.dpcInterrupt'),
                value: `${formatOptionalPercent(sample?.cpu.dpcPercent)} / ${formatOptionalPercent(sample?.cpu.interruptPercent)}`,
                mono: true,
              },
              {
                id: 'cache',
                label: t('cpu.caches'),
                value: staticInfo
                  ? `L1 ${staticInfo.cpu.l1CacheKb}KB · L2 ${staticInfo.cpu.l2CacheKb}KB · L3 ${staticInfo.cpu.l3CacheKb}KB`
                  : '--',
                mono: true,
              },
              {
                id: 'virt',
                label: t('cpu.virtualization'),
                value:
                  staticInfo?.cpu.virtualizationFirmware === true
                    ? t('common:enabled', { defaultValue: 'Enabled' })
                    : staticInfo?.cpu.virtualizationFirmware === false
                      ? t('common:disabled', { defaultValue: 'Disabled' })
                      : '--',
              },
            ]}
          />
        </Panel>
      </div>

      <Panel
        title={t('cpu.perCoreTitle')}
        actions={
          sample ? <AvailabilityBadge availability={sample.cpu.perCoreAvailability} /> : undefined
        }
      >
        {sample && sample.cpu.perCorePercent.length > 0 ? (
          <CoreUsageGrid perCorePercent={sample.cpu.perCorePercent} />
        ) : (
          <div className="py-4 text-center text-xs text-[var(--dt-text-muted)]">
            {t('availability.firstSample')}
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title={t('gpu.title')}
          actions={
            <div className="flex items-center gap-2">
              {sample && sample.gpus.length > 1 ? (
                <Select value={activeGpu?.id ?? ''} onValueChange={(v) => v && onSelectGpuId(v)}>
                  <SelectTrigger className="h-7 w-56 text-xs">
                    <SelectValue>{activeGpu?.name ?? ''}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {sample.gpus.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              ) : null}
              {activeGpu ? <AvailabilityBadge availability={activeGpu.availability} /> : null}
            </div>
          }
        >
          <div className="space-y-4">
            <RealtimeChart
              labels={live.labels}
              min={0}
              max={100}
              unit="%"
              height={190}
              series={[
                {
                  id: 'gpu-util',
                  name: activeGpu?.name ?? t('gpu.title'),
                  data: live.gpuPercent,
                  area: true,
                },
              ]}
            />
            {activeGpu && activeGpu.engines.length > 0 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                {activeGpu.engines.map((eng) => (
                  <div
                    key={eng.engineType}
                    className="space-y-1 rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-[var(--dt-text-secondary)]">
                        {eng.engineType}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--dt-text-primary)]">
                        {eng.utilizationPercent.toFixed(1)}%
                      </span>
                    </div>
                    <Progress value={Math.min(100, eng.utilizationPercent)} />
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </Panel>

        <Panel
          title={t('gpu.details')}
          actions={
            activeGpu?.vendorMetricsSource ? (
              <Badge size="sm" variant="outline">
                {activeGpu.vendorMetricsSource}
              </Badge>
            ) : undefined
          }
        >
          {activeGpu ? (
            <div className="space-y-3">
              {vramPct !== null ? (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--dt-text-secondary)]">{t('gpu.vram')}</span>
                    <span className="font-mono tabular-nums text-[var(--dt-text-primary)]">
                      {formatFileSize(activeGpu.dedicatedVramUsedBytes ?? 0, i18n.language)} /{' '}
                      {formatFileSize(activeGpu.dedicatedVramTotalBytes, i18n.language)}
                    </span>
                  </div>
                  <Progress value={vramPct} />
                </div>
              ) : null}
              <PropertyGrid
                rows={[
                  { id: 'vendor', label: t('gpu.vendor'), value: activeGpu.vendor },
                  {
                    id: 'shared',
                    label: t('gpu.sharedMem'),
                    value: `${activeGpu.sharedMemoryUsedBytes !== null ? formatFileSize(activeGpu.sharedMemoryUsedBytes, i18n.language) : '--'} / ${formatFileSize(activeGpu.sharedMemoryTotalBytes, i18n.language)}`,
                    mono: true,
                  },
                  {
                    id: 'temp',
                    label: t('gpu.temperature'),
                    value:
                      activeGpu.temperatureC !== null
                        ? `${activeGpu.temperatureC.toFixed(1)} °C`
                        : '--',
                    mono: true,
                  },
                  {
                    id: 'power',
                    label: t('gpu.power'),
                    value:
                      activeGpu.powerWatts !== null ? `${activeGpu.powerWatts.toFixed(1)} W` : '--',
                    mono: true,
                  },
                  {
                    id: 'clocks',
                    label: t('gpu.clocks'),
                    value:
                      activeGpu.coreClockMhz !== null
                        ? `${activeGpu.coreClockMhz} / ${activeGpu.memoryClockMhz ?? '--'} MHz`
                        : '--',
                    mono: true,
                  },
                  {
                    id: 'driver',
                    label: t('gpu.driver'),
                    value: activeGpu.driverVersion ?? '--',
                    mono: true,
                  },
                ]}
              />
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
              {t('gpu.noneDetected')}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
