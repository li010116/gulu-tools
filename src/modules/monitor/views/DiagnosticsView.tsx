import { Activity, Play, Plus, Route, Square, Trash2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { RealtimeChart } from '@/components/charts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatLatencyMs, formatPacketLoss } from '@/i18n/formatters';
import {
  invokeMonitorResolveBestRoute,
  type DnsLookupResultDto,
  type PingSummaryResultDto,
  type QualityTargetDto,
  type QualityTargetStatusDto,
  type RouteEntryInfoDto,
  type TcpCheckResultDto,
  type TracerouteResultDto,
} from '@/shared/ipc';

export interface DiagnosticsViewProps {
  readonly pingResult: PingSummaryResultDto | null;
  readonly pingRunning: boolean;
  readonly tcpResult: TcpCheckResultDto | null;
  readonly tcpRunning: boolean;
  readonly dnsResult: DnsLookupResultDto | null;
  readonly dnsRunning: boolean;
  readonly tracerouteResult: TracerouteResultDto | null;
  readonly tracerouteRunning: boolean;
  readonly qualityTargets: readonly QualityTargetStatusDto[];
  readonly onRunPing: (host: string, count: number, timeoutMs: number) => void;
  readonly onCancelDiag: (taskKey: 'ping' | 'traceroute') => void;
  readonly onRunTcpCheck: (host: string, port: number, timeoutMs: number) => void;
  readonly onRunDns: (domain: string, recordType: string, customServer: string) => void;
  readonly onRunTraceroute: (host: string, maxHops: number, resolveHostnames: boolean) => void;
  readonly onSaveQualityTarget: (target: QualityTargetDto) => void;
  readonly onDeleteQualityTarget: (targetId: string) => void;
}

const DNS_RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SOA', 'PTR', 'SRV', 'CAA'];

export function DiagnosticsView({
  pingResult,
  pingRunning,
  tcpResult,
  tcpRunning,
  dnsResult,
  dnsRunning,
  tracerouteResult,
  tracerouteRunning,
  qualityTargets,
  onRunPing,
  onCancelDiag,
  onRunTcpCheck,
  onRunDns,
  onRunTraceroute,
  onSaveQualityTarget,
  onDeleteQualityTarget,
}: DiagnosticsViewProps): ReactElement {
  const { t, i18n } = useTranslation('monitor');

  const [pingHost, setPingHost] = useState('127.0.0.1');
  const [pingCount, setPingCount] = useState('4');

  const [tcpHost, setTcpHost] = useState('127.0.0.1');
  const [tcpPort, setTcpPort] = useState('443');

  const [dnsDomain, setDnsDomain] = useState('example.com');
  const [dnsType, setDnsType] = useState('A');
  const [dnsServer, setDnsServer] = useState('');

  const [traceHost, setTraceHost] = useState('1.1.1.1');
  const [traceResolve, setTraceResolve] = useState(true);
  const [bestRouteHost, setBestRouteHost] = useState('1.1.1.1');
  const [bestRoute, setBestRoute] = useState<RouteEntryInfoDto | null>(null);

  const [qtLabel, setQtLabel] = useState('');
  const [qtHost, setQtHost] = useState('');
  const [qtMode, setQtMode] = useState<'icmp' | 'tcp'>('icmp');
  const [qtPort, setQtPort] = useState('443');

  const handleBestRoute = async () => {
    try {
      const res = await invokeMonitorResolveBestRoute(bestRouteHost);
      setBestRoute(res);
    } catch {
      setBestRoute(null);
    }
  };

  const handleAddTarget = () => {
    if (!qtLabel.trim() || !qtHost.trim()) {
      return;
    }
    onSaveQualityTarget({
      id: '',
      label: qtLabel.trim(),
      host: qtHost.trim(),
      mode: qtMode,
      port: qtMode === 'tcp' ? Number.parseInt(qtPort, 10) || 443 : null,
      intervalSeconds: 10,
      enabled: true,
      createdAtMs: Date.now(),
    });
    setQtLabel('');
    setQtHost('');
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-2">
        <Panel title={t('diag.pingTitle')}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={pingHost}
                onChange={(e) => setPingHost(e.target.value)}
                placeholder={t('diag.hostPlaceholder')}
                className="min-w-44 flex-1"
              />
              <Input
                value={pingCount}
                onChange={(e) => setPingCount(e.target.value)}
                className="w-20 font-mono"
                type="number"
                min={1}
                max={30}
              />
              {pingRunning ? (
                <Button size="sm" variant="destructive" onClick={() => onCancelDiag('ping')}>
                  <Square className="mr-1 size-3" />
                  {t('actions.cancel')}
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => onRunPing(pingHost, Number.parseInt(pingCount, 10) || 4, 2000)}
                >
                  <Play className="mr-1 size-3" />
                  {t('diag.runPing')}
                </Button>
              )}
            </div>

            {pingResult ? (
              <div className="space-y-2.5 text-xs">
                {pingResult.error ? (
                  <Badge variant="error">{pingResult.error}</Badge>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums sm:grid-cols-5">
                      <div>
                        <span className="text-[var(--dt-text-muted)]">{t('diag.loss')}: </span>
                        <span>{formatPacketLoss(pingResult.lossPercent, i18n.language)}</span>
                      </div>
                      <div>
                        <span className="text-[var(--dt-text-muted)]">Min: </span>
                        <span>
                          {pingResult.minMs !== null
                            ? formatLatencyMs(pingResult.minMs, i18n.language)
                            : '--'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--dt-text-muted)]">Avg: </span>
                        <span>
                          {pingResult.avgMs !== null
                            ? formatLatencyMs(pingResult.avgMs, i18n.language)
                            : '--'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--dt-text-muted)]">P95: </span>
                        <span>
                          {pingResult.p95Ms !== null
                            ? formatLatencyMs(pingResult.p95Ms, i18n.language)
                            : '--'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--dt-text-muted)]">Max: </span>
                        <span>
                          {pingResult.maxMs !== null
                            ? formatLatencyMs(pingResult.maxMs, i18n.language)
                            : '--'}
                        </span>
                      </div>
                    </div>
                    <RealtimeChart
                      labels={pingResult.probes.map((p) => `#${p.seq}`)}
                      series={[
                        {
                          id: 'ping-rtt',
                          name: 'RTT (ms)',
                          data: pingResult.probes.map((p) => p.rttMs),
                          area: true,
                        },
                      ]}
                      height={140}
                      unit=" ms"
                      showLegend={false}
                    />
                  </>
                )}
              </div>
            ) : null}
          </div>
        </Panel>

        <Panel title={t('diag.tcpAndRouteTitle')}>
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--dt-text-secondary)]">
                {t('diag.tcpPortCheck')}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={tcpHost}
                  onChange={(e) => setTcpHost(e.target.value)}
                  placeholder={t('diag.hostPlaceholder')}
                  className="min-w-40 flex-1"
                />
                <Input
                  value={tcpPort}
                  onChange={(e) => setTcpPort(e.target.value)}
                  type="number"
                  min={1}
                  max={65535}
                  className="w-24 font-mono"
                />
                <Button
                  size="sm"
                  disabled={tcpRunning}
                  onClick={() => onRunTcpCheck(tcpHost, Number.parseInt(tcpPort, 10) || 443, 3000)}
                >
                  {t('diag.checkPort')}
                </Button>
              </div>
              {tcpResult ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant={tcpResult.connected ? 'success' : 'error'}>
                    {tcpResult.connected ? t('diag.reachable') : t('diag.unreachable')}
                  </Badge>
                  <span className="font-mono tabular-nums text-[var(--dt-text-secondary)]">
                    {tcpResult.resolvedIp ?? tcpResult.host}:{tcpResult.port}
                  </span>
                  {tcpResult.latencyMs !== null ? (
                    <span className="font-mono tabular-nums">
                      {formatLatencyMs(tcpResult.latencyMs, i18n.language)}
                    </span>
                  ) : null}
                  {tcpResult.error ? (
                    <span className="text-[var(--dt-status-danger)]">{tcpResult.error}</span>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="space-y-2 border-t border-[var(--dt-border-subtle)] pt-3">
              <div className="text-xs font-medium text-[var(--dt-text-secondary)]">
                {t('diag.bestRouteLookup')}
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={bestRouteHost}
                  onChange={(e) => setBestRouteHost(e.target.value)}
                  placeholder={t('diag.hostPlaceholder')}
                  className="flex-1"
                />
                <Button size="sm" variant="outline" onClick={() => void handleBestRoute()}>
                  <Route className="mr-1 size-3" />
                  {t('diag.resolveRoute')}
                </Button>
              </div>
              {bestRoute ? (
                <div className="font-mono text-[11px] tabular-nums text-[var(--dt-text-secondary)]">
                  {bestRoute.destinationPrefix} → {bestRoute.nextHop} (IF #
                  {bestRoute.interfaceIndex} · metric {bestRoute.metric})
                </div>
              ) : null}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-2">
        <Panel title={t('diag.dnsTitle')}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={dnsDomain}
                onChange={(e) => setDnsDomain(e.target.value)}
                placeholder="example.com"
                className="min-w-40 flex-1"
              />
              <Select value={dnsType} onValueChange={(v) => v && setDnsType(v)}>
                <SelectTrigger className="h-8 w-24 font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {DNS_RECORD_TYPES.map((rt) => (
                    <SelectItem key={rt} value={rt}>
                      {rt}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <Input
                value={dnsServer}
                onChange={(e) => setDnsServer(e.target.value)}
                placeholder={t('diag.customDnsPlaceholder')}
                className="w-36 font-mono"
              />
              <Button
                size="sm"
                disabled={dnsRunning}
                onClick={() => onRunDns(dnsDomain, dnsType, dnsServer)}
              >
                {t('diag.lookupDns')}
              </Button>
            </div>

            {dnsResult ? (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <Badge variant={dnsResult.rcode === 'NOERROR' ? 'success' : 'warning'}>
                    {dnsResult.rcode}
                  </Badge>
                  <span>{dnsResult.serverUsed}</span>
                  <span>({dnsResult.transport})</span>
                  <span className="tabular-nums">
                    {formatLatencyMs(dnsResult.latencyMs, i18n.language)}
                  </span>
                </div>
                {dnsResult.error ? (
                  <div className="text-[var(--dt-status-danger)]">{dnsResult.error}</div>
                ) : (
                  <div className="max-h-48 overflow-auto rounded-sm border border-[var(--dt-border-subtle)]">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)]">
                        <tr>
                          <th className="px-2 py-1">{t('diag.dnsName')}</th>
                          <th className="px-2 py-1">{t('diag.dnsType')}</th>
                          <th className="px-2 py-1">TTL</th>
                          <th className="px-2 py-1">{t('diag.dnsValue')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--dt-border-subtle)]">
                        {dnsResult.answers.map((ans, idx) => (
                          <tr key={`${ans.name}-${idx}`}>
                            <td className="px-2 py-1">{ans.name}</td>
                            <td className="px-2 py-1">{ans.recordType}</td>
                            <td className="px-2 py-1 tabular-nums">{ans.ttl}</td>
                            <td className="break-all px-2 py-1">{ans.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </Panel>

        <Panel title={t('diag.tracerouteTitle')}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={traceHost}
                onChange={(e) => setTraceHost(e.target.value)}
                placeholder={t('diag.hostPlaceholder')}
                className="min-w-40 flex-1"
              />
              <label className="flex items-center gap-1.5 text-xs text-[var(--dt-text-secondary)]">
                <Switch checked={traceResolve} onCheckedChange={setTraceResolve} />
                <span>PTR</span>
              </label>
              {tracerouteRunning ? (
                <Button size="sm" variant="destructive" onClick={() => onCancelDiag('traceroute')}>
                  <Square className="mr-1 size-3" />
                  {t('actions.cancel')}
                </Button>
              ) : (
                <Button size="sm" onClick={() => onRunTraceroute(traceHost, 20, traceResolve)}>
                  <Activity className="mr-1 size-3" />
                  {t('diag.runTraceroute')}
                </Button>
              )}
            </div>

            {tracerouteResult ? (
              <div className="max-h-52 overflow-auto rounded-sm border border-[var(--dt-border-subtle)]">
                <table className="w-full text-left font-mono text-[11px] tabular-nums">
                  <thead className="sticky top-0 border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)]">
                    <tr>
                      <th className="px-2 py-1">Hop</th>
                      <th className="px-2 py-1">IP / Host</th>
                      <th className="px-2 py-1">Avg RTT</th>
                      <th className="px-2 py-1">{t('diag.loss')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--dt-border-subtle)]">
                    {tracerouteResult.hops.map((hop) => (
                      <tr key={hop.hop}>
                        <td className="px-2 py-1">{hop.hop}</td>
                        <td className="px-2 py-1">
                          {hop.ip ? (hop.hostname ? `${hop.hostname} (${hop.ip})` : hop.ip) : '*'}
                        </td>
                        <td className="px-2 py-1">
                          {hop.avgMs !== null ? formatLatencyMs(hop.avgMs, i18n.language) : '*'}
                        </td>
                        <td className="px-2 py-1">
                          {formatPacketLoss(hop.lossPercent, i18n.language)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </Panel>
      </div>

      <Panel
        title={t('quality.title')}
        actions={
          <span className="text-[11px] text-[var(--dt-text-muted)]">{t('quality.note')}</span>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={qtLabel}
              onChange={(e) => setQtLabel(e.target.value)}
              placeholder={t('quality.labelPlaceholder')}
              className="w-36"
            />
            <Input
              value={qtHost}
              onChange={(e) => setQtHost(e.target.value)}
              placeholder={t('diag.hostPlaceholder')}
              className="min-w-44 flex-1"
            />
            <Select value={qtMode} onValueChange={(v) => v && setQtMode(v as 'icmp' | 'tcp')}>
              <SelectTrigger className="h-8 w-24 text-xs">
                <SelectValue>{qtMode.toUpperCase()}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="icmp">ICMP</SelectItem>
                <SelectItem value="tcp">TCP</SelectItem>
              </SelectPopup>
            </Select>
            {qtMode === 'tcp' ? (
              <Input
                value={qtPort}
                onChange={(e) => setQtPort(e.target.value)}
                type="number"
                className="w-20 font-mono"
              />
            ) : null}
            <Button size="sm" onClick={handleAddTarget}>
              <Plus className="mr-1 size-3" />
              {t('quality.addTarget')}
            </Button>
          </div>

          {qualityTargets.length === 0 ? (
            <div className="py-3 text-xs text-[var(--dt-text-muted)]">{t('quality.empty')}</div>
          ) : (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
              {qualityTargets.map((target) => (
                <div
                  key={target.targetId}
                  className="flex items-center justify-between gap-2 rounded-sm border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{target.label}</span>
                      <Badge
                        size="sm"
                        variant={
                          target.reachable === true
                            ? 'success'
                            : target.reachable === false
                              ? 'error'
                              : 'outline'
                        }
                      >
                        {target.mode.toUpperCase()}
                      </Badge>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                      {target.host}
                      {target.port ? `:${target.port}` : ''} ·{' '}
                      {target.lastLatencyMs !== null
                        ? formatLatencyMs(target.lastLatencyMs, i18n.language)
                        : '--'}{' '}
                      ({formatPacketLoss(target.lossPercent, i18n.language)})
                    </div>
                  </div>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => onDeleteQualityTarget(target.targetId)}
                    aria-label={t('actions.delete')}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
