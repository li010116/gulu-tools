import { RefreshCw, Wifi } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { navigateToModule } from '@/app/navigation';
import { DualSeriesChart } from '@/components/charts';
import { PropertyGrid } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import { formatFileSize, formatNetworkRate } from '@/i18n/formatters';
import type {
  MonitorSampleDto,
  NetworkRouteOverviewDto,
  TrafficSummaryResponseDto,
} from '@/shared/ipc';
import type { MonitorLiveRingBuffer } from '../types/monitorTypes';
import { AvailabilityBadge } from '../components/AvailabilityBadge';

export interface NetworkViewProps {
  readonly sample: MonitorSampleDto | null;
  readonly live: MonitorLiveRingBuffer;
  readonly selectedAdapterLuid: number | null;
  readonly showVirtualAdapters: boolean;
  readonly trafficSummary: TrafficSummaryResponseDto | null;
  readonly routeOverview: NetworkRouteOverviewDto | null;
  readonly onSelectAdapter: (luid: number) => void;
  readonly onToggleVirtual: (show: boolean) => void;
  readonly onRefreshRoutes: () => void;
}

export function NetworkView({
  sample,
  live,
  selectedAdapterLuid,
  showVirtualAdapters,
  trafficSummary,
  routeOverview,
  onSelectAdapter,
  onToggleVirtual,
  onRefreshRoutes,
}: NetworkViewProps): ReactElement {
  const { t, i18n } = useTranslation('monitor');
  const navigate = useNavigate();
  const [routeTab, setRouteTab] = useState<'routes' | 'hosts'>('routes');

  const visibleAdapters = (sample?.adapters ?? []).filter(
    (a) => showVirtualAdapters || (!a.isVirtual && !a.isLoopback),
  );
  const selectedAdapter =
    visibleAdapters.find((a) => a.luid === selectedAdapterLuid) ??
    visibleAdapters[0] ??
    sample?.adapters[0] ??
    null;
  const selectedStats =
    sample?.adapterSamples.find((s) => s.luid === selectedAdapter?.luid) ?? null;

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title={t('network.throughputTrend')}
          actions={
            <div className="flex items-center gap-3 text-xs">
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  navigateToModule(navigate, 'process', { view: 'connections', from: 'monitor' })
                }
              >
                {t('actions.viewConnections')}
              </Button>
            </div>
          }
        >
          <DualSeriesChart
            labels={live.labels}
            primaryName={t('network.download')}
            primaryData={live.netDownBps}
            secondaryName={t('network.upload')}
            secondaryData={live.netUpBps}
            height={210}
            formatValue={(v) => formatNetworkRate(v, i18n.language)}
          />
        </Panel>

        <Panel
          title={t('network.trafficSummary')}
          actions={
            trafficSummary?.hasGaps ? (
              <Badge size="sm" variant="warning">
                {t('network.gapsDetected')}
              </Badge>
            ) : undefined
          }
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-2">
                <div className="text-[11px] text-[var(--dt-text-muted)]">
                  {t('network.todayDown')}
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {trafficSummary
                    ? formatFileSize(trafficSummary.todayRxBytes, i18n.language)
                    : '--'}
                </div>
              </div>
              <div className="rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-2">
                <div className="text-[11px] text-[var(--dt-text-muted)]">
                  {t('network.todayUp')}
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {trafficSummary
                    ? formatFileSize(trafficSummary.todayTxBytes, i18n.language)
                    : '--'}
                </div>
              </div>
              <div className="rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-2">
                <div className="text-[11px] text-[var(--dt-text-muted)]">
                  {t('network.monthDown')}
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {trafficSummary
                    ? formatFileSize(trafficSummary.monthRxBytes, i18n.language)
                    : '--'}
                </div>
              </div>
              <div className="rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-2">
                <div className="text-[11px] text-[var(--dt-text-muted)]">
                  {t('network.monthUp')}
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-[var(--dt-text-primary)]">
                  {trafficSummary
                    ? formatFileSize(trafficSummary.monthTxBytes, i18n.language)
                    : '--'}
                </div>
              </div>
            </div>
            <div className="text-[11px] text-[var(--dt-text-muted)]">
              {t('network.trafficAccuracyNote')}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-3">
        <Panel
          title={t('network.adapters')}
          actions={
            <label className="flex items-center gap-1.5 text-xs text-[var(--dt-text-secondary)]">
              <Switch checked={showVirtualAdapters} onCheckedChange={onToggleVirtual} />
              <span>{t('network.showVirtual')}</span>
            </label>
          }
        >
          <div className="space-y-1.5">
            {visibleAdapters.map((adapter) => {
              const stat = sample?.adapterSamples.find((s) => s.luid === adapter.luid);
              const isSelected = adapter.luid === selectedAdapter?.luid;
              return (
                <button
                  key={adapter.luid}
                  type="button"
                  onClick={() => onSelectAdapter(adapter.luid)}
                  className={`w-full rounded-sm border px-2.5 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? 'border-[var(--dt-brand-primary)] bg-[var(--dt-bg-subtle)]'
                      : 'border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] hover:bg-[var(--dt-bg-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-[var(--dt-text-primary)]">
                      {adapter.friendlyName}
                    </span>
                    <Badge size="sm" variant={adapter.isUp ? 'success' : 'outline'}>
                      {adapter.operStatus}
                    </Badge>
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                    <span>{adapter.ipv4Addresses[0] ?? adapter.adapterType}</span>
                    <span>
                      {stat?.downloadBytesPerSec !== null && stat?.downloadBytesPerSec !== undefined
                        ? `↓${formatNetworkRate(stat.downloadBytesPerSec, i18n.language)} ↑${formatNetworkRate(stat.uploadBytesPerSec ?? 0, i18n.language)}`
                        : '--'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel
          className="lg:col-span-2"
          title={selectedAdapter?.friendlyName ?? t('network.adapterDetails')}
          actions={
            selectedStats ? (
              <AvailabilityBadge availability={selectedStats.availability} />
            ) : undefined
          }
        >
          {selectedAdapter ? (
            <div className="space-y-3">
              <PropertyGrid
                rows={[
                  {
                    id: 'desc',
                    label: t('network.description'),
                    value: selectedAdapter.description,
                  },
                  {
                    id: 'mac',
                    label: 'MAC',
                    value: selectedAdapter.macAddress ?? '--',
                    mono: true,
                    copyValue: selectedAdapter.macAddress ?? undefined,
                  },
                  {
                    id: 'ipv4',
                    label: 'IPv4',
                    value: selectedAdapter.ipv4Addresses.join(', ') || '--',
                    mono: true,
                  },
                  {
                    id: 'ipv6',
                    label: 'IPv6',
                    value: selectedAdapter.ipv6Addresses.join(', ') || '--',
                    mono: true,
                  },
                  {
                    id: 'gw',
                    label: t('network.gateways'),
                    value: selectedAdapter.gateways.join(', ') || '--',
                    mono: true,
                  },
                  {
                    id: 'dns',
                    label: 'DNS',
                    value: selectedAdapter.dnsServers.join(', ') || '--',
                    mono: true,
                  },
                  {
                    id: 'link',
                    label: t('network.linkSpeedMtu'),
                    value: `${selectedAdapter.linkSpeedBps ? formatNetworkRate(selectedAdapter.linkSpeedBps / 8, i18n.language, { unit: 'bit' }) : '--'} · MTU ${selectedAdapter.mtu ?? '--'}`,
                    mono: true,
                  },
                  {
                    id: 'totals',
                    label: t('network.sessionCounters'),
                    value: selectedStats
                      ? `RX ${formatFileSize(selectedStats.inBytesTotal, i18n.language)} · TX ${formatFileSize(selectedStats.outBytesTotal, i18n.language)} · Err ${selectedStats.inErrors + selectedStats.outErrors}`
                      : '--',
                    mono: true,
                  },
                ]}
              />

              {sample && sample.wifi.length > 0 ? (
                <div className="space-y-2">
                  {sample.wifi.map((w, idx) => (
                    <div
                      key={`${w.interfaceDescription}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Wifi className="size-3.5 text-[var(--dt-brand-primary)]" />
                        <span className="font-medium">{w.ssid ?? w.interfaceDescription}</span>
                        {w.phyType ? (
                          <Badge size="sm" variant="outline">
                            {w.phyType}
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                        <AvailabilityBadge availability={w.availability} />
                        {w.signalQualityPercent !== null ? (
                          <span>
                            {t('network.signal')}: {w.signalQualityPercent}%
                          </span>
                        ) : null}
                        {w.bssid ? (
                          <span className="text-[var(--dt-text-muted)]">{w.bssid}</span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </Panel>
      </div>

      <Panel
        title={t('network.routingAndHosts')}
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant={routeTab === 'routes' ? 'secondary' : 'ghost'}
              onClick={() => setRouteTab('routes')}
            >
              {t('network.routesTab')} ({routeOverview?.routes.length ?? 0})
            </Button>
            <Button
              size="xs"
              variant={routeTab === 'hosts' ? 'secondary' : 'ghost'}
              onClick={() => setRouteTab('hosts')}
            >
              {t('network.hostsTab')} ({routeOverview?.hosts.length ?? 0})
            </Button>
            <Button size="xs" variant="outline" onClick={onRefreshRoutes}>
              <RefreshCw className="size-3" />
            </Button>
          </div>
        }
        flush
      >
        <div className="max-h-64 overflow-auto">
          {routeTab === 'routes' ? (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] text-[var(--dt-text-secondary)]">
                <tr>
                  <th className="px-3 py-1.5 font-medium">{t('network.family')}</th>
                  <th className="px-3 py-1.5 font-medium">{t('network.destination')}</th>
                  <th className="px-3 py-1.5 font-medium">{t('network.nextHop')}</th>
                  <th className="px-3 py-1.5 font-medium">{t('network.ifIndex')}</th>
                  <th className="px-3 py-1.5 font-medium">{t('network.metric')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dt-border-subtle)] font-mono text-[11px] tabular-nums">
                {(routeOverview?.routes ?? []).map((r, idx) => (
                  <tr key={`${r.destinationPrefix}-${r.interfaceIndex}-${idx}`}>
                    <td className="px-3 py-1.5">{r.family}</td>
                    <td className="px-3 py-1.5">{r.destinationPrefix}</td>
                    <td className="px-3 py-1.5">{r.nextHop}</td>
                    <td className="px-3 py-1.5">{r.interfaceIndex}</td>
                    <td className="px-3 py-1.5">{r.metric}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] text-[var(--dt-text-secondary)]">
                <tr>
                  <th className="px-3 py-1.5 font-medium">IP</th>
                  <th className="px-3 py-1.5 font-medium">{t('network.hostnames')}</th>
                  <th className="px-3 py-1.5 font-medium">{t('network.line')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dt-border-subtle)] font-mono text-[11px]">
                {(routeOverview?.hosts ?? []).map((h) => (
                  <tr key={`${h.lineNumber}-${h.ip}`}>
                    <td className="px-3 py-1.5">{h.ip}</td>
                    <td className="px-3 py-1.5">{h.hostnames.join(', ')}</td>
                    <td className="px-3 py-1.5 tabular-nums text-[var(--dt-text-muted)]">
                      L{h.lineNumber}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Panel>
    </div>
  );
}
