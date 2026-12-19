'use client';

import type {
  ColumnDef,
  ColumnOrderState,
  ColumnPinningState,
  SortingState,
  VisibilityState,
} from '@tanstack/react-table';
import {
  Activity,
  BookmarkPlus,
  Download,
  ExternalLink,
  SearchCheck,
  Send,
  ShieldOff,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { navigateToModule } from '@/app/navigation';
import { Icon } from '@/components/icons';
import { ColumnManager, DataGrid, FilterBar, TableToolbar } from '@/components/data-display';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/button-extras';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { formatDateTime } from '@/i18n/formatters';
import type { AppError } from '@/shared/errors';
import type { NetworkEndpointDto } from '@/shared/ipc';
import { PortStatusBadge } from '../components/ProcessBadges';

export interface PortsAndConnectionsViewProps {
  readonly mode: 'ports' | 'connections';
  readonly endpoints: readonly NetworkEndpointDto[];
  readonly loading: boolean;
  readonly error: AppError | null;
  readonly selectedPid: number | null;
  readonly initialPortFilter?: string;
  readonly onRetry: () => void;
  readonly onInspectPid: (pid: number) => void;
  readonly onDiagnosePort: (port: number) => void;
  readonly onRequestReleasePort: (endpoint: NetworkEndpointDto) => void;
  readonly onWatchPort: (endpoint: NetworkEndpointDto) => void;
  readonly onRequestExport: (format: 'csv' | 'json') => void;
}

const DEFAULT_PORTS_VISIBILITY: VisibilityState = {
  protocol: true,
  family: true,
  localEndpoint: true,
  remoteEndpoint: false,
  state: true,
  bindScope: true,
  processName: true,
  pid: true,
  hint: true,
  firstObserved: false,
};

const DEFAULT_CONNECTIONS_VISIBILITY: VisibilityState = {
  protocol: true,
  family: true,
  localEndpoint: true,
  remoteEndpoint: true,
  state: true,
  bindScope: true,
  processName: true,
  pid: true,
  hint: false,
  firstObserved: true,
};

export function PortsAndConnectionsView({
  mode,
  endpoints,
  loading,
  error,
  selectedPid,
  initialPortFilter = '',
  onRetry,
  onInspectPid,
  onDiagnosePort,
  onRequestReleasePort,
  onWatchPort,
  onRequestExport,
}: PortsAndConnectionsViewProps): ReactElement {
  const { t, i18n } = useTranslation(['process', 'common', 'api']);
  const navigate = useNavigate();
  const locale = i18n.language;

  const [search, setSearch] = useState(initialPortFilter);
  const [protocolFilter, setProtocolFilter] = useState<'all' | 'tcp' | 'udp'>('all');
  const [familyFilter, setFamilyFilter] = useState<'all' | 'ipv4' | 'ipv6'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'loopback' | 'wildcard' | 'specific'>(
    'all',
  );
  const [tcpStateFilter, setTcpStateFilter] = useState<string>('all');
  const [onlyEstablished, setOnlyEstablished] = useState(false);

  const [sorting, setSorting] = useState<SortingState>([{ id: 'localEndpoint', desc: false }]);
  const [visibility, setVisibility] = useState<VisibilityState>(
    mode === 'ports' ? DEFAULT_PORTS_VISIBILITY : DEFAULT_CONNECTIONS_VISIBILITY,
  );
  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>([]);
  const [columnPinning, setColumnPinning] = useState<ColumnPinningState>({
    left: ['protocol', 'localEndpoint'],
  });
  const [contextEndpoint, setContextEndpoint] = useState<NetworkEndpointDto | null>(null);

  const baseEndpoints = useMemo(
    () => (mode === 'ports' ? endpoints.filter((e) => e.isListening) : endpoints),
    [endpoints, mode],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseEndpoints.filter((ep) => {
      if (protocolFilter !== 'all' && ep.protocol !== protocolFilter) return false;
      if (familyFilter !== 'all' && ep.family !== familyFilter) return false;
      if (scopeFilter === 'loopback' && !ep.bindScope.startsWith('loopback')) return false;
      if (scopeFilter === 'wildcard' && !ep.bindScope.startsWith('any')) return false;
      if (scopeFilter === 'specific' && ep.bindScope !== 'specific') return false;
      if (mode === 'connections' && onlyEstablished && ep.tcpState !== 'ESTABLISHED') {
        return false;
      }
      if (
        mode === 'connections' &&
        tcpStateFilter !== 'all' &&
        (ep.tcpState ?? 'UDP_BOUND') !== tcpStateFilter
      ) {
        return false;
      }

      if (!q) return true;
      const hay = [
        String(ep.localPort),
        ep.remotePort !== null ? String(ep.remotePort) : '',
        ep.localAddr,
        ep.remoteAddr ?? '',
        String(ep.pid),
        ep.processName ?? '',
        ep.devServiceHint ?? '',
        ep.commonPortHint ?? '',
        ...ep.serviceNames,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    baseEndpoints,
    familyFilter,
    mode,
    onlyEstablished,
    protocolFilter,
    scopeFilter,
    search,
    tcpStateFilter,
  ]);

  const columns = useMemo<ColumnDef<NetworkEndpointDto, unknown>[]>(
    () => [
      {
        id: 'protocol',
        accessorKey: 'protocol',
        header: t('process:columns.protocol'),
        size: 78,
        cell: ({ row }) => (
          <Badge size="sm" variant={row.original.protocol === 'tcp' ? 'info' : 'outline'}>
            {row.original.protocol.toUpperCase()}
          </Badge>
        ),
      },
      {
        id: 'family',
        accessorKey: 'family',
        header: t('process:columns.family'),
        size: 82,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.family === 'ipv4' ? 'IPv4' : 'IPv6'}
          </span>
        ),
      },
      {
        id: 'localEndpoint',
        accessorFn: (r) => r.localPort,
        header: t('process:columns.localEndpoint'),
        size: 210,
        cell: ({ row }) => {
          const endpointText = `${row.original.localAddr}:${row.original.localPort}`;
          return (
            <div className="flex min-w-0 items-center gap-1">
              <span className="truncate font-mono text-xs font-medium text-foreground tabular-nums">
                {endpointText}
              </span>
              <CopyButton value={endpointText} size="icon-xs" />
            </div>
          );
        },
      },
      {
        id: 'remoteEndpoint',
        accessorFn: (r) => r.remotePort ?? -1,
        header: t('process:columns.remoteEndpoint'),
        size: 200,
        cell: ({ row }) => {
          if (!row.original.remoteAddr || row.original.remotePort === null) {
            return <span className="font-mono text-xs text-muted-foreground">—</span>;
          }
          const remoteText = `${row.original.remoteAddr}:${row.original.remotePort}`;
          return (
            <span className="truncate font-mono text-xs text-muted-foreground tabular-nums">
              {remoteText}
            </span>
          );
        },
      },
      {
        id: 'state',
        accessorFn: (r) => r.tcpState ?? 'UDP_BOUND',
        header: t('process:columns.state'),
        size: 215,
        cell: ({ row }) => (
          <PortStatusBadge
            protocol={row.original.protocol}
            bindScope={row.original.bindScope}
            tcpState={row.original.tcpState}
            showMeta={false}
          />
        ),
      },
      {
        id: 'bindScope',
        accessorKey: 'bindScope',
        header: t('process:columns.bindScope'),
        size: 145,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {t(`process:bindScope.${row.original.bindScope}`)}
          </span>
        ),
      },
      {
        id: 'processName',
        accessorFn: (r) => r.processName ?? '',
        header: t('process:columns.process'),
        size: 200,
        cell: ({ row }) => (
          <div className="min-w-0 truncate">
            <span className="font-medium text-foreground">
              {row.original.processName ?? t('process:availability.unavailable')}
            </span>
            {row.original.serviceNames.length > 0 ? (
              <span className="ml-1.5 text-[11px] text-muted-foreground">
                ({row.original.serviceNames[0]})
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'pid',
        accessorKey: 'pid',
        header: 'PID',
        size: 82,
        cell: ({ row }) => (
          <button
            type="button"
            className="font-mono text-xs text-primary tabular-nums hover:underline"
            onClick={(e) => {
              e.stopPropagation();
              onInspectPid(row.original.pid);
            }}
          >
            {row.original.pid}
          </button>
        ),
      },
      {
        id: 'hint',
        accessorFn: (r) => r.devServiceHint ?? r.commonPortHint ?? '',
        header: t('process:columns.serviceHint'),
        size: 155,
        cell: ({ row }) => {
          const hint = row.original.devServiceHint ?? row.original.commonPortHint;
          if (!hint) return <span className="text-xs text-muted-foreground">—</span>;
          return (
            <Badge size="sm" variant={row.original.devServiceHint ? 'info' : 'outline'}>
              {hint}
            </Badge>
          );
        },
      },
      {
        id: 'firstObserved',
        accessorKey: 'firstObservedMs',
        header: t('process:columns.firstObserved'),
        size: 175,
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {formatDateTime(row.original.firstObservedMs, locale)}
          </span>
        ),
      },
    ],
    [locale, onInspectPid, t],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    protocolFilter !== 'all' ||
    familyFilter !== 'all' ||
    scopeFilter !== 'all' ||
    tcpStateFilter !== 'all' ||
    onlyEstablished;

  const columnOptions = useMemo(
    () =>
      columns.map((c) => ({
        id: c.id ?? '',
        label: typeof c.header === 'string' ? c.header : (c.id ?? ''),
        canHide: c.id !== 'localEndpoint',
      })),
    [columns],
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5">
      <Alert variant="info">
        <AlertDescription className="text-xs">
          {mode === 'ports'
            ? t('process:notes.listeningPortsSemantics')
            : t('process:notes.connectionsObservedSemantics')}
        </AlertDescription>
      </Alert>

      <TableToolbar
        countText={t('process:toolbar.countMatches', {
          shown: filtered.length,
          total: baseEndpoints.length,
        })}
        searchSlot={
          <FilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t('process:ports.searchPlaceholder')}
            selectFields={[
              {
                id: 'protocol',
                label: t('process:columns.protocol'),
                value: protocolFilter,
                options: [
                  { value: 'all', label: t('process:filters.allProtocols') },
                  { value: 'tcp', label: 'TCP' },
                  { value: 'udp', label: 'UDP' },
                ],
                onChange: (v) => setProtocolFilter(v as 'all' | 'tcp' | 'udp'),
              },
              {
                id: 'family',
                label: t('process:columns.family'),
                value: familyFilter,
                options: [
                  { value: 'all', label: t('process:filters.allFamilies') },
                  { value: 'ipv4', label: 'IPv4' },
                  { value: 'ipv6', label: 'IPv6' },
                ],
                onChange: (v) => setFamilyFilter(v as 'all' | 'ipv4' | 'ipv6'),
              },
              {
                id: 'scope',
                label: t('process:columns.bindScope'),
                value: scopeFilter,
                options: [
                  { value: 'all', label: t('process:filters.allScopes') },
                  { value: 'loopback', label: t('process:filters.loopbackOnly') },
                  { value: 'wildcard', label: t('process:filters.wildcardAny') },
                  { value: 'specific', label: t('process:bindScope.specific') },
                ],
                onChange: (v) => setScopeFilter(v as 'all' | 'loopback' | 'wildcard' | 'specific'),
              },
              ...(mode === 'connections'
                ? [
                    {
                      id: 'tcpState',
                      label: t('process:columns.state'),
                      value: tcpStateFilter,
                      options: [
                        { value: 'all', label: t('process:filters.allStates') },
                        { value: 'LISTEN', label: 'LISTEN' },
                        { value: 'ESTABLISHED', label: 'ESTABLISHED' },
                        { value: 'TIME_WAIT', label: 'TIME_WAIT' },
                        { value: 'CLOSE_WAIT', label: 'CLOSE_WAIT' },
                        { value: 'SYN_SENT', label: 'SYN_SENT' },
                        { value: 'UDP_BOUND', label: t('process:port.udpBoundLabel') },
                      ],
                      onChange: (v: string) => setTcpStateFilter(v),
                    },
                  ]
                : []),
            ]}
            quickChips={
              mode === 'connections'
                ? [
                    {
                      id: 'established',
                      label: 'ESTABLISHED',
                      active: onlyEstablished,
                      onToggle: () => setOnlyEstablished((prev) => !prev),
                    },
                  ]
                : []
            }
            hasActiveFilters={hasActiveFilters}
            clearLabel={t('common:actions.clear')}
            onClearAll={() => {
              setSearch('');
              setProtocolFilter('all');
              setFamilyFilter('all');
              setScopeFilter('all');
              setTcpStateFilter('all');
              setOnlyEstablished(false);
            }}
          />
        }
        actionsSlot={
          <>
            <ColumnManager
              columns={columnOptions}
              visibility={visibility}
              onVisibilityChange={setVisibility}
              columnOrder={columnOrder}
              onColumnOrderChange={setColumnOrder}
              columnPinning={columnPinning}
              onColumnPinningChange={setColumnPinning}
              buttonLabel={t('process:actions.columns')}
              resetLabel={t('common:actions.clear')}
              onReset={() => {
                setVisibility(
                  mode === 'ports' ? DEFAULT_PORTS_VISIBILITY : DEFAULT_CONNECTIONS_VISIBILITY,
                );
                setColumnOrder([]);
                setColumnPinning({ left: ['protocol', 'localEndpoint'] });
              }}
            />
            <Button size="sm" variant="outline" onClick={() => onRequestExport('csv')}>
              <Download className="size-3.5" aria-hidden="true" />
              CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => onRequestExport('json')}>
              <Download className="size-3.5" aria-hidden="true" />
              JSON
            </Button>
          </>
        }
      />

      <ContextMenu>
        <ContextMenuTrigger className="min-h-0 flex-1">
          <DataGrid
            data={filtered}
            columns={columns}
            getRowId={(r) => r.id}
            loading={loading && endpoints.length === 0}
            error={error}
            onRetry={onRetry}
            sorting={sorting}
            onSortingChange={setSorting}
            columnVisibility={visibility}
            onColumnVisibilityChange={setVisibility}
            columnOrder={columnOrder}
            onColumnOrderChange={setColumnOrder}
            columnPinning={columnPinning}
            onColumnPinningChange={setColumnPinning}
            activeRowId={filtered.find((e) => e.pid === selectedPid)?.id ?? null}
            onActivateRow={(row) => onInspectPid(row.pid)}
            onDoubleClickRow={(row) => onDiagnosePort(row.localPort)}
            onRowContextMenu={(row) => setContextEndpoint(row)}
            emptyTitle={t('process:ports.emptyTitle')}
            emptyDescription={t('process:ports.emptyDescription')}
            className="h-full min-h-[340px]"
          />
        </ContextMenuTrigger>

        <ContextMenuPopup>
          {contextEndpoint ? (
            <>
              <ContextMenuItem onClick={() => onInspectPid(contextEndpoint.pid)}>
                <ExternalLink className="size-3.5" aria-hidden="true" />
                {t('process:actions.inspectProcess')} (PID {contextEndpoint.pid})
              </ContextMenuItem>
              <ContextMenuItem onClick={() => onDiagnosePort(contextEndpoint.localPort)}>
                <SearchCheck className="size-3.5" aria-hidden="true" />
                {t('process:actions.diagnosePort')} (:{contextEndpoint.localPort})
              </ContextMenuItem>
              {contextEndpoint.isListening && contextEndpoint.protocol === 'tcp' && (
                <ContextMenuItem
                  onClick={() => {
                    const address = contextEndpoint.localAddr;
                    const host =
                      address === '0.0.0.0' || address === '::'
                        ? undefined
                        : address.includes(':')
                          ? `[${address}]`
                          : address;
                    navigateToModule(navigate, 'api', {
                      host,
                      localPort: contextEndpoint.localPort,
                    });
                  }}
                >
                  <Icon icon={Send} size={14} />
                  {t('api:openForPort')}
                </ContextMenuItem>
              )}
              <ContextMenuItem onClick={() => onWatchPort(contextEndpoint)}>
                <BookmarkPlus className="size-3.5" aria-hidden="true" />
                {t('process:actions.addPortToWatchlist')}
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                variant="destructive"
                onClick={() => onRequestReleasePort(contextEndpoint)}
              >
                <ShieldOff className="size-3.5" aria-hidden="true" />
                {t('process:actions.releasePort')} (:{contextEndpoint.localPort})
              </ContextMenuItem>
            </>
          ) : (
            <ContextMenuItem disabled>
              <Activity className="size-3.5" aria-hidden="true" />
              {t('process:actions.selectRowPrompt')}
            </ContextMenuItem>
          )}
        </ContextMenuPopup>
      </ContextMenu>
    </div>
  );
}
