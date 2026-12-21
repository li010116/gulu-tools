import {
  CheckSquare,
  ChevronDown,
  Download,
  FolderOpen,
  LayoutGrid,
  List,
  ListFilter,
  Merge,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Kbd } from '@/components/ui/kbd';
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';
import {
  isTauriRuntime,
  type ClipboardStatusDto,
  type ContentKind,
  type TagDto,
} from '@/shared/ipc';
import { cn } from '@/shared/utils';
import { CONTENT_KIND_LIST, type ClipboardViewMode } from '../types/clipboardTypes';
import { ActionTooltip } from './ActionTooltip';

interface ClipboardToolbarProps {
  readonly searchQuery: string;
  readonly contentKindFilter: ContentKind | 'all';
  readonly sourceAppFilter: string | 'all';
  readonly tagFilter: string | 'all';
  readonly sourceApps: readonly string[];
  readonly tags: readonly TagDto[];
  readonly dateRangeFilter: 'today' | 'week' | 'month' | 'all';
  readonly viewMode: ClipboardViewMode;
  readonly status: ClipboardStatusDto;
  readonly busy: boolean;
  readonly showFilterControls: boolean;
  readonly onSearchChange: (value: string) => void;
  readonly onKindChange: (kind: ContentKind | 'all') => void;
  readonly onSourceAppChange: (app: string | 'all') => void;
  readonly onTagChange: (tag: string | 'all') => void;
  readonly onDateRangeChange: (range: 'today' | 'week' | 'month' | 'all') => void;
  readonly onViewModeChange: (mode: ClipboardViewMode) => void;
  readonly onEnableHistory: () => void;
  readonly onTogglePause: () => void;
  readonly onPrivacyPause15: () => void;
  readonly onOpenQuickPaste: () => void;
  readonly onOpenNewManual: () => void;
  readonly onOpenExport: () => void;
  readonly onOpenImport: () => void;
  readonly onOpenDataDir: () => void;
  readonly onOpenClearHistory: () => void;
}

