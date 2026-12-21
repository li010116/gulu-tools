import { listen } from '@tauri-apps/api/event';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowLeft,
  ArrowUpRight,
  Code2,
  Copy,
  CornerDownLeft,
  CornerUpLeft,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Folder,
  GripVertical,
  Link2,
  ListFilter,
  Lock,
  Pin,
  Scissors,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toastManager } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { formatFileSize, formatRelativeTime } from '@/i18n/formatters';
import {
  invokeWindowFocus,
  invokeWindowHide,
  invokeWindowShow,
  isTauriRuntime,
  startCurrentWindowDragging,
  type ClipboardChangedEventDto,
  type ClipboardItemDetailDto,
  type ClipboardItemSummaryDto,
  type ContentKind,
  type PasteActionMode,
  type SnippetDto,
} from '@/shared/ipc';
import { cn } from '@/shared/utils';
import { ActionTooltip } from '../components/ActionTooltip';
import { TextSplitterPanel } from '../components/TextSplitterPanel';
import { clipboardService } from '../services/clipboardService';
import { extractSafeColorValue } from '../types/clipboardTypes';

type QuickTab = 'all' | 'text' | 'images' | 'code' | 'favorites' | 'files' | 'snippets';

const PRIMARY_TABS: readonly QuickTab[] = ['all', 'text', 'images', 'code', 'favorites'];
const EXTRA_SCOPES: readonly QuickTab[] = ['files', 'snippets'];
const BUILTIN_VARS = new Set(['date', 'time', 'datetime', 'uuid', 'clipboard']);

const CODE_KINDS = new Set<ContentKind>([
  'json',
  'xml',
  'yaml',
  'toml',
  'sql',
  'html',
  'css',
  'javascript',
  'typescript',
  'python',
  'java',
  'shell',
  'markdown',
  'uuid',
  'base64',
  'ipv4',
  'ipv6',
  'timestamp',
]);

const TEXT_KINDS = new Set<ContentKind>([
  'text',
  'longText',
  'richText',
  'url',
  'email',
  'phone',
  'filePath',
  'color',
  'number',
]);

function getSemanticDotColor(item: ClipboardItemSummaryDto, isSelected: boolean): string {
  if (item.isSensitive) {
    return '#f87171';
  }
  if (item.hasImage || item.contentKind === 'image') {
    return '#f97316';
  }
  if (item.hasFiles || item.contentKind === 'files') {
    return '#eab308';
  }
  if (CODE_KINDS.has(item.contentKind)) {
    return '#a855f7';
  }
  if (item.contentKind === 'color') {
    return extractSafeColorValue(item.previewText) ?? '#f472b6';
  }
  if (isSelected) {
    return '#22c55e';
  }
  if (item.contentKind === 'text' || item.contentKind === 'url' || item.contentKind === 'email') {
    return '#3b82f6';
  }
  return '#6e7076';
}

function renderMonochromeIcon(item: ClipboardItemSummaryDto): ReactElement {
  if (item.isSensitive) {
    return <Lock className="h-[18px] w-[18px]" aria-hidden="true" />;
  }
  if (item.hasFiles || item.contentKind === 'files') {
    return <Folder className="h-[18px] w-[18px]" aria-hidden="true" />;
  }
  if (CODE_KINDS.has(item.contentKind)) {
    return <Code2 className="h-[18px] w-[18px]" aria-hidden="true" />;
  }
  if (item.contentKind === 'url') {
    return <Link2 className="h-[18px] w-[18px]" aria-hidden="true" />;
  }
  return <FileText className="h-[18px] w-[18px]" aria-hidden="true" />;
}

function formatPrimaryTitle(item: ClipboardItemSummaryDto): string {
  if (item.hasFiles && item.fileNamesPreview.length > 0) {
    const first = item.fileNamesPreview[0] ?? item.previewText;
    return item.fileCount > 1 ? `${first} (+${item.fileCount - 1})` : first;
  }
  const singleLine = item.previewText.replace(/\s+/g, ' ').trim();
  if (item.contentKind === 'url') {
    return singleLine.replace(/^https?:\/\/(www\.)?/i, '');
  }
  return singleLine || item.previewText;
}

