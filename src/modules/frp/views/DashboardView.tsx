import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { RefreshCw, Settings2 } from 'lucide-react';
import { DualSeriesChart } from '@/components/charts';
import { DataGrid } from '@/components/data-display';
import { LoadingState } from '@/components/feedback';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogPopup,
  DialogTitle,
  DialogHeader,
  DialogDescription,
} from '@/components/ui/dialog';
import { SearchInput } from '@/components/ui/input-extras';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useWindowVisibility } from '@/design-system/motion';
import { translateDynamicKey } from '@/i18n';
import { formatNetworkRate, formatNumber, formatTime } from '@/i18n/formatters';
import {
  invokeFrpFetchProxyTraffic,
  type FrpsDashboardSnapshotDto,
  type FrpsProxyDto,
  type FrpsTrafficDto,
} from '@/shared/ipc';
import { normalizeAppError } from '@/shared/errors';
import { useLocaleStore } from '@/stores';
import { useFrpStore } from '../stores/useFrpStore';
import { dailyTraffic, proxyKey, type TrafficSample } from '../utils/dashboard';
import { formatFrpBytes, formatFrpDateTime, formatFrpErrorMessage } from '../utils/frpFormatters';

const intervals = [0, 5, 10, 30, 60];
const bytes = (value?: number | null) => (value == null ? '—' : formatFrpBytes(value));

export function DashboardView(): ReactElement {
  const { t } = useTranslation('frp');
  const servers = useFrpStore((s) => s.servers).filter((server) => server.dashboard?.enabled);
  const selected = useFrpStore((s) => s.selectedServerId);
  const select = useFrpStore((s) => s.setSelectedServerId);
  const setTab = useFrpStore((s) => s.setActiveTab);
  const loading = useFrpStore((s) => s.loading);
  const server = servers.find((item) => item.id === selected) ?? servers[0];
  useEffect(() => {
    if (server && selected !== server.id) select(server.id);
  }, [server, selected, select]);
  const configure = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        if (server) select(server.id);
        setTab('servers');
      }}
    >
      <Settings2 />
      {t('overview.configureServer')}
    </Button>
  );
  if (!server)
    return loading ? (
      <LoadingState />
    ) : (
      <Panel title={t('monitoring.frpsDashboardTitle')} actions={configure}>
        <p className="text-sm text-muted-foreground">{t('dashboard.configure')}</p>
      </Panel>
    );
  return (
    <div className="space-y-(--dt-space-section)">
      <div className="flex flex-wrap items-center gap-(--dt-space-inline)">
        <Select
          value={server.id}
          onValueChange={(id) => {
            if (id) select(id);
          }}
        >
          <SelectTrigger className="w-auto max-w-xs" aria-label={t('servers.fields.name')}>
            <SelectValue>{server.name}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {servers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <span className="break-all font-mono text-xs text-muted-foreground">
          {server.dashboard?.useTls ? 'https' : 'http'}://{server.dashboard?.addr}:
          {server.dashboard?.port}
        </span>
        <div className="ml-auto">{configure}</div>
      </div>
      <ServerMonitor key={server.id + ':' + server.updatedAtMs} serverId={server.id} />
    </div>
  );
}