export function ClipboardToolbar({
  searchQuery,
  contentKindFilter,
  sourceAppFilter,
  tagFilter,
  sourceApps,
  tags,
  dateRangeFilter,
  viewMode,
  status,
  busy,
  showFilterControls,
  onSearchChange,
  onKindChange,
  onSourceAppChange,
  onTagChange,
  onDateRangeChange,
  onViewModeChange,
  onEnableHistory,
  onTogglePause,
  onPrivacyPause15,
  onOpenQuickPaste,
  onOpenNewManual,
  onOpenExport,
  onOpenImport,
  onOpenDataDir,
  onOpenClearHistory,
}: ClipboardToolbarProps): ReactElement {
  const { t } = useTranslation('clipboard');
  const [searchDraft, setSearchDraft] = useState(searchQuery);
  const [prevSearchQuery, setPrevSearchQuery] = useState(searchQuery);
  const [filterOpen, setFilterOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const isComposingRef = useRef(false);
  const debounceTimerRef = useRef<number | undefined>(undefined);

  if (prevSearchQuery !== searchQuery) {
    setPrevSearchQuery(searchQuery);
    setSearchDraft(searchQuery);
  }

  useEffect(() => () => window.clearTimeout(debounceTimerRef.current), []);

  useEffect(() => {
    if (!showFilterControls) {
      return;
    }
    const handleGlobalKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        const target = e.target as HTMLElement | null;
        if (target?.closest('.monaco-editor') || document.querySelector('[role="dialog"]')) {
          return;
        }
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [showFilterControls]);

  const scheduleSearch = (nextVal: string): void => {
    window.clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = window.setTimeout(() => {
      onSearchChange(nextVal);
    }, 180);
  };

  const handleClearSearch = (): void => {
    window.clearTimeout(debounceTimerRef.current);
    setSearchDraft('');
    onSearchChange('');
    searchInputRef.current?.focus();
  };

  const isPaused = status.monitorState === 'paused' || Boolean(status.privacyModeUntilMs);
  const canToggleMonitor = status.consentAccepted && status.historyEnabled;

  const activeFilterCount =
    (sourceAppFilter !== 'all' ? 1 : 0) +
    (dateRangeFilter !== 'all' ? 1 : 0) +
    (tagFilter !== 'all' ? 1 : 0) +
    (contentKindFilter !== 'all' ? 1 : 0);

  const statusDotClass =
    status.monitorState === 'monitoring' && !status.privacyModeUntilMs
      ? 'bg-emerald-500'
      : status.monitorState === 'paused' || status.privacyModeUntilMs
        ? 'bg-amber-400'
        : status.monitorState === 'error'
          ? 'bg-rose-500'
          : 'bg-zinc-400 dark:bg-zinc-500';

  const statusLabel = status.privacyModeUntilMs
    ? t('states.privacyActive')
    : t(`states.${status.monitorState}`);

  const handleResetFilters = (): void => {
    onKindChange('all');
    onSourceAppChange('all');
    onTagChange('all');
    onDateRangeChange('all');
  };

  return (
    <header
      className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[var(--cb-hairline)] bg-[var(--cb-s0)] px-3.5"
      data-testid="clipboard-toolbar"
    >
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <span
          className={cn('h-1.5 w-1.5 shrink-0 rounded-full', statusDotClass)}
          aria-hidden="true"
        />
        <h1 className="truncate text-[13px] font-semibold tracking-tight text-foreground">
          {t('moduleTitle')}
        </h1>
        <span className="hidden text-[11px] text-muted-foreground sm:inline">{statusLabel}</span>
      </div>

      {showFilterControls ? (
        <div className="relative flex min-w-0 max-w-md flex-1 items-center">
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="text"
            value={searchDraft}
            placeholder={t('quickPaste.searchPlaceholderShort')}
            aria-label={t('filters.searchPlaceholder')}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              const val = e.currentTarget.value;
              setSearchDraft(val);
              scheduleSearch(val);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setSearchDraft(val);
              if (!isComposingRef.current) {
                scheduleSearch(val);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchDraft) {
                e.stopPropagation();
                handleClearSearch();
              } else if (e.key === 'Enter' && !isComposingRef.current) {
                window.clearTimeout(debounceTimerRef.current);
                onSearchChange(searchDraft);
              }
            }}
            className="h-7 w-full rounded-full bg-[var(--cb-s2)] pl-8 pr-12 text-xs text-foreground shadow-[inset_0_0_0_1px_var(--cb-hairline)] outline-none transition-shadow placeholder:text-muted-foreground/80 focus:shadow-[inset_0_0_0_1px_var(--cb-pill-ring)]"
          />
          {searchDraft ? (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label={t('actions.clearSelection')}
              className="absolute right-2 flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--cb-s3)] hover:text-foreground"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : (
            <Kbd className="pointer-events-none absolute right-2 hidden h-4 px-1 text-[10px] opacity-60 sm:inline-flex">
              Ctrl+F
            </Kbd>
          )}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      <div className="flex shrink-0 items-center gap-1.5">
        {!canToggleMonitor ? (
          <button
            type="button"
            disabled={busy}
            onClick={onEnableHistory}
            className="dt-linear-inv-btn mr-1 inline-flex h-7 items-center rounded-full px-3 text-[11px] font-medium transition-opacity disabled:opacity-50"
          >
            {t('actions.enableHistory')}
          </button>
        ) : null}

        {showFilterControls ? (
          <>
            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger
                title={t('filters.filterButton')}
                aria-label={t('filters.filterButton')}
                className={cn(
                  'relative inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  filterOpen || activeFilterCount > 0 ? 'dt-linear-inv-btn' : 'dt-linear-pill-idle',
                )}
              >
                <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
                {activeFilterCount > 0 ? (
                  <span
                    className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[var(--cb-s0)]"
                    aria-hidden="true"
                  />
                ) : null}
              </PopoverTrigger>
              <PopoverPopup align="end" sideOffset={6} className="w-72 p-3">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">
                      {t('filters.filterButton')}
                    </span>
                    {activeFilterCount > 0 ? (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                      >
                        {t('filters.resetFilters')}
                      </button>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="cb-filter-kind" className="text-[11px] text-muted-foreground">
                      {t('filters.allKinds')}
                    </label>
                    <div className="relative">
                      <select
                        id="cb-filter-kind"
                        value={contentKindFilter}
                        onChange={(e) => onKindChange(e.target.value as ContentKind | 'all')}
                        className="h-7 w-full appearance-none rounded-lg bg-[var(--cb-s2)] pl-2.5 pr-7 text-xs text-foreground shadow-[inset_0_0_0_1px_var(--cb-hairline)] outline-none focus:shadow-[inset_0_0_0_1px_var(--cb-pill-ring)]"
                      >
                        <option value="all">{t('filters.allKinds')}</option>
                        {CONTENT_KIND_LIST.map((kind) => (
                          <option key={kind} value={kind}>
                            {t(`kinds.${kind}`)}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {sourceApps.length > 0 ? (
                    <div className="space-y-1">
                      <label htmlFor="cb-filter-app" className="text-[11px] text-muted-foreground">
                        {t('filters.allApps')}
                      </label>
                      <div className="relative">
                        <select
                          id="cb-filter-app"
                          value={sourceAppFilter}
                          onChange={(e) => onSourceAppChange(e.target.value)}
                          className="h-7 w-full appearance-none rounded-lg bg-[var(--cb-s2)] pl-2.5 pr-7 text-xs text-foreground shadow-[inset_0_0_0_1px_var(--cb-hairline)] outline-none focus:shadow-[inset_0_0_0_1px_var(--cb-pill-ring)]"
                        >
                          <option value="all">{t('filters.allApps')}</option>
                          {sourceApps.map((appName) => (
                            <option key={appName} value={appName}>
                              {appName}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <label htmlFor="cb-filter-date" className="text-[11px] text-muted-foreground">
                      {t('filters.dateAll')}
                    </label>
                    <div className="relative">
                      <select
                        id="cb-filter-date"
                        value={dateRangeFilter}
                        onChange={(e) =>
                          onDateRangeChange(e.target.value as 'today' | 'week' | 'month' | 'all')
                        }
                        className="h-7 w-full appearance-none rounded-lg bg-[var(--cb-s2)] pl-2.5 pr-7 text-xs text-foreground shadow-[inset_0_0_0_1px_var(--cb-hairline)] outline-none focus:shadow-[inset_0_0_0_1px_var(--cb-pill-ring)]"
                      >
                        <option value="all">{t('filters.dateAll')}</option>
                        <option value="today">{t('filters.dateToday')}</option>
                        <option value="week">{t('filters.dateWeek')}</option>
                        <option value="month">{t('filters.dateMonth')}</option>
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {tags.length > 0 ? (
                    <div className="space-y-1">
                      <label htmlFor="cb-filter-tag" className="text-[11px] text-muted-foreground">
                        {t('inspector.tagsLabel')}
                      </label>
                      <div className="relative">
                        <select
                          id="cb-filter-tag"
                          value={tagFilter}
                          onChange={(e) => onTagChange(e.target.value)}
                          className="h-7 w-full appearance-none rounded-lg bg-[var(--cb-s2)] pl-2.5 pr-7 text-xs text-foreground shadow-[inset_0_0_0_1px_var(--cb-hairline)] outline-none focus:shadow-[inset_0_0_0_1px_var(--cb-pill-ring)]"
                        >
                          <option value="all">{t('filters.allTags')}</option>
                          {tags.map((tg) => (
                            <option key={tg.name} value={tg.name}>
                              #{tg.name} ({tg.itemCount})
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              </PopoverPopup>
            </Popover>

            <ActionTooltip
              label={viewMode === 'list' ? t('filters.viewGrid') : t('filters.viewList')}
            >
              <button
                type="button"
                aria-label={viewMode === 'list' ? t('filters.viewGrid') : t('filters.viewList')}
                onClick={() => onViewModeChange(viewMode === 'list' ? 'grid' : 'list')}
                className={cn(
                  'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  viewMode === 'grid' ? 'dt-linear-inv-btn' : 'dt-linear-pill-idle',
                )}
              >
                {viewMode === 'list' ? (
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </ActionTooltip>
          </>
        ) : null}

        <ActionTooltip label={t('actions.quickPaste')}>
          <button
            type="button"
            aria-label={t('actions.quickPaste')}
            onClick={onOpenQuickPaste}
            className="dt-linear-pill-idle inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </ActionTooltip>

        <ActionTooltip label={t('actions.newManualItem')}>
          <button
            type="button"
            aria-label={t('actions.newManualItem')}
            onClick={onOpenNewManual}
            className="dt-linear-pill-idle inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </ActionTooltip>

        <Menu>
          <MenuTrigger
            title={t('filters.moreActions')}
            aria-label={t('filters.moreActions')}
            className="dt-linear-pill-idle inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring"
          >
            <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          </MenuTrigger>
          <MenuPopup align="end" sideOffset={6} className="w-52">
            {canToggleMonitor ? (
              <>
                <MenuItem onClick={onTogglePause}>
                  {isPaused ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isPaused ? t('actions.resumeMonitoring') : t('actions.pauseMonitoring')}
                  </span>
                </MenuItem>
                {!isPaused ? (
                  <MenuItem onClick={onPrivacyPause15}>
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('actions.privacyPause15')}</span>
                  </MenuItem>
                ) : null}
                <MenuSeparator />
              </>
            ) : null}
            <MenuItem onClick={onOpenExport}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('actions.exportBackup')}</span>
            </MenuItem>
            <MenuItem onClick={onOpenImport}>
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('actions.importBackup')}</span>
            </MenuItem>
            {isTauriRuntime() ? (
              <MenuItem onClick={onOpenDataDir}>
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('actions.openDataDir')}</span>
              </MenuItem>
            ) : null}
            <MenuSeparator />
            <MenuItem variant="destructive" onClick={onOpenClearHistory}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('actions.clearHistory')}</span>
            </MenuItem>
          </MenuPopup>
        </Menu>
      </div>
    </header>
  );
}

interface ClipboardFloatingBatchBarProps {
  readonly selectedCount: number;
  readonly isTrashScope: boolean;
  readonly queueCount: number;
  readonly onSelectAll: () => void;
  readonly onClearSelection: () => void;
  readonly onBatchMergePaste: () => void;
  readonly onBatchQueuePaste: () => void;
  readonly onBatchDelete: () => void;
  readonly onBatchRestore: () => void;
  readonly onEmptyTrash: () => void;
  readonly onAdvanceQueue: () => void;
  readonly onClearQueue: () => void;
}

export function ClipboardFloatingBatchBar({
  selectedCount,
  isTrashScope,
  queueCount,
  onSelectAll,
  onClearSelection,
  onBatchMergePaste,
  onBatchQueuePaste,
  onBatchDelete,
  onBatchRestore,
  onEmptyTrash,
  onAdvanceQueue,
  onClearQueue,
}: ClipboardFloatingBatchBarProps): ReactElement | null {
  const { t } = useTranslation('clipboard');
  if (selectedCount === 0 && !isTrashScope && queueCount === 0) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center">
      <div className="dt-material-acrylic pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs shadow-lg">
        {selectedCount > 0 ? (
          <>
            <span className="px-1.5 font-medium text-foreground tabular-nums">{selectedCount}</span>
            <button
              type="button"
              onClick={onSelectAll}
              className="inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] text-muted-foreground hover:bg-[var(--cb-s3)] hover:text-foreground"
            >
              <CheckSquare className="h-3 w-3" aria-hidden="true" />
              {t('actions.selectAll')}
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex h-6 items-center rounded-full px-2 text-[11px] text-muted-foreground hover:bg-[var(--cb-s3)] hover:text-foreground"
            >
              {t('actions.clearSelection')}
            </button>
            <span className="h-3.5 w-px bg-[var(--cb-hairline)]" aria-hidden="true" />
            {!isTrashScope ? (
              <>
                <button
                  type="button"
                  onClick={onBatchMergePaste}
                  className="inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] text-foreground hover:bg-[var(--cb-s3)]"
                >
                  <Merge className="h-3 w-3" aria-hidden="true" />
                  {t('actions.mergePaste')}
                </button>
                <button
                  type="button"
                  onClick={onBatchQueuePaste}
                  className="inline-flex h-6 items-center rounded-full px-2.5 text-[11px] text-foreground hover:bg-[var(--cb-s3)]"
                >
                  {t('actions.addToQueue')}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onBatchRestore}
                className="inline-flex h-6 items-center rounded-full px-2.5 text-[11px] text-foreground hover:bg-[var(--cb-s3)]"
              >
                {t('actions.restore')}
              </button>
            )}
            <button
              type="button"
              onClick={onBatchDelete}
              className="inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] text-rose-600 hover:bg-rose-500/12 dark:text-rose-400"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              {isTrashScope ? t('actions.deleteForever') : t('actions.moveToTrash')}
            </button>
          </>
        ) : null}

        {isTrashScope ? (
          <button
            type="button"
            onClick={onEmptyTrash}
            className="inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] text-rose-600 hover:bg-rose-500/12 dark:text-rose-400"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            {t('actions.emptyTrash')}
          </button>
        ) : null}

        {queueCount > 0 ? (
          <>
            {selectedCount > 0 || isTrashScope ? (
              <span className="h-3.5 w-px bg-[var(--cb-hairline)]" aria-hidden="true" />
            ) : null}
            <span className="px-1.5 text-[11px] text-muted-foreground tabular-nums">
              {queueCount}
            </span>
            <button
              type="button"
              onClick={onAdvanceQueue}
              className="dt-linear-inv-btn inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-medium"
            >
              {t('actions.advanceQueue')}
            </button>
            <button
              type="button"
              onClick={onClearQueue}
              className="inline-flex h-6 items-center rounded-full px-2 text-[11px] text-muted-foreground hover:bg-[var(--cb-s3)] hover:text-foreground"
            >
              {t('actions.clearQueue')}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
