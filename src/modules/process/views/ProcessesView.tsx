'use client';

import type {
  ColumnDef,
  ColumnOrderState,
  ColumnPinningState,
  ColumnSizingState,
  RowSelectionState,
  SortingState,
  VisibilityState,
} from '@tanstack/react-table';
import {
  BookmarkPlus,
  Copy,
  Download,
  FolderOpen,
  GitFork,
  PowerOff,
  Radio,
  Skull,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ColumnManager,
  DataGrid,
  FilterBar,
  SavedViewSelector,
  TableToolbar,
} from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { formatNumber } from '@/i18n/formatters';
import { translateDynamicKey } from '@/i18n';
import type { AppError } from '@/shared/errors';
import type { ProcessSummaryDto } from '@/shared/ipc';
import type { CpuDisplayMode, MemoryUnitMode, SavedProcessGridView } from '../types/processTypes';
import {
  availabilityToTranslationKey,
  formatCpuPercent,
  formatMemoryBytes,
  formatProcessUptime,
} from '../utils/processFormatters';
import { ProcessIconBadge, ProcessStatusBadge } from '../components/ProcessBadges';

export interface ProcessesViewProps {
  readonly processes: readonly ProcessSummaryDto[];
  readonly loading: boolean;
  readonly error: AppError | null;
  readonly iconsByExePath: Readonly<Record<string, string | null>>;
  readonly showNativeIcons: boolean;
  readonly cpuMode: CpuDisplayMode;
  readonly memoryUnit: MemoryUnitMode;
  readonly selectedPid: number | null;
  readonly savedViews: readonly SavedProcessGridView[];
  readonly activeViewId: string | null;
  readonly onRetry: () => void;
  readonly onInspectPid: (pid: number) => void;
  readonly onLocateInTree: (pid: number) => void;
  readonly onViewPortsForPid: (pid: number) => void;
  readonly onOpenLocation: (exePath: string) => void;
  readonly onAddWatchlist: (proc: ProcessSummaryDto) => void;
  readonly onRequestClose: (proc: ProcessSummaryDto) => void;
  readonly onRequestTerminate: (proc: ProcessSummaryDto) => void;
  readonly onRequestExport: (format: 'csv' | 'json', pids?: readonly number[]) => void;
  readonly onSaveView: (view: Omit<SavedProcessGridView, 'id'>) => void;
  readonly onSelectSavedView: (id: string) => void;
  readonly onDeleteSavedView: (id: string) => void;
  readonly onRequestIcons: (paths: readonly string[]) => void;
}

const DEFAULT_VISIBILITY: VisibilityState = {
  select: true,
  name: true,
  pid: true,
  cpu: true,
  workingSet: true,
  threadCount: true,
  listeningPortCount: true,
  userName: true,
  accessStatus: true,
  privateBytes: false,
  handleCount: false,
  uptime: false,
  arch: false,
  exePath: false,
};

