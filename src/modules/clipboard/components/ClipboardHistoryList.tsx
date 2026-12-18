import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Clipboard,
  Copy,
  FileText,
  Folder,
  Image as ImageIcon,
  Lock,
  Pin,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import { useRef, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { formatFileSize, formatRelativeTime } from '@/i18n/formatters';
import type { ClipboardItemSummaryDto } from '@/shared/ipc';
import { cn } from '@/shared/utils';
import type { ClipboardViewMode } from '../types/clipboardTypes';

interface ClipboardHistoryListProps {
  readonly items: readonly ClipboardItemSummaryDto[];
  readonly selectedId: string | null;
  readonly selectedIds: readonly string[];
  readonly viewMode: ClipboardViewMode;
  readonly isTrashScope: boolean;
  readonly onSelect: (id: string) => void;
  readonly onToggleMultiSelect: (id: string) => void;
  readonly onPaste: (id: string) => void;
  readonly onCopy: (id: string) => void;
  readonly onTogglePin: (id: string, next: boolean) => void;
  readonly onToggleFavorite: (id: string, next: boolean) => void;
  readonly onDelete: (id: string) => void;
  readonly onRestore: (id: string) => void;
}

export function ClipboardHistoryList({
  items,
  selectedId,
  selectedIds,
  viewMode,
  isTrashScope,
  onSelect,
  onToggleMultiSelect,
  onPaste,
  onCopy,
  onTogglePin,
  onToggleFavorite,
  onDelete,
  onRestore,
}: ClipboardHistoryListProps): ReactElement {
  const { t, i18n } = useTranslation('clipboard');
  const scrollRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 82,
    overscan: 10,
  });

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (items.length === 0) {
      return;
    }
    const idx = selectedId ? items.findIndex((x) => x.id === selectedId) : -1;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = items[Math.min(items.length - 1, Math.max(0, idx + 1))];
      if (next) {
        onSelect(next.id);
        virtualizer.scrollToIndex(items.indexOf(next));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = items[Math.max(0, idx - 1)];
      if (prev) {
        onSelect(prev.id);
        virtualizer.scrollToIndex(items.indexOf(prev));
      }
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

  if (items.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          icon={<Clipboard className="h-8 w-8 text-muted-foreground" aria-hidden="true" />}
          title={t('quickPaste.empty')}
          description={t('moduleSubtitle')}
        />
      </div>
    );
  }

  if (viewMode === 'grid') {
    return (
      <div
        ref={scrollRef}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className="flex-1 overflow-auto p-3 outline-none"
      >
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          {items.map((item) => {
            const active = item.id === selectedId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                onDoubleClick={() => onPaste(item.id)}
                className={cn(
                  'flex flex-col overflow-hidden rounded-lg border text-left transition-colors',
                  active
                    ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                    : 'border-border bg-card hover:bg-muted/40',
                )}
              >
                <div className="flex h-28 items-center justify-center bg-muted/40 p-2">
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.previewText}
                      className="max-h-full max-w-full rounded object-contain"
                    />
                  ) : item.hasImage ? (
                    <ImageIcon className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <p className="line-clamp-4 text-xs text-foreground/80">{item.previewText}</p>
                  )}
                </div>
                <div className="flex items-center justify-between gap-1.5 border-t border-border px-2.5 py-1.5 text-[11px]">
                  <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                    {t(`kinds.${item.contentKind}`)}
                  </Badge>
                  <span className="truncate text-muted-foreground">
                    {formatRelativeTime(item.updatedAtMs, i18n.language)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="flex-1 overflow-auto outline-none"
      data-testid="clipboard-history-list"
    >
      <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
        {virtualizer.getVirtualItems().map((vRow) => {
          const item = items[vRow.index];
          if (!item) {
            return null;
          }
          const isSelected = item.id === selectedId;
          const isChecked = selectedIds.includes(item.id);

          return (
            <div
              key={item.id}
              data-index={vRow.index}
              ref={virtualizer.measureElement}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${vRow.start}px)`,
              }}
              className="border-b border-border/60"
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
                        'flex cursor-pointer items-start gap-2.5 px-3 py-2.5 transition-colors',
                        isSelected ? 'bg-primary/10' : 'hover:bg-muted/50',
                      )}
                    >
                      <div
                        className="pt-0.5"
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => onToggleMultiSelect(item.id)}
                        />
                      </div>

                      {item.thumbnailDataUrl ? (
                        <img
                          src={item.thumbnailDataUrl}
                          alt={item.previewText}
                          className="h-11 w-14 shrink-0 rounded border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground">
                          {item.hasImage ? (
                            <ImageIcon className="h-4 w-4" aria-hidden="true" />
                          ) : item.hasFiles ? (
                            <Folder className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {item.isPinned ? (
                              <Pin className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                            ) : null}
                            {item.isFavorite ? (
                              <Star
                                className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500"
                                aria-hidden="true"
                              />
                            ) : null}
                            {item.isSensitive ? (
                              <Lock
                                className="h-3 w-3 shrink-0 text-amber-500"
                                aria-hidden="true"
                              />
                            ) : null}
                            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                              {t(`kinds.${item.contentKind}`)}
                            </Badge>
                            {item.contentKind === 'color' ? (
                              <span
                                className="inline-block h-3 w-3 rounded-sm border border-border"
                                style={{ backgroundColor: item.previewText.trim() }}
                              />
                            ) : null}
                            {item.sourceAppName ? (
                              <span className="truncate text-[11px] text-muted-foreground">
                                {item.sourceAppName}
                              </span>
                            ) : null}
                          </div>
                          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                            {formatRelativeTime(item.updatedAtMs, i18n.language)}
                          </span>
                        </div>

                        <p className="line-clamp-2 break-all text-xs leading-relaxed text-foreground">
                          {item.previewText}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span className="tabular-nums">
                            {formatFileSize(item.byteLen, i18n.language)}
                          </span>
                          {item.hasHtml ? <span>HTML</span> : null}
                          {item.hasRtf ? <span>RTF</span> : null}
                          {item.fileCount > 0 ? <span>{item.fileCount} files</span> : null}
                          {item.tags.slice(0, 3).map((tag) => (
                            <Badge key={tag} variant="secondary" className="px-1 py-0 text-[10px]">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  }
                />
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
              </ContextMenu>
            </div>
          );
        })}
      </div>
    </div>
  );
}