export function QuickPasteWindowPage(): ReactElement {
  const { t, i18n } = useTranslation(['clipboard', 'common']);
  const navigate = useNavigate();

  const [scope, setScope] = useState<QuickTab>('all');
  const [search, setSearch] = useState('');
  const [rawItems, setRawItems] = useState<readonly ClipboardItemSummaryDto[]>([]);
  const [snippets, setSnippets] = useState<readonly SnippetDto[]>([]);
  const [sourceAppFilter, setSourceAppFilter] = useState<string>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [detail, setDetail] = useState<ClipboardItemDetailDto | null>(null);
  const [loadedDetailKey, setLoadedDetailKey] = useState<string | null>(null);
  const [revealedForId, setRevealedForId] = useState<string | null>(null);
  const [splitForId, setSplitForId] = useState<string | null>(null);
  const [targetProcessName, setTargetProcessName] = useState<string | null>(null);

  const [filterOpen, setFilterOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const composingRef = useRef(false);
  const searchRef = useRef('');
  const scopeRef = useRef<QuickTab>('all');
  const searchTimerRef = useRef<number | undefined>(undefined);
  const detailTimerRef = useRef<number | undefined>(undefined);
  const reqSeqRef = useRef(0);
  const detailSeqRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const sourceApps = useMemo(() => {
    const set = new Set<string>();
    for (const item of rawItems) {
      if (item.sourceAppName) {
        set.add(item.sourceAppName);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rawItems]);

  const items = useMemo(() => {
    return rawItems.filter((item) => {
      if (sourceAppFilter !== 'all' && item.sourceAppName !== sourceAppFilter) {
        return false;
      }
      if (scope === 'code') {
        return CODE_KINDS.has(item.contentKind);
      }
      if (scope === 'text') {
        return (
          TEXT_KINDS.has(item.contentKind) &&
          !item.hasImage &&
          !item.hasFiles &&
          !CODE_KINDS.has(item.contentKind)
        );
      }
      return true;
    });
  }, [rawItems, scope, sourceAppFilter]);

  const filteredSnippets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return snippets;
    }
    return snippets.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.groupName.toLowerCase().includes(q) ||
        s.content.toLowerCase().includes(q),
    );
  }, [search, snippets]);

  const activeCount = scope === 'snippets' ? filteredSnippets.length : items.length;
  const clampedIndex = activeCount > 0 ? Math.min(selectedIndex, activeCount - 1) : 0;
  const activeItem = scope === 'snippets' ? null : (items[clampedIndex] ?? null);
  const activeSnippet = scope === 'snippets' ? (filteredSnippets[clampedIndex] ?? null) : null;

  const loadStatusMeta = useCallback(async (): Promise<void> => {
    try {
      const st = await clipboardService.getStatus();
      setTargetProcessName(st.targetProcessName ?? null);
    } catch {
      // Ignore transient status fetch failure in preview environments.
    }
  }, []);

  const loadData = useCallback(async (queryText: string, nextScope: QuickTab): Promise<void> => {
    const reqId = ++reqSeqRef.current;
    try {
      if (nextScope === 'snippets') {
        const list = await clipboardService.listSnippets();
        if (reqId === reqSeqRef.current) {
          setSnippets(list);
          setSelectedIndex(0);
        }
        return;
      }
      const backendScope =
        nextScope === 'images' || nextScope === 'files' || nextScope === 'favorites'
          ? nextScope
          : 'all';
      const res = await clipboardService.listItems({
        scope: backendScope,
        search: queryText.trim() || undefined,
        limit: 200,
        offset: 0,
        pinnedFirst: true,
      });
      if (reqId === reqSeqRef.current) {
        setRawItems(res.items);
        setSelectedIndex(0);
      }
    } catch {
      if (reqId === reqSeqRef.current) {
        if (nextScope === 'snippets') {
          setSnippets([]);
        } else {
          setRawItems([]);
        }
      }
    }
  }, []);

  const scheduleLoad = useCallback(
    (queryText: string, nextScope: QuickTab): void => {
      searchRef.current = queryText;
      scopeRef.current = nextScope;
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = window.setTimeout(() => {
        void loadData(queryText, nextScope);
      }, 100);
    },
    [loadData],
  );

  const switchScope = useCallback(
    (nextScope: QuickTab): void => {
      setScope(nextScope);
      scopeRef.current = nextScope;
      setRevealedForId(null);
      setSplitForId(null);
      setSelectedIndex(0);
      setFilterOpen(false);
      setOptionsOpen(false);
      void loadData(searchRef.current, nextScope);
      inputRef.current?.focus();
    },
    [loadData],
  );

  // Set transparent HTML/body so the 14px rounded corners clip cleanly on Windows.
  useEffect(() => {
    const htmlEl = document.documentElement;
    const prev = htmlEl.getAttribute('data-window-surface');
    htmlEl.setAttribute('data-window-surface', 'raycast');
    return () => {
      if (prev === null) {
        htmlEl.removeAttribute('data-window-surface');
      } else {
        htmlEl.setAttribute('data-window-surface', prev);
      }
    };
  }, []);

  useEffect(() => {
    void loadData('', 'all');
    void loadStatusMeta();
    const onFocus = (): void => {
      void loadStatusMeta();
      window.setTimeout(() => inputRef.current?.focus(), 20);
    };
    window.setTimeout(() => inputRef.current?.focus(), 20);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearTimeout(searchTimerRef.current);
      window.clearTimeout(detailTimerRef.current);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadData, loadStatusMeta]);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    const unlisten = listen<ClipboardChangedEventDto>('clipboard:changed', (evt) => {
      setTargetProcessName(evt.payload.status.targetProcessName ?? null);
      const reason = evt.payload.reason;
      if (
        reason === 'paused' ||
        reason === 'resumed' ||
        reason === 'excluded' ||
        reason === 'status'
      ) {
        return;
      }
      void loadData(searchRef.current, scopeRef.current);
    });
    return () => {
      void unlisten.then((u) => u());
    };
  }, [loadData]);

  const activeItemId = activeItem?.id ?? null;
  const revealSensitive = Boolean(activeItemId && revealedForId === activeItemId);
  const isSplitOpen = Boolean(activeItemId && splitForId === activeItemId);
  const targetDetailKey = activeItemId ? `${activeItemId}:${String(revealSensitive)}` : null;
  const effectiveDetail = targetDetailKey && loadedDetailKey === targetDetailKey ? detail : null;
  const detailLoading = Boolean(targetDetailKey && loadedDetailKey !== targetDetailKey);

  useEffect(() => {
    if (!activeItemId || scope === 'snippets' || !targetDetailKey) {
      return;
    }
    const seq = ++detailSeqRef.current;
    window.clearTimeout(detailTimerRef.current);
    detailTimerRef.current = window.setTimeout(() => {
      void clipboardService
        .getItemDetail(activeItemId, revealSensitive)
        .then((res) => {
          if (seq === detailSeqRef.current) {
            setDetail(res);
            setLoadedDetailKey(targetDetailKey);
          }
        })
        .catch(() => {
          if (seq === detailSeqRef.current) {
            setDetail(null);
            setLoadedDetailKey(targetDetailKey);
          }
        });
    }, 55);
    return () => {
      window.clearTimeout(detailTimerRef.current);
    };
  }, [activeItemId, revealSensitive, scope, targetDetailKey]);

  const virtualizer = useVirtualizer({
    count: activeCount,
    getScrollElement: () => listRef.current,
    estimateSize: () => 56,
    overscan: 10,
  });

  useEffect(() => {
    if (activeCount > 0) {
      virtualizer.scrollToIndex(clampedIndex, { align: 'auto' });
    }
  }, [activeCount, clampedIndex, virtualizer]);

  const closeOrHide = useCallback((): void => {
    if (isTauriRuntime()) {
      void invokeWindowHide('clipboard').catch(() => {});
    } else {
      navigate('/clipboard');
    }
  }, [navigate]);

  const openMainClipboard = useCallback((): void => {
    if (isTauriRuntime()) {
      void invokeWindowShow('main')
        .then(() => invokeWindowFocus('main'))
        .catch(() => {});
      void invokeWindowHide('clipboard').catch(() => {});
    } else {
      navigate('/clipboard');
    }
  }, [navigate]);

  const notifyOutcome = useCallback(
    (outcome: string, mode: PasteActionMode): void => {
      if (mode === 'copyOnly') {
        toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
        return;
      }
      if (outcome === 'permissionOrUipiBlockedCopiedOnly') {
        toastManager.add({ type: 'warning', title: t('quickPaste.uipiBlockedToast') });
      } else if (outcome === 'targetUnavailableCopiedOnly') {
        toastManager.add({ type: 'info', title: t('quickPaste.targetUnavailableToast') });
      } else if (outcome === 'copiedOnly') {
        toastManager.add({ type: 'info', title: t('quickPaste.copiedFallbackToast') });
      }
    },
    [t],
  );

  const triggerItemPaste = useCallback(
    async (item: ClipboardItemSummaryDto | undefined, mode: PasteActionMode): Promise<void> => {
      if (!item) {
        return;
      }
      try {
        const res = await clipboardService.pasteItem(item.id, mode);
        notifyOutcome(res.outcome, mode);
        if (mode !== 'copyOnly' && isTauriRuntime()) {
          void invokeWindowHide('clipboard').catch(() => {});
        }
      } catch {
        toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
      }
    },
    [notifyOutcome, t],
  );

  const triggerSnippetPaste = useCallback(
    async (snip: SnippetDto | undefined, mode: PasteActionMode): Promise<void> => {
      if (!snip) {
        return;
      }
      const hasCustomVars = snip.variables.some((v) => !BUILTIN_VARS.has(v));
      if (hasCustomVars) {
        toastManager.add({ type: 'info', title: t('quickPaste.snippetVarsNotice') });
        openMainClipboard();
        return;
      }
      try {
        const res = await clipboardService.renderAndPasteSnippet(snip.id, {}, mode);
        notifyOutcome(res.outcome, mode);
        if (mode !== 'copyOnly' && isTauriRuntime()) {
          void invokeWindowHide('clipboard').catch(() => {});
        }
      } catch {
        toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
      }
    },
    [notifyOutcome, openMainClipboard, t],
  );

  const handleTogglePin = useCallback(
    async (item: ClipboardItemSummaryDto): Promise<void> => {
      try {
        await clipboardService.updateFlags({ ids: [item.id], isPinned: !item.isPinned });
        void loadData(searchRef.current, scopeRef.current);
      } catch {
        toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
      }
    },
    [loadData, t],
  );

  const handleToggleFavorite = useCallback(
    async (item: ClipboardItemSummaryDto): Promise<void> => {
      try {
        await clipboardService.updateFlags({
          ids: [item.id],
          isFavorite: !item.isFavorite,
        });
        void loadData(searchRef.current, scopeRef.current);
      } catch {
        toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
      }
    },
    [loadData, t],
  );

  const handleDelete = useCallback(
    async (item: ClipboardItemSummaryDto): Promise<void> => {
      try {
        await clipboardService.softDeleteItems([item.id]);
        void loadData(searchRef.current, scopeRef.current);
      } catch {
        toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
      }
    },
    [loadData, t],
  );

  const previewText = effectiveDetail?.plainText ?? effectiveDetail?.rtfPlainText ?? '';
  const previewMasked = Boolean(activeItem?.isSensitive && !revealSensitive);
  const previewColor =
    activeItem?.contentKind === 'color' ? extractSafeColorValue(previewText) : null;
  const isMonoPreview = activeItem ? CODE_KINDS.has(activeItem.contentKind) : false;

  const handleDragStart = useCallback((e: MouseEvent<HTMLElement>): void => {
    if (e.button !== 0) {
      return;
    }
    e.preventDefault();
    void startCurrentWindowDragging();
  }, []);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.nativeEvent.isComposing || composingRef.current || e.keyCode === 229) {
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setFilterOpen(false);
      setOptionsOpen((v) => !v);
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      openMainClipboard();
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      if (filterOpen || optionsOpen) {
        setFilterOpen(false);
        setOptionsOpen(false);
      } else if (isSplitOpen) {
        setSplitForId(null);
      } else if (search) {
        setSearch('');
        searchRef.current = '';
        void loadData('', scopeRef.current);
      } else {
        closeOrHide();
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const idx = PRIMARY_TABS.indexOf(scope);
      const safeIdx = idx === -1 ? 0 : idx;
      const next =
        PRIMARY_TABS[
          (safeIdx + (e.shiftKey ? -1 : 1) + PRIMARY_TABS.length) % PRIMARY_TABS.length
        ] ?? 'all';
      switchScope(next);
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'd' && activeItem && scope !== 'snippets') {
      if (previewText && !previewMasked) {
        e.preventDefault();
        setSplitForId((prev) => (prev === activeItem.id ? null : activeItem.id));
      }
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'p' && activeItem && scope !== 'snippets') {
      e.preventDefault();
      void handleTogglePin(activeItem);
      return;
    }

    if (activeCount === 0) {
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(activeCount - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(activeCount - 1, prev + 8));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(0, prev - 8));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSelectedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setSelectedIndex(activeCount - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const mode: PasteActionMode = e.ctrlKey
        ? 'copyOnly'
        : e.shiftKey
          ? 'pastePlainText'
          : 'pasteToTarget';
      if (scope === 'snippets') {
        void triggerSnippetPaste(filteredSnippets[clampedIndex], mode);
      } else {
        void triggerItemPaste(items[clampedIndex], mode);
      }
    } else if (e.key === 'Delete' && scope !== 'snippets' && !search) {
      const cur = items[clampedIndex];
      if (cur) {
        e.preventDefault();
        void handleDelete(cur);
      }
    } else if (e.ctrlKey && e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      if (scope === 'snippets' && filteredSnippets[idx]) {
        e.preventDefault();
        void triggerSnippetPaste(filteredSnippets[idx], 'pasteToTarget');
      } else if (items[idx]) {
        e.preventDefault();
        void triggerItemPaste(items[idx], 'pasteToTarget');
      }
    }
  };

  return (
    <TooltipProvider delay={300} closeDelay={0}>
      <div
        className="dt-obsidian-quick relative flex h-screen w-screen flex-col overflow-hidden rounded-[14px] select-none"
        onKeyDown={handleKeyDown}
        onClick={() => {
          if (filterOpen) {
            setFilterOpen(false);
          }
          if (optionsOpen) {
            setOptionsOpen(false);
          }
        }}
        data-testid="quick-paste-window"
      >
        {/* 52px Unified Header (6-dot drag grip + capsule search + open drag gap + tabs) */}
        <header
          className="relative flex h-[52px] shrink-0 items-center gap-2 border-b border-[var(--qp-border)] px-3"
          data-tauri-drag-region
        >
          <div
            role="presentation"
            title={t('quickPaste.dragHandle')}
            aria-label={t('quickPaste.dragHandle')}
            data-tauri-drag-region
            onMouseDown={handleDragStart}
            className="flex h-8 w-6 shrink-0 cursor-grab items-center justify-center rounded-lg text-[var(--qp-text-muted)] transition-colors hover:bg-[var(--qp-btn-hover)] hover:text-[var(--qp-text)] active:cursor-grabbing"
          >
            <GripVertical className="pointer-events-none h-4 w-4" aria-hidden="true" />
          </div>

          <div className="relative flex h-8 w-[240px] min-w-[170px] max-w-[264px] shrink items-center rounded-full bg-[var(--qp-surface-pill)] px-3 shadow-[inset_0_0_0_1px_var(--qp-border)] transition-colors focus-within:bg-[var(--qp-tab-active)] focus-within:shadow-[inset_0_0_0_1px_var(--qp-border-strong)]">
            <Search
              className="pointer-events-none mr-2 h-3.5 w-3.5 shrink-0 text-[var(--qp-text-muted)]"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              value={search}
              placeholder={t('quickPaste.searchPlaceholderShort')}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={(e) => {
                composingRef.current = false;
                const next = (e.target as HTMLInputElement).value;
                setSearch(next);
                searchRef.current = next;
                void loadData(next, scopeRef.current);
              }}
              onChange={(e) => {
                const next = e.target.value;
                setSearch(next);
                if (!composingRef.current) {
                  scheduleLoad(next, scopeRef.current);
                }
              }}
              className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--qp-text)] placeholder:text-[var(--qp-text-muted)] focus:outline-none"
            />
            {search ? (
              <button
                type="button"
                aria-label={t('common:actions.clear')}
                onClick={() => {
                  setSearch('');
                  searchRef.current = '';
                  void loadData('', scopeRef.current);
                  inputRef.current?.focus();
                }}
                className="ml-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[var(--qp-text-muted)] hover:bg-[var(--qp-btn-hover)] hover:text-[var(--qp-text)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div
            role="presentation"
            title={t('quickPaste.dragHandle')}
            data-tauri-drag-region
            onMouseDown={handleDragStart}
            className="min-w-[20px] flex-1 cursor-grab self-stretch active:cursor-grabbing"
          />

          {/* Single Capsule Tab Track */}
          <div className="flex shrink-0 items-center rounded-full bg-[var(--qp-surface-pill)] p-[3px] shadow-[inset_0_0_0_1px_var(--qp-border)]">
            {PRIMARY_TABS.map((tab) => {
              const active = scope === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => switchScope(tab)}
                  className={cn(
                    'inline-flex h-[24px] items-center rounded-full px-2.5 text-[11.5px] font-medium transition-colors',
                    active
                      ? 'bg-[var(--qp-tab-active)] text-[var(--qp-text)] shadow-[var(--qp-rim),0_1px_2px_rgba(0,0,0,0.12)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]',
                  )}
                >
                  {t(`quickPaste.tabs.${tab}`)}
                </button>
              );
            })}
          </div>

          {/* 2 Circular Icon Buttons + Close */}
          <div className="relative flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              title={t('filters.filterButton')}
              aria-label={t('filters.filterButton')}
              onClick={(e) => {
                e.stopPropagation();
                setOptionsOpen(false);
                setFilterOpen((v) => !v);
              }}
              className={cn(
                'relative inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors',
                filterOpen || sourceAppFilter !== 'all' || EXTRA_SCOPES.includes(scope)
                  ? 'bg-[var(--qp-tab-active)] text-[var(--qp-text)] shadow-[inset_0_0_0_1px_var(--qp-border-strong)]'
                  : 'bg-[var(--qp-btn-bg)] text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border)] hover:bg-[var(--qp-btn-hover)] hover:text-[var(--qp-text)]',
              )}
            >
              <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
              {sourceAppFilter !== 'all' || EXTRA_SCOPES.includes(scope) ? (
                <span
                  className="absolute right-0 top-0 h-1.5 w-1.5 rounded-full bg-[#22c55e]"
                  aria-hidden="true"
                />
              ) : null}
            </button>

            <button
              type="button"
              title={t('quickPaste.optionsMenu')}
              aria-label={t('quickPaste.optionsMenu')}
              onClick={(e) => {
                e.stopPropagation();
                setFilterOpen(false);
                setOptionsOpen((v) => !v);
              }}
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors',
                optionsOpen
                  ? 'bg-[var(--qp-tab-active)] text-[var(--qp-text)] shadow-[inset_0_0_0_1px_var(--qp-border-strong)]'
                  : 'bg-[var(--qp-btn-bg)] text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border)] hover:bg-[var(--qp-btn-hover)] hover:text-[var(--qp-text)]',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <ActionTooltip label={t('quickPaste.hintsShort.close')} shortcut="Esc">
              <button
                type="button"
                aria-label={t('quickPaste.hintsShort.close')}
                onClick={closeOrHide}
                className="ml-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--qp-text-muted)] transition-colors hover:bg-[var(--qp-btn-hover)] hover:text-[var(--qp-text)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </ActionTooltip>

            {filterOpen ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-9 z-40 w-56 rounded-xl bg-[var(--qp-popover-bg)] p-2.5 shadow-2xl ring-1 ring-[var(--qp-border-strong)]"
              >
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[11px] font-medium text-[var(--qp-text-muted)]">
                    {t('filters.filterButton')}
                  </span>
                  {sourceAppFilter !== 'all' || EXTRA_SCOPES.includes(scope) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceAppFilter('all');
                        if (EXTRA_SCOPES.includes(scope)) {
                          switchScope('all');
                        }
                      }}
                      className="text-[11px] text-[var(--qp-text-secondary)] hover:underline"
                    >
                      {t('filters.resetFilters')}
                    </button>
                  ) : null}
                </div>

                <div className="mb-2 flex gap-1">
                  {EXTRA_SCOPES.map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => switchScope(tab)}
                      className={cn(
                        'flex-1 rounded-lg py-1 text-[11.5px] font-medium transition-colors',
                        scope === tab
                          ? 'bg-[var(--qp-tab-active)] text-[var(--qp-text)] ring-1 ring-[var(--qp-border-strong)]'
                          : 'bg-[var(--qp-surface-pill)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]',
                      )}
                    >
                      {t(`quickPaste.tabs.${tab}`)}
                    </button>
                  ))}
                </div>

                {sourceApps.length > 0 ? (
                  <div className="max-h-40 space-y-0.5 overflow-y-auto border-t border-[var(--qp-border)] pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSourceAppFilter('all');
                        setFilterOpen(false);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-[11.5px]',
                        sourceAppFilter === 'all'
                          ? 'bg-[var(--qp-row-selected)] text-[var(--qp-text)]'
                          : 'text-[var(--qp-text-muted)] hover:bg-[var(--qp-row-hover)] hover:text-[var(--qp-text)]',
                      )}
                    >
                      <span>{t('filters.allApps')}</span>
                    </button>
                    {sourceApps.map((appName) => (
                      <button
                        key={appName}
                        type="button"
                        onClick={() => {
                          setSourceAppFilter(appName);
                          setFilterOpen(false);
                        }}
                        className={cn(
                          'flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-[11.5px]',
                          sourceAppFilter === appName
                            ? 'bg-[var(--qp-row-selected)] text-[var(--qp-text)]'
                            : 'text-[var(--qp-text-muted)] hover:bg-[var(--qp-row-hover)] hover:text-[var(--qp-text)]',
                        )}
                      >
                        <span className="truncate">{appName}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {optionsOpen ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-9 z-40 w-52 space-y-0.5 rounded-xl bg-[var(--qp-popover-bg)] p-1.5 shadow-2xl ring-1 ring-[var(--qp-border-strong)]"
              >
                {activeItem && previewText && !previewMasked ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSplitForId((prev) => (prev === activeItem.id ? null : activeItem.id));
                      setOptionsOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[var(--qp-text)] hover:bg-[var(--qp-row-selected)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Scissors className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                      <span>{isSplitOpen ? t('splitter.backToPreview') : t('splitter.title')}</span>
                    </span>
                    <span className="text-[10px] text-[var(--qp-text-muted)]">Ctrl+D</span>
                  </button>
                ) : null}
                {activeItem?.isSensitive ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRevealedForId((prev) => (prev === activeItem.id ? null : activeItem.id));
                      setOptionsOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[var(--qp-text)] hover:bg-[var(--qp-row-selected)]"
                  >
                    {revealSensitive ? (
                      <EyeOff className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                    )}
                    <span>
                      {revealSensitive ? t('actions.hideSensitive') : t('actions.revealSensitive')}
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setOptionsOpen(false);
                    switchScope('snippets');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[var(--qp-text)] hover:bg-[var(--qp-row-selected)]"
                >
                  <FileCode2 className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                  <span>{t('scopes.snippets')}</span>
                </button>
                <div className="my-1 border-t border-[var(--qp-border)]" />
                <button
                  type="button"
                  onClick={() => {
                    setOptionsOpen(false);
                    openMainClipboard();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[var(--qp-text)] hover:bg-[var(--qp-row-selected)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                    <span>{t('quickPaste.openMain')}</span>
                  </span>
                  <span className="text-[10px] text-[var(--qp-text-muted)]">Ctrl+O</span>
                </button>
              </div>
            ) : null}
          </div>
        </header>

        {/* Main 46 / 54 Split Workspace */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Clean List Feed */}
          <div
            ref={listRef}
            className="dt-scrollbar-none min-h-0 flex-1 overflow-y-auto px-2.5 py-2 min-[640px]:w-[356px] min-[640px]:flex-none min-[640px]:border-r min-[640px]:border-[var(--qp-border)]"
          >
            {activeCount === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs text-[var(--qp-text-muted)]">
                <FileText className="h-6 w-6 opacity-35" aria-hidden="true" />
                <span>{t('quickPaste.empty')}</span>
              </div>
            ) : (
              <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
                {virtualizer.getVirtualItems().map((vRow) => {
                  const idx = vRow.index;
                  const isSelected = idx === clampedIndex;

                  if (scope === 'snippets') {
                    const snip = filteredSnippets[idx];
                    if (!snip) {
                      return null;
                    }
                    return (
                      <div
                        key={snip.id}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '56px',
                          transform: `translateY(${vRow.start}px)`,
                        }}
                        className="py-[2px]"
                      >
                        <div
                          role="button"
                          tabIndex={-1}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => void triggerSnippetPaste(snip, 'pasteToTarget')}
                          className={cn(
                            'flex h-[52px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 transition-colors',
                            isSelected
                              ? 'bg-[var(--qp-row-selected)] shadow-[var(--qp-rim),inset_0_0_0_1px_var(--qp-border-strong)]'
                              : 'hover:bg-[var(--qp-row-hover)]',
                          )}
                        >
                          <span
                            className="h-[6px] w-[6px] shrink-0 rounded-full"
                            style={{ backgroundColor: isSelected ? '#22c55e' : '#a855f7' }}
                            aria-hidden="true"
                          />
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center text-[var(--qp-text-icon)]">
                            <FileCode2 className="h-[18px] w-[18px]" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-medium leading-tight text-[var(--qp-text)]">
                              {snip.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-[var(--qp-text-muted)]">
                              {snip.groupName} · {snip.useCount}×
                            </p>
                          </div>
                          {idx < 9 && !isSelected ? (
                            <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-[5px] bg-[var(--qp-badge-bg)] px-1 text-[10.5px] text-[var(--qp-text-muted)] shadow-[inset_0_0_0_1px_var(--qp-border)] tabular-nums">
                              {idx + 1}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  }

                  const item = items[idx];
                  if (!item) {
                    return null;
                  }
                  const dotColor = getSemanticDotColor(item, isSelected);
                  const safeColor =
                    item.contentKind === 'color' ? extractSafeColorValue(item.previewText) : null;

                  return (
                    <div
                      key={item.id}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: '56px',
                        transform: `translateY(${vRow.start}px)`,
                      }}
                      className="py-[2px]"
                    >
                      <div
                        role="button"
                        tabIndex={-1}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => void triggerItemPaste(item, 'pasteToTarget')}
                        className={cn(
                          'group flex h-[52px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 transition-colors',
                          isSelected
                            ? 'bg-[var(--qp-row-selected)] shadow-[var(--qp-rim),inset_0_0_0_1px_var(--qp-border-strong)]'
                            : 'hover:bg-[var(--qp-row-hover)]',
                        )}
                      >
                        <span
                          className="h-[6px] w-[6px] shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                          aria-hidden="true"
                        />

                        {item.thumbnailDataUrl ? (
                          <img
                            src={item.thumbnailDataUrl}
                            alt=""
                            loading="lazy"
                            className="h-7 w-9 shrink-0 rounded-[5px] object-cover shadow-[inset_0_0_0_1px_var(--qp-border-strong)]"
                          />
                        ) : safeColor ? (
                          <span
                            className="h-6 w-6 shrink-0 rounded-[5px] shadow-[inset_0_0_0_1px_var(--qp-border-strong)]"
                            style={{ backgroundColor: safeColor }}
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center text-[var(--qp-text-icon)]">
                            {renderMonochromeIcon(item)}
                          </span>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium leading-tight text-[var(--qp-text)]">
                            {formatPrimaryTitle(item)}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-[var(--qp-text-muted)]">
                            {[
                              item.sourceAppName,
                              t(`kinds.${item.contentKind}`),
                              formatRelativeTime(item.updatedAtMs, i18n.language),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>

                        {isSelected ? (
                          <div
                            className="flex shrink-0 items-center gap-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ActionTooltip label={t('actions.copyToClipboard')} shortcut="Ctrl+↵">
                              <button
                                type="button"
                                aria-label={t('actions.copyToClipboard')}
                                onClick={() => void triggerItemPaste(item, 'copyOnly')}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--qp-text-icon)] transition-colors hover:bg-[var(--qp-btn-hover)] hover:text-[var(--qp-text)]"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </ActionTooltip>
                            <ActionTooltip label={t('actions.moveToTrash')} shortcut="Del">
                              <button
                                type="button"
                                aria-label={t('actions.moveToTrash')}
                                onClick={() => void handleDelete(item)}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--qp-text-icon)] transition-colors hover:bg-rose-500/15 hover:text-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </ActionTooltip>
                          </div>
                        ) : idx < 9 ? (
                          <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-[5px] bg-[var(--qp-badge-bg)] px-1 text-[10.5px] text-[var(--qp-text-muted)] shadow-[inset_0_0_0_1px_var(--qp-border)] tabular-nums">
                            {idx + 1}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Preview Panel + Metadata Table */}
          <aside className="hidden min-w-0 flex-1 flex-col bg-[var(--qp-preview-bg)] min-[640px]:flex">
            {scope === 'snippets' ? (
              activeSnippet ? (
                <>
                  <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
                    <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-[var(--qp-text-body)]">
                      {activeSnippet.content}
                    </pre>
                  </div>
                  <div className="flex h-[34px] shrink-0 items-center justify-between gap-2 border-t border-[var(--qp-border)] px-4 text-[11px] text-[var(--qp-text-muted)]">
                    <span className="truncate">{activeSnippet.groupName}</span>
                    <span className="shrink-0 tabular-nums">{activeSnippet.useCount}×</span>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center p-6 text-xs text-[var(--qp-text-muted)]">
                  {t('quickPaste.previewEmpty')}
                </div>
              )
            ) : activeItem ? (
              isSplitOpen && !previewMasked && previewText ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--qp-border)] px-4 text-[11px] text-[var(--qp-text-muted)]">
                    <button
                      type="button"
                      onClick={() => setSplitForId(null)}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-[var(--qp-text)] hover:bg-[var(--qp-btn-hover)]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('splitter.title')}</span>
                    </button>
                    <span className="tabular-nums">
                      {formatFileSize(activeItem.byteLen, i18n.language)}
                    </span>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden">
                    <TextSplitterPanel
                      text={previewText}
                      compact
                      onCopyText={async (txt) => {
                        await clipboardService.pasteRawText(txt, 'copyOnly');
                        toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
                      }}
                      onPasteText={async (txt) => {
                        const out = await clipboardService.pasteRawText(txt, 'pasteToTarget');
                        notifyOutcome(out.outcome, 'pasteToTarget');
                      }}
                      onQueueTexts={async (texts) => {
                        await clipboardService.setPasteQueueTexts(texts);
                        toastManager.add({
                          type: 'success',
                          title: t('splitter.queuedToast', { count: texts.length }),
                        });
                      }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  {/* Top-Right Square Action Buttons (Pin / Star / Delete) */}
                  <div className="flex shrink-0 items-center justify-end gap-1.5 px-4 pb-1 pt-2.5">
                    <ActionTooltip
                      label={activeItem.isPinned ? t('actions.unpin') : t('actions.pin')}
                      shortcut="Ctrl+P"
                    >
                      <button
                        type="button"
                        aria-label={activeItem.isPinned ? t('actions.unpin') : t('actions.pin')}
                        onClick={() => void handleTogglePin(activeItem)}
                        className={cn(
                          'flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors',
                          activeItem.isPinned
                            ? 'bg-[var(--qp-tab-active)] text-[var(--qp-text)] shadow-[inset_0_0_0_1px_var(--qp-border-strong)]'
                            : 'bg-[var(--qp-btn-bg)] text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border)] hover:bg-[var(--qp-btn-hover)] hover:text-[var(--qp-text)]',
                        )}
                      >
                        <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </ActionTooltip>
                    <ActionTooltip
                      label={
                        activeItem.isFavorite ? t('actions.unfavorite') : t('actions.favorite')
                      }
                    >
                      <button
                        type="button"
                        aria-label={
                          activeItem.isFavorite ? t('actions.unfavorite') : t('actions.favorite')
                        }
                        onClick={() => void handleToggleFavorite(activeItem)}
                        className={cn(
                          'flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors',
                          activeItem.isFavorite
                            ? 'bg-[var(--qp-tab-active)] text-amber-400 shadow-[inset_0_0_0_1px_var(--qp-border-strong)]'
                            : 'bg-[var(--qp-btn-bg)] text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border)] hover:bg-[var(--qp-btn-hover)] hover:text-[var(--qp-text)]',
                        )}
                      >
                        <Star
                          className={cn(
                            'h-3.5 w-3.5',
                            activeItem.isFavorite && 'fill-amber-400 text-amber-400',
                          )}
                          aria-hidden="true"
                        />
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label={t('actions.moveToTrash')} shortcut="Del">
                      <button
                        type="button"
                        aria-label={t('actions.moveToTrash')}
                        onClick={() => void handleDelete(activeItem)}
                        className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-[var(--qp-btn-bg)] text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border)] transition-colors hover:bg-rose-500/15 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </ActionTooltip>
                  </div>

                  {/* Preview Canvas */}
                  <div className="min-h-0 flex-1 overflow-auto px-4 pb-3 pt-1">
                    {detailLoading && !effectiveDetail ? (
                      <p className="text-xs text-[var(--qp-text-muted)]">{t('states.reading')}</p>
                    ) : previewMasked ? (
                      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                        <Lock className="h-6 w-6 text-rose-400" aria-hidden="true" />
                        <p className="font-mono text-xs text-[var(--qp-text)]">
                          {activeItem.previewText}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedForId((prev) =>
                              prev === activeItem.id ? null : activeItem.id,
                            )
                          }
                          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[var(--qp-btn-bg)] px-3 text-xs font-medium text-[var(--qp-text)] shadow-[inset_0_0_0_1px_var(--qp-border-strong)] hover:bg-[var(--qp-btn-hover)]"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('actions.revealSensitive')}</span>
                        </button>
                      </div>
                    ) : effectiveDetail?.imageDataUrl ? (
                      <div className="flex h-full w-full items-center justify-center">
                        <img
                          src={effectiveDetail.imageDataUrl}
                          alt={activeItem.previewText}
                          className="max-h-full max-w-full rounded-lg object-contain shadow-[0_0_0_1px_var(--qp-border)]"
                        />
                      </div>
                    ) : previewColor ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2.5">
                        <div
                          className="h-20 w-20 rounded-xl shadow-[inset_0_0_0_1px_var(--qp-border-strong)]"
                          style={{ backgroundColor: previewColor }}
                        />
                        <span className="font-mono text-xs font-medium text-[var(--qp-text)]">
                          {previewColor}
                        </span>
                      </div>
                    ) : effectiveDetail && effectiveDetail.files.length > 0 ? (
                      <div className="space-y-1.5">
                        {effectiveDetail.files.map((f) => (
                          <div
                            key={f.path}
                            className="flex items-center justify-between gap-3 py-1 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium text-[var(--qp-text)]">{f.name}</p>
                              <p className="truncate font-mono text-[11px] text-[var(--qp-text-muted)]">
                                {f.path}
                              </p>
                            </div>
                            <span className="shrink-0 text-[11px] text-[var(--qp-text-muted)] tabular-nums">
                              {f.exists
                                ? f.sizeBytes != null
                                  ? formatFileSize(f.sizeBytes, i18n.language)
                                  : t('inspector.fileStatusAvailable')
                                : t('inspector.fileStatusMissing')}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : previewText ? (
                      <pre
                        className={cn(
                          'whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[var(--qp-text-body)]',
                          isMonoPreview ? 'font-mono text-[12.5px]' : 'font-sans',
                        )}
                      >
                        {previewText}
                      </pre>
                    ) : (
                      <p className="text-[13px] text-[var(--qp-text-muted)]">
                        {activeItem.previewText}
                      </p>
                    )}
                  </div>

                  {/* Compact 34px Single-Line Metadata Strip */}
                  <div className="flex h-[34px] shrink-0 items-center justify-between gap-3 border-t border-[var(--qp-border)] px-4 text-[11px] text-[var(--qp-text-muted)]">
                    <span className="min-w-0 truncate">
                      {[activeItem.sourceAppName, t(`kinds.${activeItem.contentKind}`)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {[
                        activeItem.hasImage && activeItem.imageWidth && activeItem.imageHeight
                          ? `${activeItem.imageWidth} × ${activeItem.imageHeight}`
                          : formatFileSize(activeItem.byteLen, i18n.language),
                        formatRelativeTime(activeItem.updatedAtMs, i18n.language),
                      ].join(' · ')}
                    </span>
                  </div>
                </>
              )
            ) : (
              <div className="flex flex-1 items-center justify-center p-6 text-xs text-[var(--qp-text-muted)]">
                {t('quickPaste.previewEmpty')}
              </div>
            )}
          </aside>
        </div>

        {/* 44px Keycap Footer Bar */}
        <footer className="flex h-[44px] shrink-0 items-center justify-between gap-3 border-t border-[var(--qp-border)] bg-[var(--qp-footer-bg)] px-4 text-[11.5px]">
          <div className="flex items-center gap-4 text-[var(--qp-text-muted)]">
            <button
              type="button"
              onClick={() => {
                if (scope === 'snippets') {
                  void triggerSnippetPaste(activeSnippet ?? undefined, 'pasteToTarget');
                } else {
                  void triggerItemPaste(activeItem ?? undefined, 'pasteToTarget');
                }
              }}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--qp-text)]"
            >
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-[5px] bg-[var(--qp-btn-bg)] px-1 text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border-strong)]">
                <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
              </span>
              <span>
                {targetProcessName
                  ? `${t('quickPaste.pasteShort')} · ${targetProcessName}`
                  : t('quickPaste.pasteShort')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (scope === 'snippets') {
                  void triggerSnippetPaste(activeSnippet ?? undefined, 'pastePlainText');
                } else {
                  void triggerItemPaste(activeItem ?? undefined, 'pastePlainText');
                }
              }}
              className="hidden items-center gap-1.5 transition-colors hover:text-[var(--qp-text)] sm:inline-flex"
            >
              <span className="inline-flex h-5 items-center justify-center gap-0.5 rounded-[5px] bg-[var(--qp-btn-bg)] px-1.5 text-[10.5px] text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border-strong)]">
                ⇧
                <CornerUpLeft className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
              <span>{t('quickPaste.plainTextShort')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (scope === 'snippets') {
                  void triggerSnippetPaste(activeSnippet ?? undefined, 'copyOnly');
                } else {
                  void triggerItemPaste(activeItem ?? undefined, 'copyOnly');
                }
              }}
              className="hidden items-center gap-1.5 transition-colors hover:text-[var(--qp-text)] sm:inline-flex"
            >
              <span className="inline-flex h-5 items-center justify-center rounded-[5px] bg-[var(--qp-btn-bg)] px-1.5 font-mono text-[10px] text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border-strong)]">
                Ctrl+↵
              </span>
              <span>{t('actions.copyToClipboard')}</span>
            </button>
          </div>

          <div
            role="presentation"
            title={t('quickPaste.dragHandle')}
            data-tauri-drag-region
            onMouseDown={handleDragStart}
            className="min-w-[16px] flex-1 cursor-grab self-stretch active:cursor-grabbing"
          />

          <button
            type="button"
            onClick={openMainClipboard}
            className="inline-flex items-center gap-1.5 text-[var(--qp-text-muted)] transition-colors hover:text-[var(--qp-text)]"
          >
            <span className="inline-flex h-5 items-center justify-center rounded-[5px] bg-[var(--qp-btn-bg)] px-1.5 font-mono text-[10px] text-[var(--qp-text-icon)] shadow-[inset_0_0_0_1px_var(--qp-border-strong)]">
              Ctrl+O
            </span>
            <span>{t('quickPaste.openMain')}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </footer>
      </div>
    </TooltipProvider>
  );
}

export default QuickPasteWindowPage;
