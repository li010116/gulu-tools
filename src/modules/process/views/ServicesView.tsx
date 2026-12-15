'use client';

import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { ExternalLink, Play, ShieldAlert, Square } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { DataGrid, FilterBar, PropertyGrid, TableToolbar } from '@/components/data-display';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { LoadingState } from '@/components/feedback';
import type { AppError } from '@/shared/errors';
import type {
  WindowsServiceDetailsDto,
  WindowsServiceDto,
  WindowsServiceState,
} from '@/shared/ipc';

export interface ServicesViewProps {
  readonly services: readonly WindowsServiceDto[];
  readonly loading: boolean;
  readonly error: AppError | null;
  readonly selectedServiceName: string | null;
  readonly selectedServiceDetails: WindowsServiceDetailsDto | null;
  readonly loadingDetails: boolean;
  readonly onRetry: () => void;
  readonly onSelectService: (serviceName: string) => void;
  readonly onInspectPid: (pid: number) => void;
  readonly onRequestStartService: (service: WindowsServiceDto) => void;
  readonly onRequestStopService: (service: WindowsServiceDto) => void;
}

function getServiceBadgeVariant(
  state: WindowsServiceState,
): 'success' | 'outline' | 'warning' | 'info' {
  switch (state) {
    case 'running':
      return 'success';
    case 'paused':
    case 'stopPending':
    case 'pausePending':
      return 'warning';
    case 'startPending':
    case 'continuePending':
      return 'info';
    default:
      return 'outline';
  }
}

