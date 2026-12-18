import {
  CheckSquare,
  Download,
  LayoutGrid,
  List,
  Merge,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input-extras';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ClipboardStatusDto, ContentKind } from '@/shared/ipc';
import { CONTENT_KIND_LIST, type ClipboardViewMode } from '../types/clipboardTypes';

interface ClipboardToolbarProps {
  readonly searchQuery: string;
  readonly contentKindFilter: ContentKind | 'all';
  readonly dateRangeFilter: 'today' | 'week' | 'month' | 'all';
  readonly viewMode: ClipboardViewMode;
  readonly status: ClipboardStatusDto;
  readonly selectedCount: number;
  readonly isTrashScope: boolean;
  readonly queueCount: number;
  readonly onSearchChange: (value: string) => void;
  readonly onKindChange: (kind: ContentKind | 'all') => void;
  readonly onDateRangeChange: (range: 'today' | 'week' | 'month' | 'all') => void;
  readonly onViewModeChange: (mode: ClipboardViewMode) => void;
  readonly onTogglePause: () => void;
  readonly onPrivacyPause15: () => void;
  readonly onOpenQuickPaste: () => void;
  readonly onOpenNewManual: () => void;
  readonly onOpenExport: () => void;
  readonly onOpenImport: () => void;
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

export function ClipboardToolbar({
  searchQuery,
  contentKindFilter,
  dateRangeFilter,
  viewMode,
  status,
  selectedCount,
  isTrashScope,
  queueCount,
  onSearchChange,
  onKindChange,
  onDateRangeChange,
  onViewModeChange,
  onTogglePause,
  onPrivacyPause15,
  onOpenQuickPaste,
  onOpenNewManual,
  onOpenExport,
  onOpenImport,
  onSelectAll,
  onClearSelection,
  onBatchMergePaste,
  onBatchQueuePaste,
  onBatchDelete,
  onBatchRestore,
  onEmptyTrash,
  onAdvanceQueue,
  onClearQueue,
}: ClipboardToolbarProps): ReactElement {
  const { t } = useTranslation('clipboard');
  const isPaused = status.monitorState === 'paused' || Boolean(status.privacyModeUntilMs);
  const canToggleMonitor = status.consentAccepted && status.historyEnabled;

  return (
    <div className="space-y-2 border-b border-border bg-card/30 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          className="min-w-[220px] flex-1"
          placeholder={t('filters.searchPlaceholder')}
          value={searchQuery}
          onSearch={onSearchChange}
          onValueChange={onSearchChange}
        />

        <Select
          value={contentKindFilter}
          onValueChange={(val) => onKindChange((val ?? 'all') as ContentKind | 'all')}
        >
          <SelectTrigger className="w-36">
            <SelectValue>
              {contentKindFilter === 'all'
                ? t('filters.allKinds')
                : t(`kinds.${contentKindFilter}`)}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value="all">{t('filters.allKinds')}</SelectItem>
            {CONTENT_KIND_LIST.map((kind) => (
              <SelectItem key={kind} value={kind}>
                {t(`kinds.${kind}`)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>

        <Select
          value={dateRangeFilter}
          onValueChange={(val) =>
            onDateRangeChange((val ?? 'all') as 'today' | 'week' | 'month' | 'all')
          }
        >
          <SelectTrigger className="w-32">
            <SelectValue>
              {dateRangeFilter === 'all'
                ? t('filters.dateAll')
                : dateRangeFilter === 'today'
                  ? t('filters.dateToday')
                  : dateRangeFilter === 'week'
                    ? t('filters.dateWeek')
                    : t('filters.dateMonth')}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value="all">{t('filters.dateAll')}</SelectItem>
            <SelectItem value="today">{t('filters.dateToday')}</SelectItem>
            <SelectItem value="week">{t('filters.dateWeek')}</SelectItem>
            <SelectItem value="month">{t('filters.dateMonth')}</SelectItem>
          </SelectPopup>
        </Select>

        <div className="flex items-center rounded-md border border-border p-0.5">
          <Button
            size="icon-xs"
            variant={viewMode === 'list' ? 'secondary' : 'ghost'}
            aria-label={t('filters.viewList')}
            onClick={() => onViewModeChange('list')}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="icon-xs"
            variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
            aria-label={t('filters.viewGrid')}
            onClick={() => onViewModeChange('grid')}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>

        <Button size="sm" variant="outline" onClick={onOpenQuickPaste}>
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {t('actions.quickPaste')}
        </Button>

        <Button size="sm" variant="outline" onClick={onOpenNewManual}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('actions.newManualItem')}
        </Button>

        {canToggleMonitor ? (
          <>
            <Button size="sm" variant={isPaused ? 'default' : 'outline'} onClick={onTogglePause}>
              {isPaused ? (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.resumeMonitoring')}
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.pauseMonitoring')}
                </>
              )}
            </Button>
            {!isPaused ? (
              <Button size="sm" variant="ghost" onClick={onPrivacyPause15}>
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {t('actions.privacyPause15')}
              </Button>
            ) : null}
          </>
        ) : null}

        <Button size="sm" variant="ghost" onClick={onOpenExport}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t('actions.exportBackup')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onOpenImport}>
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          {t('actions.importBackup')}
        </Button>
      </div>

      {selectedCount > 0 || isTrashScope || queueCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {selectedCount > 0 ? (
              <>
                <span className="font-medium text-foreground tabular-nums">{selectedCount}</span>
                <Button size="xs" variant="ghost" onClick={onSelectAll}>
                  <CheckSquare className="h-3 w-3" aria-hidden="true" />
                  {t('actions.selectAll')}
                </Button>
                <Button size="xs" variant="ghost" onClick={onClearSelection}>
                  {t('actions.clearSelection')}
                </Button>
                {!isTrashScope ? (
                  <>
                    <Button size="xs" variant="secondary" onClick={onBatchMergePaste}>
                      <Merge className="h-3 w-3" aria-hidden="true" />
                      {t('actions.mergePaste')}
                    </Button>
                    <Button size="xs" variant="secondary" onClick={onBatchQueuePaste}>
                      {t('actions.addToQueue')}
                    </Button>
                  </>
                ) : (
                  <Button size="xs" variant="secondary" onClick={onBatchRestore}>
                    {t('actions.restore')}
                  </Button>
                )}
                <Button size="xs" variant="destructive" onClick={onBatchDelete}>
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  {isTrashScope ? t('actions.deleteForever') : t('actions.moveToTrash')}
                </Button>
              </>
            ) : null}
            {isTrashScope ? (
              <Button size="xs" variant="destructive" onClick={onEmptyTrash}>
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                {t('actions.emptyTrash')}
              </Button>
            ) : null}
          </div>

          {queueCount > 0 ? (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground tabular-nums">
                {t('actions.addToQueue')}: {queueCount}
              </span>
              <Button size="xs" variant="default" onClick={onAdvanceQueue}>
                {t('actions.advanceQueue')}
              </Button>
              <Button size="xs" variant="ghost" onClick={onClearQueue}>
                {t('actions.clearQueue')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