export function ProcessesView({
  processes,
  loading,
  error,
  iconsByExePath,
  showNativeIcons,
  cpuMode,
  memoryUnit,
  selectedPid,
  savedViews,
  activeViewId,
  onRetry,
  onInspectPid,
  onLocateInTree,
  onViewPortsForPid,
  onOpenLocation,
  onAddWatchlist,
  onRequestClose,
  onRequestTerminate,
  onRequestExport,
  onSaveView,
  onSelectSavedView,
  onDeleteSavedView,
  onRequestIcons,
}: ProcessesViewProps): ReactElement {
  const { t, i18n } = useTranslation(['process', 'common']);
  const locale = i18n.language;

  const [searchQuery, setSearchQuery] = useState('');
  const [onlyWithNetwork, setOnlyWithNetwork] = useState(false);
  const [onlyAccessible, setOnlyAccessible] = useState(false);
  const [minCpuFilter, setMinCpuFilter] = useState('0');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'cpu', desc: true }]);
  const [visibility, setVisibility] = useState<VisibilityState>(DEFAULT_VISIBILITY);
  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>([]);
  const [columnPinning, setColumnPinning] = useState<ColumnPinningState>({
    left: ['select', 'name'],
  });
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [contextProc, setContextProc] = useState<ProcessSummaryDto | null>(null);

  // Batch-request native icons for visible processes cleanly without blocking render.
  useEffect(() => {
    if (!showNativeIcons) return;
    const paths = processes
      .map((p) => p.exePath)
      .filter((p): p is string => Boolean(p))
      .slice(0, 80);
    if (paths.length > 0) {
      onRequestIcons(paths);
    }
  }, [onRequestIcons, processes, showNativeIcons]);

  const filteredProcesses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minCpu = Number(minCpuFilter) || 0;
    return processes.filter((p) => {
      if (onlyWithNetwork && p.listeningPortCount === 0 && p.establishedConnectionCount === 0) {
        return false;
      }
      if (onlyAccessible && (p.isProtected || p.isCriticalBlocked)) {
        return false;
      }
      if (minCpu > 0 && (p.cpuTotalPercent ?? 0) < minCpu) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        String(p.pid).includes(q) ||
        (p.exePath?.toLowerCase().includes(q) ?? false) ||
        (p.userName?.toLowerCase().includes(q) ?? false) ||
        p.serviceNames.some((s) => s.toLowerCase().includes(q)) ||
        (p.devServiceHint?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [minCpuFilter, onlyAccessible, onlyWithNetwork, processes, searchQuery]);

  const columns = useMemo<ColumnDef<ProcessSummaryDto, unknown>[]>(
    () => [
      {
        id: 'select',
        size: 36,
        enableSorting: false,
        enableResizing: false,
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllRowsSelected()}
            indeterminate={table.getIsSomeRowsSelected()}
            aria-label={t('process:actions.selectAll')}
            onCheckedChange={(val) => table.toggleAllRowsSelected(Boolean(val))}
          />
        ),
        cell: ({ row }) => (
          <div onClick={(e) => e.stopPropagation()}>
            <Checkbox
              checked={row.getIsSelected()}
              aria-label={row.original.name}
              onCheckedChange={(val) => row.toggleSelected(Boolean(val))}
            />
          </div>
        ),
      },
      {
        id: 'name',
        accessorKey: 'name',
        size: 230,
        header: () => t('process:fields.name'),
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="flex min-w-0 items-center gap-2">
              {showNativeIcons ? (
                <ProcessIconBadge
                  iconDataUrl={p.exePath ? iconsByExePath[p.exePath] : undefined}
                  alt={p.name}
                />
              ) : null}
              <span className="truncate font-medium text-foreground">{p.name}</span>
              {p.devServiceHint ? (
                <Badge size="sm" variant="info" className="shrink-0">
                  {p.devServiceHint}
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'pid',
        accessorKey: 'pid',
        size: 78,
        header: () => 'PID',
        cell: ({ row }) => <span className="font-mono tabular-nums">{row.original.pid}</span>,
      },
      {
        id: 'cpu',
        accessorFn: (row) =>
          (cpuMode === 'singleCore' ? row.cpuSingleCorePercent : row.cpuTotalPercent) ?? -1,
        size: 96,
        header: () =>
          cpuMode === 'singleCore'
            ? t('process:fields.cpuSingleShort')
            : t('process:fields.cpuShort'),
        cell: ({ row }) => {
          const formatted = formatCpuPercent(row.original, cpuMode, locale);
          if (formatted === null) {
            return (
              <span className="text-[11px] text-muted-foreground">
                {translateDynamicKey(availabilityToTranslationKey(row.original.cpuStatus))}
              </span>
            );
          }
          return <span className="font-mono tabular-nums">{formatted}</span>;
        },
      },
      {
        id: 'workingSet',
        accessorFn: (row) => row.workingSetBytes ?? -1,
        size: 120,
        header: () => t('process:fields.workingSet'),
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {row.original.memoryStatus === 'available'
              ? formatMemoryBytes(row.original.workingSetBytes, memoryUnit, locale)
              : translateDynamicKey(availabilityToTranslationKey(row.original.memoryStatus))}
          </span>
        ),
      },
      {
        id: 'privateBytes',
        accessorFn: (row) => row.privateBytes ?? -1,
        size: 120,
        header: () => t('process:fields.privateBytes'),
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {formatMemoryBytes(row.original.privateBytes, memoryUnit, locale)}
          </span>
        ),
      },
      {
        id: 'threadCount',
        accessorKey: 'threadCount',
        size: 92,
        header: () => t('process:fields.threads'),
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {formatNumber(row.original.threadCount, locale)}
          </span>
        ),
      },
      {
        id: 'handleCount',
        accessorFn: (row) => row.handleCount ?? -1,
        size: 96,
        header: () => t('process:fields.handles'),
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {row.original.handleCount !== null
              ? formatNumber(row.original.handleCount, locale)
              : '—'}
          </span>
        ),
      },
      {
        id: 'listeningPortCount',
        accessorKey: 'listeningPortCount',
        size: 86,
        header: () => t('process:fields.portsCount'),
        cell: ({ row }) => {
          const count = row.original.listeningPortCount;
          return count > 0 ? (
            <Badge size="sm" variant="success" className="font-mono tabular-nums">
              {count}
            </Badge>
          ) : (
            <span className="font-mono text-muted-foreground">0</span>
          );
        },
      },
      {
        id: 'userName',
        accessorFn: (row) => row.userName ?? '',
        size: 210,
        header: () => t('process:fields.user'),
        cell: ({ row }) => (
          <span className="truncate text-muted-foreground">
            {row.original.userName ??
              translateDynamicKey(availabilityToTranslationKey(row.original.userStatus))}
          </span>
        ),
      },
      {
        id: 'accessStatus',
        accessorKey: 'accessLevel',
        size: 132,
        header: () => t('process:fields.status'),
        cell: ({ row }) => (
          <ProcessStatusBadge
            accessLevel={row.original.accessLevel}
            isCriticalBlocked={row.original.isCriticalBlocked}
            isSelf={row.original.isSelf}
          />
        ),
      },
      {
        id: 'uptime',
        accessorFn: (row) => row.uptimeMs ?? -1,
        size: 125,
        header: () => t('process:fields.uptime'),
        cell: ({ row }) => (
          <span className="font-mono text-muted-foreground tabular-nums">
            {formatProcessUptime(row.original.uptimeMs, locale)}
          </span>
        ),
      },
      {
        id: 'arch',
        accessorFn: (row) => row.arch ?? '',
        size: 96,
        header: () => t('process:fields.arch'),
        cell: ({ row }) => (
          <span className="font-mono text-muted-foreground">{row.original.arch ?? '—'}</span>
        ),
      },
      {
        id: 'exePath',
        accessorFn: (row) => row.exePath ?? '',
        size: 320,
        header: () => t('process:fields.exePath'),
        cell: ({ row }) => (
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            {row.original.exePath ?? '—'}
          </span>
        ),
      },
    ],
    [cpuMode, iconsByExePath, locale, memoryUnit, showNativeIcons, t],
  );

  const selectedPids = useMemo(
    () =>
      Object.entries(rowSelection)
        .filter(([, checked]) => checked)
        .map(([key]) => Number(key))
        .filter((n) => Number.isInteger(n)),
    [rowSelection],
  );

  const columnOptions = useMemo(
    () => [
      { id: 'name', label: t('process:fields.name'), canHide: false },
      { id: 'pid', label: 'PID', canHide: false },
      { id: 'cpu', label: t('process:fields.cpuShort') },
      { id: 'workingSet', label: t('process:fields.workingSet') },
      { id: 'privateBytes', label: t('process:fields.privateBytes') },
      { id: 'threadCount', label: t('process:fields.threads') },
      { id: 'handleCount', label: t('process:fields.handles') },
      { id: 'listeningPortCount', label: t('process:fields.portsCount') },
      { id: 'userName', label: t('process:fields.user') },
      { id: 'accessStatus', label: t('process:fields.status') },
      { id: 'uptime', label: t('process:fields.uptime') },
      { id: 'arch', label: t('process:fields.arch') },
      { id: 'exePath', label: t('process:fields.exePath') },
    ],
    [t],
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || onlyWithNetwork || onlyAccessible || minCpuFilter !== '0';

  return (
    <ContextMenu>
      <ContextMenuTrigger className="flex min-h-0 flex-1 flex-col">
        <DataGrid
          data={filteredProcesses}
          columns={columns}
          getRowId={(row) => String(row.pid)}
          loading={loading}
          error={error}
          onRetry={onRetry}
          emptyTitle={t('process:empty.processesTitle')}
          emptyDescription={t('process:empty.processesDesc')}
          activeRowId={selectedPid !== null ? String(selectedPid) : null}
          onActivateRow={(proc) => onInspectPid(proc.pid)}
          onDoubleClickRow={(proc) => onInspectPid(proc.pid)}
          onRowContextMenu={(proc) => setContextProc(proc)}
          sorting={sorting}
          onSortingChange={setSorting}
          columnVisibility={visibility}
          onColumnVisibilityChange={setVisibility}
          columnOrder={columnOrder}
          onColumnOrderChange={setColumnOrder}
          columnPinning={columnPinning}
          onColumnPinningChange={setColumnPinning}
          columnSizing={columnSizing}
          onColumnSizingChange={setColumnSizing}
          rowSelection={rowSelection}
          onRowSelectionChange={setRowSelection}
          toolbar={
            <TableToolbar
              countText={`${filteredProcesses.length} / ${processes.length}`}
              selectedCount={selectedPids.length}
              selectedLabel={t('process:actions.selectedCount', { count: selectedPids.length })}
              searchSlot={
                <FilterBar
                  searchValue={searchQuery}
                  onSearchChange={setSearchQuery}
                  searchPlaceholder={t('process:filters.searchProcessPlaceholder')}
                  selectFields={[
                    {
                      id: 'minCpu',
                      label: t('process:filters.minCpu'),
                      value: minCpuFilter,
                      onChange: setMinCpuFilter,
                      options: [
                        { value: '0', label: t('process:filters.anyCpu') },
                        { value: '1', label: 'CPU >= 1%' },
                        { value: '5', label: 'CPU >= 5%' },
                        { value: '20', label: 'CPU >= 20%' },
                      ],
                    },
                  ]}
                  quickChips={[
                    {
                      id: 'net',
                      label: t('process:filters.hasNetwork'),
                      active: onlyWithNetwork,
                      onToggle: () => setOnlyWithNetwork((prev) => !prev),
                    },
                    {
                      id: 'accessible',
                      label: t('process:filters.accessibleOnly'),
                      active: onlyAccessible,
                      onToggle: () => setOnlyAccessible((prev) => !prev),
                    },
                  ]}
                  hasActiveFilters={hasActiveFilters}
                  clearLabel={t('common:actions.clear')}
                  onClearAll={() => {
                    setSearchQuery('');
                    setOnlyWithNetwork(false);
                    setOnlyAccessible(false);
                    setMinCpuFilter('0');
                  }}
                />
              }
              actionsSlot={
                <>
                  <SavedViewSelector
                    views={savedViews.map((v) => ({ id: v.id, name: v.name }))}
                    activeViewId={activeViewId}
                    buttonLabel={t('process:actions.views')}
                    placeholder={t('process:actions.viewNamePlaceholder')}
                    saveLabel={t('common:actions.save')}
                    onSelectView={(id) => {
                      const view = savedViews.find((v) => v.id === id);
                      if (!view) return;
                      setSorting([...view.sorting]);
                      setVisibility({ ...view.visibility });
                      setColumnOrder([...view.order]);
                      setColumnPinning({ ...view.pinning });
                      setOnlyWithNetwork(view.onlyWithNetwork);
                      setOnlyAccessible(view.onlyAccessible);
                      setMinCpuFilter(String(view.minCpuPercent));
                      onSelectSavedView(id);
                    }}
                    onSaveCurrent={(name) =>
                      onSaveView({
                        name,
                        sorting,
                        visibility,
                        order: columnOrder,
                        pinning: columnPinning,
                        onlyWithNetwork,
                        onlyAccessible,
                        minCpuPercent: Number(minCpuFilter) || 0,
                      })
                    }
                    onDeleteView={onDeleteSavedView}
                  />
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
                      setVisibility(DEFAULT_VISIBILITY);
                      setColumnOrder([]);
                      setColumnPinning({ left: ['select', 'name'] });
                    }}
                  />
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      onRequestExport(
                        'csv',
                        filteredProcesses.map((p) => p.pid),
                      )
                    }
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    CSV
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      onRequestExport(
                        'json',
                        filteredProcesses.map((p) => p.pid),
                      )
                    }
                  >
                    JSON
                  </Button>
                </>
              }
              bulkActionsSlot={
                <>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => onRequestExport('csv', selectedPids)}
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    {t('process:actions.exportSelected')}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setRowSelection({})}>
                    {t('process:actions.clearSelection')}
                  </Button>
                </>
              }
            />
          }
        />
      </ContextMenuTrigger>

      {contextProc ? (
        <ContextMenuPopup>
          <ContextMenuItem onClick={() => onInspectPid(contextProc.pid)}>
            {t('process:actions.viewDetails')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => onLocateInTree(contextProc.pid)}>
            <GitFork className="size-3.5" aria-hidden="true" />
            {t('process:actions.locateInTree')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => onViewPortsForPid(contextProc.pid)}>
            <Radio className="size-3.5" aria-hidden="true" />
            {t('process:actions.viewPorts')}
          </ContextMenuItem>
          {contextProc.exePath ? (
            <ContextMenuItem onClick={() => onOpenLocation(contextProc.exePath!)}>
              <FolderOpen className="size-3.5" aria-hidden="true" />
              {t('process:actions.openLocation')}
            </ContextMenuItem>
          ) : null}
          <ContextMenuSeparator />
          <ContextMenuItem
            onClick={() => void navigator.clipboard?.writeText(String(contextProc.pid))}
          >
            <Copy className="size-3.5" aria-hidden="true" />
            {t('process:actions.copyPid')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => onAddWatchlist(contextProc)}>
            <BookmarkPlus className="size-3.5" aria-hidden="true" />
            {t('process:actions.addWatchlist')}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            disabled={contextProc.isCriticalBlocked || contextProc.isSelf}
            onClick={() => onRequestClose(contextProc)}
          >
            <PowerOff className="size-3.5" aria-hidden="true" />
            {t('process:actions.requestClose')}
          </ContextMenuItem>
          <ContextMenuItem
            variant="destructive"
            disabled={contextProc.isCriticalBlocked || contextProc.isSelf}
            onClick={() => onRequestTerminate(contextProc)}
          >
            <Skull className="size-3.5" aria-hidden="true" />
            {t('process:actions.terminate')}
          </ContextMenuItem>
        </ContextMenuPopup>
      ) : null}
    </ContextMenu>
  );
}
