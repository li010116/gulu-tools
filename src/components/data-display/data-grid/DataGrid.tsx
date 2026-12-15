'use client';

import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type ColumnOrderState,
  type ColumnPinningState,
  type ColumnSizingState,
  type OnChangeFn,
  type Row,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { EmptyState } from '@/components/data-display';
import { ErrorState, LoadingState } from '@/components/feedback';
import { cn } from '@/shared/utils/cn';

export interface DataGridProps<TData> {
  readonly data: readonly TData[];
  readonly columns: readonly ColumnDef<TData, unknown>[];
  readonly getRowId: (row: TData) => string;
  readonly loading?: boolean;
  readonly error?: unknown;
  readonly onRetry?: () => void;
  readonly emptyTitle?: string;
  readonly emptyDescription?: string;
  readonly activeRowId?: string | null;
  readonly onActivateRow?: (row: TData) => void;
  readonly onDoubleClickRow?: (row: TData) => void;
  readonly onRowContextMenu?: (row: TData, event: MouseEvent<HTMLDivElement>) => void;
  readonly sorting?: SortingState;
  readonly onSortingChange?: OnChangeFn<SortingState>;
  readonly columnFilters?: ColumnFiltersState;
  readonly onColumnFiltersChange?: OnChangeFn<ColumnFiltersState>;
  readonly globalFilter?: string;
  readonly columnVisibility?: VisibilityState;
  readonly onColumnVisibilityChange?: OnChangeFn<VisibilityState>;
  readonly columnOrder?: ColumnOrderState;
  readonly onColumnOrderChange?: OnChangeFn<ColumnOrderState>;
  readonly columnPinning?: ColumnPinningState;
  readonly onColumnPinningChange?: OnChangeFn<ColumnPinningState>;
  readonly columnSizing?: ColumnSizingState;
  readonly onColumnSizingChange?: OnChangeFn<ColumnSizingState>;
  readonly rowSelection?: RowSelectionState;
  readonly onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  readonly estimateRowHeight?: number;
  readonly toolbar?: ReactNode;
  readonly className?: string;
}

