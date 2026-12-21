import { useVirtualizer } from '@tanstack/react-virtual';
import { Clipboard, Copy, Lock, Pin, RotateCcw, Star, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/data-display';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { formatFileSize, formatRelativeTime } from '@/i18n/formatters';
import type { ClipboardItemSummaryDto, ContentKind } from '@/shared/ipc';
import { cn } from '@/shared/utils';
import {
  extractSafeColorValue,
  getClipboardTimeGroup,
  getContentKindDotColor,
  type ClipboardTimeGroupKey,
  type ClipboardViewMode,
} from '../types/clipboardTypes';

const CAPSULE_KINDS: readonly (ContentKind | 'all')[] = [
  'all',
  'text',
  'url',
  'json',
  'markdown',
  'image',
  'files',
];

type VirtualRow =
  | { readonly kind: 'group'; readonly id: string; readonly label: string }
  | { readonly kind: 'item'; readonly id: string; readonly item: ClipboardItemSummaryDto };

interface ClipboardHistoryListProps {
  readonly items: readonly ClipboardItemSummaryDto[];
  readonly totalMatched: number;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly selectedId: string | null;
  readonly selectedIds: readonly string[];
  readonly contentKindFilter: ContentKind | 'all';
  readonly viewMode: ClipboardViewMode;
  readonly isTrashScope: boolean;
  readonly onSelect: (id: string) => void;
  readonly onKindFilterChange: (kind: ContentKind | 'all') => void;
  readonly onToggleMultiSelect: (id: string) => void;
  readonly onLoadMore: () => void;
  readonly onPaste: (id: string) => void;
  readonly onCopy: (id: string) => void;
  readonly onTogglePin: (id: string, next: boolean) => void;
  readonly onToggleFavorite: (id: string, next: boolean) => void;
  readonly onDelete: (id: string) => void;
  readonly onRestore: (id: string) => void;
}

export function ClipboardHistoryList({
  items,
  totalMatched,
  hasMore,
  loadingMore,
  selectedId,
  selectedIds,
  contentKindFilter,
  viewMode,
  isTrashScope,
  onSelect,
  onKindFilterChange,
  onToggleMultiSelect,
  onLoadMore,
  onPaste,
  onCopy,
  onTogglePin,
  onToggleFavorite,
  onDelete,
  onRestore,
}: ClipboardHistoryListProps): ReactElement {
  const { t, i18n } = useTranslation('clipboard');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [referenceNowMs] = useState(() => Date.now());

  const hasMultiSelection = selectedIds.length > 0;

  const capsuleKinds = useMemo((): readonly (ContentKind | 'all')[] => {
    if (contentKindFilter !== 'all' && !CAPSULE_KINDS.includes(contentKindFilter)) {
      return ['all', contentKindFilter, ...CAPSULE_KINDS.slice(1)];
    }
    return CAPSULE_KINDS;
  }, [contentKindFilter]);

  const virtualRows = useMemo((): readonly VirtualRow[] => {
    const out: VirtualRow[] = [];
    let lastGroup: ClipboardTimeGroupKey | null = null;
    for (const item of items) {
      const grp = getClipboardTimeGroup(item.updatedAtMs, item.isPinned, referenceNowMs);
      if (grp !== lastGroup) {
        lastGroup = grp;
        out.push({
          kind: 'group',
          id: `grp:${grp}:${out.length}`,
          label: t(`quickPaste.groups.${grp}`),
        });
      }
      out.push({ kind: 'item', id: item.id, item });
    }
    return out;
  }, [items, referenceNowMs, t]);

  const itemRowIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    virtualRows.forEach((row, idx) => {
      if (row.kind === 'item') {
        map.set(row.id, idx);
      }
    });
    return map;
  }, [virtualRows]);

  const virtualizer = useVirtualizer({
    count: virtualRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (idx) => (virtualRows[idx]?.kind === 'group' ? 28 : 58),
    overscan: 12,
  });

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (items.length === 0) {
      return;
    }
    const idx = selectedId ? items.findIndex((x) => x.id === selectedId) : -1;
    const selectAt = (nextIdx: number): void => {
      const clamped = Math.max(0, Math.min(items.length - 1, nextIdx));
      const target = items[clamped];
      if (target) {
        onSelect(target.id);
        if (viewMode === 'list') {
          const rowIdx = itemRowIndexMap.get(target.id);
          if (rowIdx !== undefined) {
            virtualizer.scrollToIndex(rowIdx, { align: 'auto' });
          }
        }
      }
    };

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectAt(idx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectAt(idx - 1);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      selectAt(idx + 8);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      selectAt(idx - 8);
    } else if (e.key === 'Home') {
      e.preventDefault();
      selectAt(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      selectAt(items.length - 1);
    } else if (e.key === 'Enter' && selectedId) {
      e.preventDefault();
      if (e.ctrlKey) {
        onCopy(selectedId);
      } else {
        onPaste(selectedId);
      }
    } else if (e.key === 'Delete' && selectedId) {
      e.preventDefault();
      onDelete(selectedId);
    }
  };

  const renderCapsuleStrip = (): ReactElement => (
    <div className="dt-scrollbar-none flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 py-2.5">
      {capsuleKinds.map((kind) => {
        const active = contentKindFilter === kind;
        return (
          <button
            key={kind}
            type="button"
            onClick={() => onKindFilterChange(kind)}
            className={cn(
              'inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
              active ? 'dt-linear-pill-active' : 'dt-linear-pill-idle',
            )}
          >
            {kind === 'all' ? t('quickPaste.tabs.all') : t(`kinds.${kind}`)}
          </button>
        );
      })}
    </div>
  );

  const renderContextMenuPopup = (item: ClipboardItemSummaryDto): ReactElement => (
    <ContextMenuPopup>
      {!isTrashScope ? (
        <>
          <ContextMenuItem onClick={() => onPaste(item.id)}>
            <Clipboard className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.pasteToTarget')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => onCopy(item.id)}>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.copyToClipboard')}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => onTogglePin(item.id, !item.isPinned)}>
            <Pin className="h-3.5 w-3.5" aria-hidden="true" />
            {item.isPinned ? t('actions.unpin') : t('actions.pin')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => onToggleFavorite(item.id, !item.isFavorite)}>
            <Star className="h-3.5 w-3.5" aria-hidden="true" />
            {item.isFavorite ? t('actions.unfavorite') : t('actions.favorite')}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onClick={() => onDelete(item.id)}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.moveToTrash')}
          </ContextMenuItem>
        </>
      ) : (
        <>
          <ContextMenuItem onClick={() => onRestore(item.id)}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.restore')}
          </ContextMenuItem>
          <ContextMenuItem variant="destructive" onClick={() => onDelete(item.id)}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.deleteForever')}
          </ContextMenuItem>
        </>
      )}
    </ContextMenuPopup>
  );

  const renderPaginationFooter = (): ReactElement | null => {
    if (!hasMore && items.length < 50) {
      return null;
    }
    return (
      <div className="flex shrink-0 items-center justify-between gap-2 px-3.5 py-2 text-[11px] text-muted-foreground">
        <span className="tabular-nums">
          {t('list.showingCount', { shown: items.length, total: totalMatched })}
        </span>
        {hasMore ? (
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="dt-linear-pill-idle inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-medium transition-colors disabled:opacity-50"
          >
            {loadingMore ? t('states.reading') : t('actions.loadMore')}
          </button>
        ) : null}
      </div>
    );
  };

  if (items.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {renderCapsuleStrip()}
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            icon={<Clipboard className="h-7 w-7 text-muted-foreground/70" aria-hidden="true" />}
            title={t('quickPaste.empty')}
            description={t('moduleSubtitle')}
          />
        </div>
      </div>
    );
  }

  if (viewMode === 'grid') {
    return (
      <div
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden outline-none"
      >
        {renderCapsuleStrip()}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div ref={scrollRef} className="h-full overflow-auto px-3 pb-10 pt-0.5">
            <div className="grid grid-cols-2 gap-2.5">
              {items.map((item) => {
                const active = item.id === selectedId;
                const isChecked = selectedIds.includes(item.id);
                const dotColor = getContentKindDotColor(item);
                const safeColor =
                  item.contentKind === 'color' ? extractSafeColorValue(item.previewText) : null;
                return (
                  <ContextMenu key={item.id}>
                    <ContextMenuTrigger
                      render={
                        <div
                          role="button"
                          tabIndex={-1}
                          onClick={() => onSelect(item.id)}
                          onDoubleClick={() => onPaste(item.id)}
                          className={cn(
                            'group relative flex cursor-pointer flex-col overflow-hidden rounded-xl bg-[var(--cb-s2)] transition-shadow',
                            active
                              ? 'shadow-[inset_0_0_0_1px_var(--cb-pill-ring),var(--cb-rim)] ring-1 ring-foreground/20'
                              : 'shadow-[inset_0_0_0_1px_var(--cb-hairline)] hover:shadow-[inset_0_0_0_1px_var(--cb-pill-ring)]',
                          )}
                        >
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={cn(
                              'absolute left-2 top-2 z-10 rounded-md bg-[var(--cb-s1)]/85 p-0.5 backdrop-blur-sm transition-opacity',
                              isChecked || hasMultiSelection
                                ? 'opacity-100'
                                : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100',
                            )}
                          >
                            <Checkbox
                              checked={isChecked}
                              aria-label={t('list.selectItem')}
                              onCheckedChange={() => onToggleMultiSelect(item.id)}
                            />
                          </div>

                          <div className="flex h-24 items-center justify-center overflow-hidden p-2">
                            {item.thumbnailDataUrl ? (
                              <img
                                src={item.thumbnailDataUrl}
                                alt={item.previewText}
                                loading="lazy"
                                className="h-full w-full rounded-lg object-cover"
                              />
                            ) : safeColor ? (
                              <div
                                className="h-12 w-12 rounded-xl shadow-[inset_0_0_0_1px_var(--cb-hairline)]"
                                style={{ backgroundColor: safeColor }}
                              />
                            ) : (
                              <p className="line-clamp-3 break-all px-1 text-[11.5px] leading-relaxed text-foreground/85">
                                {item.previewText}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-1.5 px-2.5 pb-2 pt-0.5 text-[11px] text-muted-foreground">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: dotColor }}
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {item.sourceAppName ?? t(`kinds.${item.contentKind}`)}
                              </span>
                            </span>
                            <span className="shrink-0 tabular-nums">
                              {formatRelativeTime(item.updatedAtMs, i18n.language)}
                            </span>
                          </div>
                        </div>
                      }
                    />
                    {renderContextMenuPopup(item)}
                  </ContextMenu>
                );
              })}
            </div>
          </div>
          <div
            className="dt-linear-fade-s1 pointer-events-none absolute inset-x-0 bottom-0 h-8"
            aria-hidden="true"
          />
        </div>
        {renderPaginationFooter()}
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden outline-none"
      data-testid="clipboard-history-list"
    >
      {renderCapsuleStrip()}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={scrollRef} className="h-full overflow-auto pb-8">
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
            {virtualizer.getVirtualItems().map((vRow) => {
              const row = virtualRows[vRow.index];
              if (!row) {
                return null;
              }
              if (row.kind === 'group') {
                return (
                  <div
                    key={row.id}
                    data-index={vRow.index}
                    ref={virtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className="px-4 pb-1 pt-2.5 text-[11px] font-medium text-muted-foreground/75"
                  >
                    {row.label}
                  </div>
                );
              }

              const { item } = row;
              const isSelected = item.id === selectedId;
              const isChecked = selectedIds.includes(item.id);
              const dotColor = getContentKindDotColor(item);
              const safeColor =
                item.contentKind === 'color' ? extractSafeColorValue(item.previewText) : null;

              return (
                <div
                  key={row.id}
                  data-index={vRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className="px-2 py-[1px]"
                >
                  <ContextMenu>
                    <ContextMenuTrigger
                      render={
                        <div
                          role="button"
                          tabIndex={-1}
                          onClick={() => onSelect(item.id)}
                          onDoubleClick={() => onPaste(item.id)}
                          className={cn(
                            'group relative flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors',
                            isSelected ? 'dt-linear-pill-active' : 'hover:bg-[var(--cb-s3-hover)]',
                          )}
                        >
                          <div className="relative flex w-5 shrink-0 items-center justify-center">
                            <span
                              className={cn(
                                'inline-flex transition-opacity',
                                isChecked || hasMultiSelection
                                  ? 'opacity-0'
                                  : 'opacity-100 group-hover:opacity-0',
                              )}
                            >
                              {safeColor ? (
                                <span
                                  className="h-2.5 w-2.5 rounded-[3px] shadow-[inset_0_0_0_1px_var(--cb-hairline)]"
                                  style={{ backgroundColor: safeColor }}
                                  aria-hidden="true"
                                />
                              ) : (
                                <span
                                  className="h-[7px] w-[7px] rounded-full"
                                  style={{ backgroundColor: dotColor }}
                                  aria-hidden="true"
                                />
                              )}
                            </span>
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'absolute inset-0 flex items-center justify-center transition-opacity',
                                isChecked || hasMultiSelection
                                  ? 'opacity-100'
                                  : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100',
                              )}
                            >
                              <Checkbox
                                checked={isChecked}
                                aria-label={t('list.selectItem')}
                                onCheckedChange={() => onToggleMultiSelect(item.id)}
                              />
                            </div>
                          </div>

                          {item.thumbnailDataUrl ? (
                            <img
                              src={item.thumbnailDataUrl}
                              alt={item.previewText}
                              loading="lazy"
                              className="h-9 w-11 shrink-0 rounded-md object-cover shadow-[inset_0_0_0_1px_var(--cb-hairline)]"
                            />
                          ) : null}

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-[12.5px] font-medium leading-snug text-foreground">
                                {item.previewText}
                              </p>
                              <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                                {formatRelativeTime(item.updatedAtMs, i18n.language)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <div className="flex min-w-0 items-center gap-1.5 truncate">
                                {item.sourceAppName ? (
                                  <span className="truncate">{item.sourceAppName}</span>
                                ) : (
                                  <span className="truncate">{t(`kinds.${item.contentKind}`)}</span>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className="shrink-0 tabular-nums">
                                  {formatFileSize(item.byteLen, i18n.language)}
                                </span>
                                {item.hasHtml ? <span className="shrink-0">HTML</span> : null}
                                {item.hasRtf ? <span className="shrink-0">RTF</span> : null}
                                {item.fileCount > 0 ? (
                                  <span className="shrink-0">
                                    {t('list.fileCount', { count: item.fileCount })}
                                  </span>
                                ) : null}
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                {item.isPinned ? (
                                  <Pin
                                    className="h-2.5 w-2.5 text-muted-foreground"
                                    aria-hidden="true"
                                  />
                                ) : null}
                                {item.isFavorite ? (
                                  <Star
                                    className="h-2.5 w-2.5 fill-amber-400 text-amber-400"
                                    aria-hidden="true"
                                  />
                                ) : null}
                                {item.isSensitive ? (
                                  <Lock className="h-2.5 w-2.5 text-rose-400" aria-hidden="true" />
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </div>
                      }
                    />
                    {renderContextMenuPopup(item)}
                  </ContextMenu>
                </div>
              );
            })}
          </div>
        </div>
        <div
          className="dt-linear-fade-s1 pointer-events-none absolute inset-x-0 bottom-0 h-8"
          aria-hidden="true"
        />
      </div>
      {renderPaginationFooter()}
    </div>
  );
}
