import { listen } from '@tauri-apps/api/event';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Clipboard, Copy, Lock, Pin, Star, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { GlassSurface } from '@/components/effects';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toastManager } from '@/components/ui/toast';
import { formatRelativeTime } from '@/i18n/formatters';
import {
  invokeWindowHide,
  isTauriRuntime,
  type ClipboardChangedEventDto,
  type ClipboardItemSummaryDto,
} from '@/shared/ipc';
import { cn } from '@/shared/utils';
import { clipboardService } from '../services/clipboardService';

export function QuickPasteWindowPage(): ReactElement {
  const { t, i18n } = useTranslation(['clipboard', 'common']);
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [items, setItems] = useState<readonly ClipboardItemSummaryDto[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const composingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const loadItems = async (queryText: string): Promise<void> => {
    const res = await clipboardService.listItems({
      scope: 'all',
      search: queryText.trim() || undefined,
      limit: 120,
      offset: 0,
      pinnedFirst: true,
    });
    setItems(res.items);
    setSelectedIndex(0);
  };

  useEffect(() => {
    void loadItems('');
    const focusInput = (): void => {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    };
    focusInput();
    window.addEventListener('focus', focusInput);
    return () => window.removeEventListener('focus', focusInput);
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    const unlisten = listen<ClipboardChangedEventDto>('clipboard:changed', () => {
      void loadItems(search);
    });
    return () => {
      void unlisten.then((u) => u());
    };
  }, [search]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => 58,
    overscan: 8,
  });

  useEffect(() => {
    if (items.length > 0 && selectedIndex >= 0 && selectedIndex < items.length) {
      virtualizer.scrollToIndex(selectedIndex);
    }
  }, [selectedIndex, items.length, virtualizer]);

  const closeOrHide = (): void => {
    if (isTauriRuntime()) {
      void invokeWindowHide();
    } else {
      navigate('/clipboard');
    }
  };

  const triggerPaste = async (
    item: ClipboardItemSummaryDto | undefined,
    copyOnly: boolean,
  ): Promise<void> => {
    if (!item) {
      return;
    }
    try {
      const outcome = await clipboardService.pasteItem(
        item.id,
        copyOnly ? 'copyOnly' : 'pasteToTarget',
      );
      if (outcome.outcome !== 'pastedToTarget') {
        toastManager.add({
          type: 'info',
          title: t('quickPaste.copiedFallbackToast'),
        });
      }
      if (copyOnly) {
        closeOrHide();
      }
    } catch {
      toastManager.add({
        type: 'error',
        title: t('errors.writeClipboardFailed'),
      });
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.nativeEvent.isComposing || composingRef.current || e.keyCode === 229) {
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      if (search) {
        setSearch('');
        void loadItems('');
      } else {
        closeOrHide();
      }
      return;
    }

    if (items.length === 0) {
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(items.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(items.length - 1, prev + 6));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(0, prev - 6));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSelectedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setSelectedIndex(items.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void triggerPaste(items[selectedIndex], e.ctrlKey);
    } else if (e.key === 'Delete') {
      const cur = items[selectedIndex];
      if (cur) {
        e.preventDefault();
        void clipboardService.softDeleteItems([cur.id]).then(() => loadItems(search));
      }
    } else if (e.ctrlKey && e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      if (items[idx]) {
        e.preventDefault();
        void triggerPaste(items[idx], false);
      }
    }
  };

  return (
    <div
      className="flex h-screen w-screen flex-col bg-background/85 p-2 text-foreground select-none"
      onKeyDown={handleKeyDown}
      data-testid="quick-paste-window"
    >
      <GlassSurface
        preset="frosted"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border shadow-xl"
      >
        <div
          className="flex items-center justify-between gap-2 border-b border-border px-3 py-2"
          data-tauri-drag-region
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Clipboard className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{t('quickPaste.title')}</span>
          </div>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t('common:actions.close')}
            onClick={closeOrHide}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>

        <div className="border-b border-border p-2.5">
          <Input
            ref={inputRef}
            placeholder={t('quickPaste.searchPlaceholder')}
            value={search}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              composingRef.current = false;
              const next = (e.target as HTMLInputElement).value;
              setSearch(next);
              void loadItems(next);
            }}
            onChange={(e) => {
              const next = e.target.value;
              setSearch(next);
              if (!composingRef.current) {
                void loadItems(next);
              }
            }}
          />
        </div>

        <div ref={listRef} className="min-h-0 flex-1 overflow-auto p-1.5">
          {items.length === 0 ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-xs text-muted-foreground">
              {t('quickPaste.empty')}
            </div>
          ) : (
            <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
              {virtualizer.getVirtualItems().map((vRow) => {
                const item = items[vRow.index];
                if (!item) {
                  return null;
                }
                const active = vRow.index === selectedIndex;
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
                    className="pb-1"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIndex(vRow.index);
                        void triggerPaste(item, false);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                        active
                          ? 'border-primary bg-primary/12'
                          : 'border-transparent hover:bg-muted/60',
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {vRow.index < 9 ? (
                            <span className="rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground">
                              {vRow.index + 1}
                            </span>
                          ) : null}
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
                            <Lock className="h-3 w-3 shrink-0 text-amber-500" aria-hidden="true" />
                          ) : null}
                          <Badge variant="outline" className="px-1 py-0 text-[10px]">
                            {t(`kinds.${item.contentKind}`)}
                          </Badge>
                          <span className="truncate text-xs font-medium text-foreground">
                            {item.previewText}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span className="tabular-nums">
                          {formatRelativeTime(item.updatedAtMs, i18n.language)}
                        </span>
                        <span
                          role="button"
                          tabIndex={-1}
                          aria-label={t('actions.copyToClipboard')}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            void triggerPaste(item, true);
                          }}
                          className="rounded p-1 hover:bg-background"
                        >
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <footer className="border-t border-border bg-muted/40 px-3 py-1.5 text-[10px] text-muted-foreground">
          {t('quickPaste.hints')}
        </footer>
      </GlassSurface>
    </div>
  );
}

export default QuickPasteWindowPage;