export function DataGrid<TData>({
  data,
  columns,
  getRowId,
  loading = false,
  error = null,
  onRetry,
  emptyTitle,
  emptyDescription,
  activeRowId = null,
  onActivateRow,
  onDoubleClickRow,
  onRowContextMenu,
  sorting: sortingProp,
  onSortingChange,
  columnFilters: columnFiltersProp,
  onColumnFiltersChange,
  globalFilter = '',
  columnVisibility: columnVisibilityProp,
  onColumnVisibilityChange,
  columnOrder: columnOrderProp,
  onColumnOrderChange,
  columnPinning: columnPinningProp,
  onColumnPinningChange,
  columnSizing: columnSizingProp,
  onColumnSizingChange,
  rowSelection: rowSelectionProp,
  onRowSelectionChange,
  estimateRowHeight = 36,
  toolbar,
  className,
}: DataGridProps<TData>): ReactElement {
  const [innerSorting, setInnerSorting] = useState<SortingState>([]);
  const [innerFilters, setInnerFilters] = useState<ColumnFiltersState>([]);
  const [innerVisibility, setInnerVisibility] = useState<VisibilityState>({});
  const [innerOrder, setInnerOrder] = useState<ColumnOrderState>([]);
  const [innerPinning, setInnerPinning] = useState<ColumnPinningState>({});
  const [innerSizing, setInnerSizing] = useState<ColumnSizingState>({});
  const [innerSelection, setInnerSelection] = useState<RowSelectionState>({});

  const sorting = sortingProp ?? innerSorting;
  const columnFilters = columnFiltersProp ?? innerFilters;
  const columnVisibility = columnVisibilityProp ?? innerVisibility;
  const columnOrder = columnOrderProp ?? innerOrder;
  const columnPinning = columnPinningProp ?? innerPinning;
  const columnSizing = columnSizingProp ?? innerSizing;
  const rowSelection = rowSelectionProp ?? innerSelection;

  const setSorting = onSortingChange ?? setInnerSorting;
  const setColumnFilters = onColumnFiltersChange ?? setInnerFilters;
  const setColumnVisibility = onColumnVisibilityChange ?? setInnerVisibility;
  const setColumnOrder = onColumnOrderChange ?? setInnerOrder;
  const setColumnPinning = onColumnPinningChange ?? setInnerPinning;
  const setColumnSizing = onColumnSizingChange ?? setInnerSizing;
  const setRowSelection = onRowSelectionChange ?? setInnerSelection;

  const lastAnchorIndexRef = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const mutableData = useMemo(() => [...data], [data]);
  const mutableColumns = useMemo(() => [...columns], [columns]);

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: mutableData,
    columns: mutableColumns,
    getRowId,
    state: {
      sorting,
      columnFilters,
      globalFilter,
      columnVisibility,
      columnOrder,
      columnPinning,
      columnSizing,
      rowSelection,
    },
    enableRowSelection: true,
    enableColumnResizing: true,
    columnResizeMode: 'onChange',
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnOrderChange: setColumnOrder,
    onColumnPinningChange: setColumnPinning,
    onColumnSizingChange: setColumnSizing,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const rows = table.getRowModel().rows;

  // Measure actual density row height dynamically when mounted so Compact/Standard/Comfortable stay accurate.
  const [measuredRowHeight, setMeasuredRowHeight] = useState<number>(estimateRowHeight);
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || typeof window === 'undefined') return;
    const raw = getComputedStyle(el).getPropertyValue('--dt-table-row-h').trim();
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed >= 24) {
      setMeasuredRowHeight(parsed);
    } else {
      setMeasuredRowHeight(estimateRowHeight);
    }
  }, [estimateRowHeight, data.length]);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => measuredRowHeight,
    overscan: 10,
  });

  const handleRowClick = useCallback(
    (row: Row<TData>, index: number, event: MouseEvent<HTMLDivElement>) => {
      if (event.shiftKey && lastAnchorIndexRef.current !== null) {
        const start = Math.min(lastAnchorIndexRef.current, index);
        const end = Math.max(lastAnchorIndexRef.current, index);
        const nextSelection: RowSelectionState =
          event.ctrlKey || event.metaKey ? { ...rowSelection } : {};
        for (let i = start; i <= end; i += 1) {
          const item = rows[i];
          if (item) nextSelection[item.id] = true;
        }
        setRowSelection(nextSelection);
      } else if (event.ctrlKey || event.metaKey) {
        setRowSelection({
          ...rowSelection,
          [row.id]: !rowSelection[row.id],
        });
        lastAnchorIndexRef.current = index;
      } else {
        setRowSelection({ [row.id]: true });
        lastAnchorIndexRef.current = index;
      }
      onActivateRow?.(row.original);
    },
    [onActivateRow, rowSelection, rows, setRowSelection],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (rows.length === 0) return;
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') {
        return;
      }
      const currentIdx = activeRowId ? rows.findIndex((r) => r.id === activeRowId) : -1;
      if (event.key === 'Enter' && currentIdx >= 0) {
        const current = rows[currentIdx];
        if (current) onDoubleClickRow?.(current.original);
        return;
      }
      event.preventDefault();
      const nextIdx =
        event.key === 'ArrowDown'
          ? Math.min(rows.length - 1, currentIdx + 1)
          : Math.max(0, currentIdx <= 0 ? 0 : currentIdx - 1);
      const nextRow = rows[nextIdx];
      if (nextRow) {
        setRowSelection({ [nextRow.id]: true });
        lastAnchorIndexRef.current = nextIdx;
        onActivateRow?.(nextRow.original);
        rowVirtualizer.scrollToIndex(nextIdx, { align: 'auto' });
      }
    },
    [activeRowId, onActivateRow, onDoubleClickRow, rowVirtualizer, rows, setRowSelection],
  );

  const totalWidth = table.getTotalSize();

  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col overflow-hidden rounded-(--dt-radius-lg) border border-(--dt-border-default) bg-(--dt-surface-base)',
        className,
      )}
    >
      {toolbar ? (
        <div className="border-b border-(--dt-border-subtle) px-3 py-2">{toolbar}</div>
      ) : null}

      {error ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <ErrorState error={error} onRetry={onRetry} />
        </div>
      ) : loading && data.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <LoadingState />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState title={emptyTitle ?? 'No records'} description={emptyDescription} />
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          className="min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <div style={{ minWidth: `${Math.max(totalWidth, 640)}px` }}>
            {/* Sticky Header */}
            <div className="sticky top-0 z-10 flex border-b border-(--dt-border-default) bg-(--dt-surface-subtle) font-medium text-(--dt-font-size-caption) text-muted-foreground">
              {table.getHeaderGroups().map((headerGroup) =>
                headerGroup.headers.map((header) => {
                  const pinned = header.column.getIsPinned();
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <div
                      key={header.id}
                      style={{
                        width: header.getSize(),
                        flexShrink: 0,
                        position: pinned ? 'sticky' : 'relative',
                        left: pinned === 'left' ? `${header.column.getStart('left')}px` : undefined,
                        right:
                          pinned === 'right' ? `${header.column.getAfter('right')}px` : undefined,
                        zIndex: pinned ? 12 : undefined,
                      }}
                      className={cn(
                        'group/header relative flex h-(--dt-table-header-h) items-center gap-1 border-r border-(--dt-border-subtle)/60 px-(--dt-table-cell-px) select-none last:border-r-0',
                        pinned && 'bg-(--dt-surface-subtle)',
                      )}
                    >
                      <button
                        type="button"
                        disabled={!canSort}
                        onClick={header.column.getToggleSortingHandler()}
                        className={cn(
                          'flex min-w-0 flex-1 items-center gap-1 text-left outline-none',
                          canSort
                            ? 'cursor-pointer hover:text-foreground focus-visible:text-foreground'
                            : 'cursor-default',
                        )}
                      >
                        <span className="truncate">
                          {header.isPlaceholder
                            ? null
                            : flexRender(header.column.columnDef.header, header.getContext())}
                        </span>
                        {canSort ? (
                          sorted === 'asc' ? (
                            <ArrowUp className="size-3 shrink-0 text-primary" aria-hidden="true" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown
                              className="size-3 shrink-0 text-primary"
                              aria-hidden="true"
                            />
                          ) : (
                            <ArrowUpDown
                              className="size-3 shrink-0 opacity-0 transition-opacity duration-150 group-focus-within/header:opacity-45 group-hover/header:opacity-45"
                              aria-hidden="true"
                            />
                          )
                        ) : null}
                      </button>

                      {header.column.getCanResize() ? (
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            header.column.resetSize();
                          }}
                          className="group/resizer absolute inset-y-0 -right-1.5 z-20 flex w-3 cursor-col-resize touch-none items-center justify-center select-none"
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              'h-3.5 w-px rounded-full bg-transparent transition-all duration-150',
                              'group-hover/header:bg-(--dt-border-strong)/65',
                              'group-hover/resizer:h-full group-hover/resizer:w-[2px] group-hover/resizer:rounded-none group-hover/resizer:bg-primary/80',
                              header.column.getIsResizing() &&
                                'h-full w-[2px] rounded-none bg-primary',
                            )}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                }),
              )}
            </div>

            {/* Virtualized Rows */}
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                position: 'relative',
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const row = rows[virtualRow.index];
                if (!row) return null;
                const isSelected = row.getIsSelected();
                const isActive = activeRowId === row.id;

                return (
                  <div
                    key={row.id}
                    data-index={virtualRow.index}
                    ref={rowVirtualizer.measureElement}
                    onClick={(e) => handleRowClick(row, virtualRow.index, e)}
                    onDoubleClick={() => onDoubleClickRow?.(row.original)}
                    onContextMenu={(e) => onRowContextMenu?.(row.original, e)}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className={cn(
                      'flex h-(--dt-table-row-h) cursor-pointer items-center border-b border-(--dt-border-subtle)/60 text-(--dt-font-size-table) transition-colors',
                      isActive
                        ? 'bg-primary/12 text-foreground'
                        : isSelected
                          ? 'bg-primary/8 text-foreground'
                          : 'bg-(--dt-surface-base) hover:bg-muted/45',
                    )}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const pinned = cell.column.getIsPinned();
                      return (
                        <div
                          key={cell.id}
                          style={{
                            width: cell.column.getSize(),
                            flexShrink: 0,
                            position: pinned ? 'sticky' : 'relative',
                            left:
                              pinned === 'left' ? `${cell.column.getStart('left')}px` : undefined,
                            right:
                              pinned === 'right' ? `${cell.column.getAfter('right')}px` : undefined,
                            zIndex: pinned ? 5 : undefined,
                          }}
                          className={cn(
                            'flex h-full min-w-0 items-center truncate px-(--dt-table-cell-px)',
                            pinned &&
                              (isActive ? 'bg-(--dt-surface-subtle)' : 'bg-(--dt-surface-base)'),
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