export function ServicesView({
  services,
  loading,
  error,
  selectedServiceName,
  selectedServiceDetails,
  loadingDetails,
  onRetry,
  onSelectService,
  onInspectPid,
  onRequestStartService,
  onRequestStopService,
}: ServicesViewProps): ReactElement {
  const { t } = useTranslation(['process', 'common']);

  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<'all' | 'running' | 'stopped' | 'other'>('all');
  const [onlyWithPid, setOnlyWithPid] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'state', desc: false }]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((svc) => {
      if (stateFilter === 'running' && svc.state !== 'running') return false;
      if (stateFilter === 'stopped' && svc.state !== 'stopped') return false;
      if (stateFilter === 'other' && (svc.state === 'running' || svc.state === 'stopped')) {
        return false;
      }
      if (onlyWithPid && svc.pid === null) return false;
      if (!q) return true;
      const hay = [
        svc.serviceName,
        svc.displayName,
        svc.pid !== null ? String(svc.pid) : '',
        svc.processName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [onlyWithPid, search, services, stateFilter]);

  const activeSummary = useMemo(
    () => services.find((s) => s.serviceName === selectedServiceName) ?? null,
    [selectedServiceName, services],
  );

  const columns = useMemo<ColumnDef<WindowsServiceDto, unknown>[]>(
    () => [
      {
        id: 'serviceName',
        accessorKey: 'serviceName',
        header: t('process:columns.serviceName'),
        size: 220,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate font-mono text-xs font-medium text-foreground">
              {row.original.serviceName}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              {row.original.displayName}
            </div>
          </div>
        ),
      },
      {
        id: 'state',
        accessorKey: 'state',
        header: t('process:columns.state'),
        size: 118,
        cell: ({ row }) => (
          <Badge size="sm" variant={getServiceBadgeVariant(row.original.state)}>
            {t(`process:services.states.${row.original.state}`)}
          </Badge>
        ),
      },
      {
        id: 'pid',
        accessorFn: (r) => r.pid ?? -1,
        header: 'PID',
        size: 80,
        cell: ({ row }) =>
          row.original.pid !== null ? (
            <button
              type="button"
              className="font-mono text-xs text-primary tabular-nums hover:underline"
              onClick={(e) => {
                e.stopPropagation();
                if (row.original.pid !== null) {
                  onInspectPid(row.original.pid);
                }
              }}
            >
              {row.original.pid}
            </button>
          ) : (
            <span className="font-mono text-xs text-muted-foreground">—</span>
          ),
      },
      {
        id: 'processName',
        accessorFn: (r) => r.processName ?? '',
        header: t('process:columns.process'),
        size: 165,
        cell: ({ row }) => (
          <span className="truncate text-xs text-foreground">
            {row.original.processName ?? '—'}
          </span>
        ),
      },
      {
        id: 'serviceTypeLabel',
        accessorKey: 'serviceTypeLabel',
        header: t('process:columns.serviceType'),
        size: 195,
        cell: ({ row }) => (
          <div className="flex items-center gap-1">
            <Badge size="sm" variant="outline">
              {row.original.serviceTypeLabel}
            </Badge>
            {row.original.isProtectedCritical ? (
              <Badge size="sm" variant="error">
                <ShieldAlert className="size-2.5" aria-hidden="true" />
                {t('process:status.critical')}
              </Badge>
            ) : null}
          </div>
        ),
      },
    ],
    [onInspectPid, t],
  );

  const hasActiveFilters = search.trim().length > 0 || stateFilter !== 'all' || onlyWithPid;

  return (
    <div className="@container h-full min-h-0">
      <div className="grid h-full min-h-0 grid-cols-1 gap-3 @4xl:grid-cols-[1fr_320px]">
        <div className="flex min-h-0 flex-col gap-2.5">
          <TableToolbar
            countText={t('process:toolbar.countMatches', {
              shown: filtered.length,
              total: services.length,
            })}
            searchSlot={
              <FilterBar
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder={t('process:services.searchPlaceholder')}
                selectFields={[
                  {
                    id: 'state',
                    label: t('process:columns.state'),
                    value: stateFilter,
                    options: [
                      { value: 'all', label: t('process:filters.allStates') },
                      { value: 'running', label: t('process:services.states.running') },
                      { value: 'stopped', label: t('process:services.states.stopped') },
                      { value: 'other', label: t('process:services.otherStates') },
                    ],
                    onChange: (v) => setStateFilter(v as 'all' | 'running' | 'stopped' | 'other'),
                  },
                ]}
                quickChips={[
                  {
                    id: 'hasPid',
                    label: t('process:filters.withPidOnly'),
                    active: onlyWithPid,
                    onToggle: () => setOnlyWithPid((prev) => !prev),
                  },
                ]}
                hasActiveFilters={hasActiveFilters}
                clearLabel={t('common:actions.clear')}
                onClearAll={() => {
                  setSearch('');
                  setStateFilter('all');
                  setOnlyWithPid(false);
                }}
              />
            }
          />

          <DataGrid
            data={filtered}
            columns={columns}
            getRowId={(r) => r.serviceName}
            loading={loading && services.length === 0}
            error={error}
            onRetry={onRetry}
            sorting={sorting}
            onSortingChange={setSorting}
            activeRowId={selectedServiceName}
            onActivateRow={(row) => onSelectService(row.serviceName)}
            emptyTitle={t('process:services.emptyTitle')}
            emptyDescription={t('process:services.emptyDescription')}
            className="min-h-[360px] flex-1"
          />
        </div>

        <Panel title={t('process:services.detailsTitle')} className="flex min-h-0 flex-col">
          <p className="mb-2.5 text-xs text-muted-foreground">
            {selectedServiceName ?? t('process:services.selectPrompt')}
          </p>
          {!selectedServiceName ? (
            <p className="text-xs text-muted-foreground">{t('process:services.selectPrompt')}</p>
          ) : loadingDetails && !selectedServiceDetails ? (
            <LoadingState label={t('common:states.loading')} />
          ) : selectedServiceDetails ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge size="sm" variant={getServiceBadgeVariant(selectedServiceDetails.state)}>
                  {t(`process:services.states.${selectedServiceDetails.state}`)}
                </Badge>
                {selectedServiceDetails.isProtectedCritical ? (
                  <Badge size="sm" variant="error">
                    {t('process:status.critical')}
                  </Badge>
                ) : null}
                {selectedServiceDetails.accessDenied ? (
                  <Badge size="sm" variant="warning">
                    {t('process:availability.permissionDenied')}
                  </Badge>
                ) : null}
              </div>

              {selectedServiceDetails.accessDenied ? (
                <Alert variant="warning">
                  <AlertTitle>{t('process:services.elevationHintTitle')}</AlertTitle>
                  <AlertDescription className="text-xs">
                    {t('process:services.elevationHintDesc')}
                  </AlertDescription>
                </Alert>
              ) : null}

              <PropertyGrid
                rows={[
                  {
                    id: 'svcName',
                    label: t('process:columns.serviceName'),
                    value: selectedServiceDetails.serviceName,
                    copyValue: selectedServiceDetails.serviceName,
                    mono: true,
                  },
                  {
                    id: 'displayName',
                    label: t('process:fields.displayName'),
                    value: selectedServiceDetails.displayName,
                  },
                  {
                    id: 'startType',
                    label: t('process:fields.startType'),
                    value: t(`process:services.startTypes.${selectedServiceDetails.startType}`),
                  },
                  {
                    id: 'account',
                    label: t('process:fields.accountName'),
                    value: selectedServiceDetails.accountName ?? '—',
                    availability:
                      selectedServiceDetails.accessDenied && !selectedServiceDetails.accountName
                        ? 'permissionDenied'
                        : selectedServiceDetails.accountName
                          ? 'available'
                          : 'unavailable',
                  },
                  {
                    id: 'pid',
                    label: 'PID',
                    value: selectedServiceDetails.pid
                      ? `${selectedServiceDetails.pid} (${selectedServiceDetails.processName ?? ''})`
                      : '—',
                    mono: true,
                  },
                  {
                    id: 'binPath',
                    label: t('process:fields.binaryPath'),
                    value: selectedServiceDetails.binaryPath ?? '—',
                    copyValue: selectedServiceDetails.binaryPath ?? undefined,
                    availability:
                      selectedServiceDetails.accessDenied && !selectedServiceDetails.binaryPath
                        ? 'permissionDenied'
                        : selectedServiceDetails.binaryPath
                          ? 'available'
                          : 'unavailable',
                    mono: true,
                  },
                ]}
              />

              {selectedServiceDetails.description ? (
                <p className="rounded-(--dt-radius-md) border border-border bg-muted/25 p-2 text-xs text-muted-foreground">
                  {selectedServiceDetails.description}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2 pt-1">
                {selectedServiceDetails.pid ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (selectedServiceDetails.pid !== null) {
                        onInspectPid(selectedServiceDetails.pid);
                      }
                    }}
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    {t('process:actions.inspectProcess')}
                  </Button>
                ) : null}

                {activeSummary && selectedServiceDetails.state === 'stopped' ? (
                  <Button
                    size="sm"
                    variant="default"
                    disabled={selectedServiceDetails.isProtectedCritical}
                    onClick={() => onRequestStartService(activeSummary)}
                  >
                    <Play className="size-3.5" aria-hidden="true" />
                    {t('process:actions.startService')}
                  </Button>
                ) : null}

                {activeSummary &&
                selectedServiceDetails.state === 'running' &&
                activeSummary.canStop ? (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={selectedServiceDetails.isProtectedCritical}
                    onClick={() => onRequestStopService(activeSummary)}
                  >
                    <Square className="size-3.5" aria-hidden="true" />
                    {t('process:actions.stopService')}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}
