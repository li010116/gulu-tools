import { Battery, Cpu, Thermometer } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { PropertyGrid } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Panel } from '@/components/ui/panel';
import { Progress } from '@/components/ui/progress';
import { translateDynamicKey } from '@/i18n';
import { formatDuration } from '@/i18n/formatters';
import type { MonitorSampleDto, MonitorStaticInfoDto } from '@/shared/ipc';
import { AvailabilityBadge } from '../components/AvailabilityBadge';

export interface HardwarePowerViewProps {
  readonly sample: MonitorSampleDto | null;
  readonly staticInfo: MonitorStaticInfoDto | null;
}

export function HardwarePowerView({ sample, staticInfo }: HardwarePowerViewProps): ReactElement {
  const { t, i18n } = useTranslation('monitor');
  const hw = staticInfo?.systemHardware ?? null;
  const pwr = sample?.power ?? null;

  const healthPct =
    pwr && pwr.maxCapacityMwh && pwr.maxCapacityMwh > 0 && pwr.remainingCapacityMwh !== null
      ? Math.min(100, Math.round((pwr.remainingCapacityMwh / pwr.maxCapacityMwh) * 100))
      : null;

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-2">
        <Panel
          title={
            <span className="flex items-center gap-1.5">
              <Cpu className="size-3.5 text-[var(--dt-brand-primary)]" />
              <span>{t('hardware.systemBoard')}</span>
            </span>
          }
        >
          <PropertyGrid
            rows={[
              {
                id: 'host',
                label: t('hardware.hostName'),
                value: hw?.hostName ?? '--',
                mono: true,
              },
              {
                id: 'os',
                label: t('hardware.os'),
                value: hw ? `${hw.osName} (${hw.osVersion} · ${hw.osBuild})` : '--',
              },
              {
                id: 'system',
                label: t('hardware.systemModel'),
                value:
                  [hw?.systemManufacturer, hw?.systemProduct].filter(Boolean).join(' ') || '--',
              },
              {
                id: 'board',
                label: t('hardware.motherboard'),
                value:
                  [hw?.motherboardManufacturer, hw?.motherboardProduct].filter(Boolean).join(' ') ||
                  '--',
              },
              {
                id: 'bios',
                label: 'BIOS / UEFI',
                value:
                  [hw?.biosVendor, hw?.biosVersion, hw?.biosReleaseDate]
                    .filter(Boolean)
                    .join(' · ') || '--',
                mono: true,
              },
            ]}
          />
        </Panel>

        <Panel
          title={
            <span className="flex items-center gap-1.5">
              <Battery className="size-3.5 text-[var(--dt-status-success)]" />
              <span>{t('power.title')}</span>
            </span>
          }
          actions={pwr ? <AvailabilityBadge availability={pwr.availability} /> : undefined}
        >
          <div className="space-y-3">
            {pwr?.hasBattery && pwr.chargePercent !== null ? (
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span>{translateDynamicKey(`monitor:power.status.${pwr.chargingStatus}`)}</span>
                  <span className="font-mono font-semibold tabular-nums">{pwr.chargePercent}%</span>
                </div>
                <Progress value={pwr.chargePercent} />
              </div>
            ) : null}

            <PropertyGrid
              rows={[
                {
                  id: 'ac',
                  label: t('power.acLine'),
                  value:
                    pwr?.acOnline === true
                      ? t('power.acOnline')
                      : pwr?.acOnline === false
                        ? t('power.onBattery')
                        : '--',
                },
                {
                  id: 'remainingTime',
                  label: t('power.estimatedTime'),
                  value:
                    pwr?.estimatedRemainingSeconds !== null &&
                    pwr?.estimatedRemainingSeconds !== undefined
                      ? formatDuration(pwr.estimatedRemainingSeconds * 1000, i18n.language)
                      : '--',
                  mono: true,
                },
                {
                  id: 'capacity',
                  label: t('power.capacity'),
                  value:
                    pwr?.maxCapacityMwh !== null && pwr?.maxCapacityMwh !== undefined
                      ? `${pwr.remainingCapacityMwh ?? '--'} / ${pwr.maxCapacityMwh} mWh${healthPct !== null ? ` (${healthPct}%)` : ''}`
                      : '--',
                  mono: true,
                },
                {
                  id: 'rate',
                  label: t('power.chargeRate'),
                  value:
                    pwr?.chargeRateMw !== null && pwr?.chargeRateMw !== undefined
                      ? `${(pwr.chargeRateMw / 1000).toFixed(2)} W`
                      : '--',
                  mono: true,
                },
              ]}
            />
            {pwr?.noteKey ? (
              <div className="text-[11px] text-[var(--dt-text-muted)]">
                {translateDynamicKey(pwr.noteKey)}
              </div>
            ) : null}
          </div>
        </Panel>
      </div>

      <Panel
        title={
          <span className="flex items-center gap-1.5">
            <Thermometer className="size-3.5 text-[var(--dt-status-warning)]" />
            <span>{t('sensors.title')}</span>
          </span>
        }
        flush
      >
        <div className="divide-y divide-[var(--dt-border-subtle)]">
          {(sample?.sensors ?? []).map((sensor) => (
            <div
              key={sensor.id}
              className="flex flex-wrap items-center justify-between gap-2 px-(--dt-space-panel) py-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[var(--dt-text-primary)]">{sensor.label}</span>
                  <Badge size="sm" variant="outline">
                    {sensor.source}
                  </Badge>
                </div>
                {sensor.noteKey ? (
                  <div className="text-[11px] text-[var(--dt-text-muted)]">
                    {translateDynamicKey(sensor.noteKey)}
                  </div>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <AvailabilityBadge availability={sensor.availability} />
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {sensor.value !== null ? `${sensor.value.toFixed(1)} ${sensor.unit}` : '--'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