export function ServerMonitor({ serverId }: { readonly serverId: string }): ReactElement {
  const { t } = useTranslation('frp');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const visible = useWindowVisibility();
  const interval = useFrpStore((s) => s.dashboardInterval);
  const setIntervalSeconds = useFrpStore((s) => s.setDashboardInterval);
  const fetchSnapshot = useFrpStore((s) => s.fetchServerDashboard);
  const snapshot = useFrpStore((s) => s.dashboardByServer[serverId]);
  const history = useFrpStore((s) => s.dashboardHistory[serverId]);
  const [refresh, setRefresh] = useState(0);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    let disposed = false;
    let timer: number;
    const poll = async () => {
      let retry = true;
      setPending(true);
      try {
        await fetchSnapshot(serverId);
        if (!disposed) setError(null);
      } catch (err) {
        const failure = normalizeAppError(err);
        retry =
          failure.code !== 'INVALID_ARGUMENT' && failure.messageKey !== 'frp:dashboard.authFailed';
        if (!disposed) setError(formatFrpErrorMessage(failure));
      } finally {
        if (!disposed) {
          setPending(false);
          if (retry && interval > 0) timer = window.setTimeout(() => void poll(), interval * 1000);
        }
      }
    };
    timer = window.setTimeout(() => void poll(), 0);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [visible, serverId, interval, refresh, fetchSnapshot]);
  const intervalLabel = (sec: number) =>
    sec === 0
      ? t('dashboard.manual')
      : t('dashboard.every', { seconds: formatNumber(sec, locale) });
  const count = (n?: number | null) => (n == null ? '—' : formatNumber(n, locale));
  return (
    <>
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            {t('monitoring.frpsDashboardTitle')}
            <Badge variant={error ? 'warning' : snapshot ? 'success' : 'secondary'}>
              {error
                ? t('dashboard.unavailable')
                : snapshot
                  ? t('dashboard.connected')
                  : t('dashboard.connecting')}
            </Badge>
          </span>
        }
        actions={
          <>
            {snapshot ? (
              <span className="text-xs tabular-nums text-muted-foreground">
                {t('dashboard.updated', { time: formatFrpDateTime(snapshot.fetchedAtMs) })}
              </span>
            ) : null}
            <Select
              value={interval}
              onValueChange={(sec) => {
                if (sec != null) setIntervalSeconds(sec);
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-auto min-w-28"
                aria-label={t('dashboard.interval')}
              >
                <SelectValue>{intervalLabel(interval)}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {intervals.map((sec) => (
                  <SelectItem value={sec} key={sec}>
                    {intervalLabel(sec)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setRefresh((n) => n + 1)}
            >
              <RefreshCw />
              {translateDynamicKey('common:actions.refresh')}
            </Button>
          </>
        }
      >
        {error ? (
          <Alert variant="warning">
            <AlertDescription>
              {error} {snapshot ? t('dashboard.stale') : null}
            </AlertDescription>
          </Alert>
        ) : null}
        {!snapshot && !error ? <LoadingState /> : null}
        {snapshot ? (
          <dl className="grid grid-cols-2 gap-(--dt-space-panel) py-2 md:grid-cols-3 xl:grid-cols-6">
            {[
              [t('monitoring.serverVersion'), snapshot.version ?? '—'],
              [t('dashboard.clients'), count(snapshot.clientCounts)],
              [t('monitoring.curConns'), count(snapshot.curConns)],
              [
                t('dashboard.onlineProxies'),
                snapshot.missingTypes.length
                  ? '—'
                  : count(snapshot.proxies.filter((p) => p.status === 'online').length),
              ],
              [t('dashboard.totalIn'), bytes(snapshot.totalTrafficIn)],
              [t('dashboard.totalOut'), bytes(snapshot.totalTrafficOut)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 truncate text-lg font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {history?.length ? <TrafficChart history={history} stale={Boolean(error)} /> : null}
      </Panel>
      {snapshot ? <ProxyTable snapshot={snapshot} /> : null}
    </>
  );
}

function TrafficChart({ history, stale }: { history: readonly TrafficSample[]; stale: boolean }) {
  const { t } = useTranslation('frp');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [rates, setRates] = useState(true);
  const last = history.at(-1);
  const rate = (v?: number | null) => (v == null || stale ? '—' : formatNetworkRate(v, locale));
  const incoming = history.map((p) => (rates ? p.inRate : p.incoming));
  const outgoing = history.map((p) => (rates ? p.outRate : p.outgoing));
  const hasLine = [incoming, outgoing].some((series) =>
    series.some((v, i) => v != null && series[i - 1] != null),
  );
  return (
    <section className="mt-2 border-t pt-(--dt-space-panel)">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="xs"
          variant={rates ? 'default' : 'outline'}
          aria-pressed={rates}
          onClick={() => setRates(true)}
        >
          {t('dashboard.rates')}
        </Button>
        <Button
          size="xs"
          variant={!rates ? 'default' : 'outline'}
          aria-pressed={!rates}
          onClick={() => setRates(false)}
        >
          {t('dashboard.history')}
        </Button>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {t('dashboard.incoming')}{' '}
          <strong className="text-foreground">{rate(last?.inRate)}</strong> ·{' '}
          {t('dashboard.outgoing')}{' '}
          <strong className="text-foreground">{rate(last?.outRate)}</strong>
        </span>
      </div>
      {hasLine ? (
        <DualSeriesChart
          height={185}
          labels={history.map((p) => formatTime(p.time, locale, { showSeconds: true }))}
          primaryName={t('dashboard.incoming')}
          primaryData={incoming}
          secondaryName={t('dashboard.outgoing')}
          secondaryData={outgoing}
          formatValue={rates ? (v) => formatNetworkRate(v, locale) : formatFrpBytes}
        />
      ) : (
        <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
          {last?.incoming == null && last?.outgoing == null
            ? t('dashboard.noCounters')
            : t('dashboard.waitSamples')}
        </div>
      )}
    </section>
  );
}

function ProxyTable({ snapshot }: { snapshot: FrpsDashboardSnapshotDto }) {
  const { t } = useTranslation('frp');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [search, setSearch] = useState('');
  const [activeRow, setActiveRow] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const proxy = snapshot.proxies.find((p) => proxyKey(p) === selected);
  const columns = useMemo<ColumnDef<FrpsProxyDto>[]>(
    () => [
      {
        accessorKey: 'name',
        header: t('proxies.fields.name'),
        size: 204,
        cell: ({ row }) => (
          <Button
            variant="link"
            size="xs"
            className="max-w-full px-0 underline"
            title={row.original.name}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.stopPropagation();
            }}
            onClick={() => setSelected(proxyKey(row.original))}
          >
            <span className="truncate">{row.original.name}</span>
          </Button>
        ),
      },
      {
        accessorKey: 'proxyType',
        header: t('proxies.fields.type'),
        size: 105,
        cell: ({ row }) => row.original.proxyType.toUpperCase(),
      },
      {
        accessorKey: 'remotePort',
        header: t('proxies.fields.remotePort'),
        size: 114,
        cell: ({ row }) => row.original.remotePort ?? '—',
      },
      {
        accessorKey: 'status',
        header: t('dashboard.status'),
        size: 108,
        cell: ({ row }) => {
          const status = row.original.status;
          return (
            <Badge variant={status === 'online' ? 'success' : 'secondary'}>
              {status === 'online'
                ? t('dashboard.online')
                : status === 'offline'
                  ? t('dashboard.offline')
                  : t('processState.unknown')}
            </Badge>
          );
        },
      },
      {
        accessorKey: 'curConns',
        header: t('monitoring.curConns'),
        size: 128,
        cell: ({ row }) =>
          row.original.curConns == null ? '—' : formatNumber(row.original.curConns, locale),
      },
      {
        accessorKey: 'todayTrafficIn',
        header: t('dashboard.todayIn'),
        size: 145,
        cell: ({ row }) => bytes(row.original.todayTrafficIn),
      },
      {
        accessorKey: 'todayTrafficOut',
        header: t('dashboard.todayOut'),
        size: 145,
        cell: ({ row }) => bytes(row.original.todayTrafficOut),
      },
    ],
    [t, locale],
  );
  const filtered = useMemo(
    () =>
      snapshot.proxies.filter((p) =>
        [p.name, p.proxyType, String(p.remotePort ?? '')].some((v) =>
          v.toLowerCase().includes(search.trim().toLowerCase()),
        ),
      ),
    [snapshot.proxies, search],
  );
  return (
    <Panel
      title={t('dashboard.proxies', { total: formatNumber(filtered.length, locale) })}
      actions={
        <SearchInput
          onSearch={setSearch}
          placeholder={t('dashboard.search')}
          aria-label={t('dashboard.search')}
        />
      }
      flush
    >
      {snapshot.missingTypes.length ? (
        <Alert variant="warning">
          <AlertDescription>
            {t('dashboard.partial', { types: snapshot.missingTypes.join(', ').toUpperCase() })}
          </AlertDescription>
        </Alert>
      ) : null}
      <DataGrid
        className="h-72 rounded-none border-0 tabular-nums"
        data={filtered}
        columns={columns}
        getRowId={proxyKey}
        activeRowId={activeRow}
        onActivateRow={(row) => setActiveRow(proxyKey(row))}
        onDoubleClickRow={(p) => setSelected(proxyKey(p))}
        emptyTitle={
          search
            ? t('dashboard.noResults')
            : snapshot.missingTypes.length
              ? t('dashboard.unavailable')
              : t('dashboard.empty')
        }
      />
      {proxy ? (
        <ProxyDetail
          key={selected}
          proxy={proxy}
          snapshot={snapshot}
          close={() => setSelected(null)}
        />
      ) : null}
    </Panel>
  );
}

function ProxyDetail({
  proxy,
  snapshot,
  close,
}: {
  proxy: FrpsProxyDto;
  snapshot: FrpsDashboardSnapshotDto;
  close: () => void;
}) {
  const { t } = useTranslation('frp');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const visible = useWindowVisibility();
  const [traffic, setTraffic] = useState<FrpsTrafficDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const { signal } = controller;
    void invokeFrpFetchProxyTraffic(snapshot.serverId, proxy.name, { signal })
      .then((result) => {
        if (!signal.aborted) {
          setTraffic(result);
          setError(null);
        }
      })
      .catch((err) => {
        if (!signal.aborted) setError(formatFrpErrorMessage(err));
      });
    return () => controller.abort();
  }, [proxy.name, snapshot.serverId, snapshot.fetchedAtMs, retry, visible]);
  const days = traffic ? dailyTraffic(traffic) : [];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="break-all">{proxy.name}</DialogTitle>
          <DialogDescription>
            {proxy.proxyType.toUpperCase()} · {t('proxies.fields.remotePort')}{' '}
            {proxy.remotePort ?? '—'} · {t('monitoring.curConns')}{' '}
            {proxy.curConns == null ? '—' : formatNumber(proxy.curConns, locale)}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[65vh] space-y-3 overflow-auto px-(--dt-space-panel) pb-(--dt-space-panel)">
          <div className="flex flex-wrap gap-4 text-sm tabular-nums">
            <span>
              {t('dashboard.todayIn')} <strong>{bytes(proxy.todayTrafficIn)}</strong>
            </span>
            <span>
              {t('dashboard.todayOut')} <strong>{bytes(proxy.todayTrafficOut)}</strong>
            </span>
          </div>
          <h4 className="text-sm font-semibold">{t('dashboard.daily')}</h4>
          {error ? (
            <Alert variant="warning">
              <AlertDescription>
                {error}{' '}
                <Button size="xs" variant="outline" onClick={() => setRetry((n) => n + 1)}>
                  {translateDynamicKey('common:actions.refresh')}
                </Button>
              </AlertDescription>
            </Alert>
          ) : traffic ? (
            <DualSeriesChart
              labels={days.map((day) =>
                day.daysAgo
                  ? t('dashboard.daysAgo', { days: formatNumber(day.daysAgo, locale) })
                  : t('dashboard.today'),
              )}
              primaryName={t('dashboard.incoming')}
              secondaryName={t('dashboard.outgoing')}
              primaryData={days.map((p) => p.incoming)}
              secondaryData={days.map((p) => p.outgoing)}
              formatValue={formatFrpBytes}
            />
          ) : (
            <LoadingState />
          )}
        </div>
      </DialogPopup>
    </Dialog>
  );
}
