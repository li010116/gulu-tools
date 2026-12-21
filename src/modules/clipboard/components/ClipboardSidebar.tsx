import {
  BarChart3,
  Clock,
  FileCode2,
  Hash,
  Image as ImageIcon,
  Layers,
  Pin,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { ClipboardStatusDto, CollectionDto, TagDto } from '@/shared/ipc';
import { cn } from '@/shared/utils';
import type { ClipboardWorkspaceSection } from '../types/clipboardTypes';
import { ActionTooltip } from './ActionTooltip';

interface ClipboardSidebarProps {
  readonly activeSection: ClipboardWorkspaceSection;
  readonly selectedCollectionId: string | null;
  readonly activeTag: string | 'all';
  readonly status: ClipboardStatusDto;
  readonly collections: readonly CollectionDto[];
  readonly tags: readonly TagDto[];
  readonly onSelectSection: (
    section: ClipboardWorkspaceSection,
    collectionId?: string | null,
  ) => void;
  readonly onSelectTag: (tag: string | 'all') => void;
  readonly onCreateCollection: (name: string, description: string, color: string) => Promise<void>;
  readonly onDeleteCollection: (id: string, deleteItems: boolean) => Promise<void>;
}

const COLLECTION_COLORS = ['#34D399', '#60A5FA', '#A78BFA', '#FBBF24', '#F87171', '#2DD4BF'];
const DEFAULT_VISIBLE_TAGS = 6;

export function ClipboardSidebar({
  activeSection,
  selectedCollectionId,
  activeTag,
  status,
  collections,
  tags,
  onSelectSection,
  onSelectTag,
  onCreateCollection,
  onDeleteCollection,
}: ClipboardSidebarProps): ReactElement {
  const { t } = useTranslation(['clipboard', 'common']);
  const [createOpen, setCreateOpen] = useState(false);
  const [colName, setColName] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [colColor, setColColor] = useState<string>(COLLECTION_COLORS[0] ?? '#34D399');
  const [deleteTarget, setDeleteTarget] = useState<CollectionDto | null>(null);
  const [tagsExpanded, setTagsExpanded] = useState(false);

  const primaryNav: Array<{
    id: ClipboardWorkspaceSection;
    label: string;
    icon: typeof Clock;
    count?: number;
  }> = [
    { id: 'all', label: t('scopes.all'), icon: Clock, count: status.activeItems },
    { id: 'favorites', label: t('scopes.favorites'), icon: Star, count: status.favoriteItems },
    { id: 'pinned', label: t('scopes.pinned'), icon: Pin, count: status.pinnedItems },
    { id: 'images', label: t('scopes.images'), icon: ImageIcon },
    { id: 'files', label: t('scopes.files'), icon: Layers },
  ];

  const secondaryNav: Array<{
    id: ClipboardWorkspaceSection;
    label: string;
    icon: typeof Clock;
    count?: number;
  }> = [
    { id: 'snippets', label: t('scopes.snippets'), icon: FileCode2, count: status.snippetCount },
    { id: 'stats', label: t('scopes.stats'), icon: BarChart3 },
    { id: 'trash', label: t('scopes.trash'), icon: Trash2, count: status.trashItems },
  ];

  const handleSaveCollection = async (): Promise<void> => {
    const trimmed = colName.trim();
    if (!trimmed) {
      return;
    }
    await onCreateCollection(trimmed, colDesc.trim(), colColor);
    setColName('');
    setColDesc('');
    setCreateOpen(false);
  };

  const renderNavRow = (item: {
    id: ClipboardWorkspaceSection;
    label: string;
    icon: typeof Clock;
    count?: number;
  }): ReactElement => {
    const IconComp = item.icon;
    const active = activeSection === item.id && selectedCollectionId === null;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectSection(item.id, null)}
        className={cn(
          'flex h-[30px] w-full items-center justify-between rounded-full px-2.5 text-left text-[12.5px] transition-colors focus-visible:outline-2 focus-visible:outline-ring',
          active
            ? 'dt-linear-pill-active font-medium'
            : 'text-foreground/75 hover:bg-[var(--cb-s3-hover)] hover:text-foreground',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <IconComp
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              active ? 'text-foreground' : 'text-muted-foreground',
            )}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
        </span>
        {typeof item.count === 'number' ? (
          <span className="ml-2 text-[11px] text-muted-foreground tabular-nums">{item.count}</span>
        ) : null}
      </button>
    );
  };

  const visibleTags = tagsExpanded ? tags : tags.slice(0, DEFAULT_VISIBLE_TAGS);
  const hiddenTagCount = Math.max(0, tags.length - DEFAULT_VISIBLE_TAGS);

  return (
    <aside className="relative flex w-[196px] shrink-0 flex-col border-r border-[var(--cb-hairline)] bg-[var(--cb-s0)]">
      <div className="min-h-0 flex-1 overflow-hidden">
        <ScrollArea className="h-full px-2 py-2.5">
          <nav className="space-y-0.5">{primaryNav.map(renderNavRow)}</nav>

          <nav className="mt-4 space-y-0.5">{secondaryNav.map(renderNavRow)}</nav>

          <div className="mt-5">
            <div className="mb-1 flex items-center justify-between px-2.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                {t('collections.title')}
              </span>
              <ActionTooltip label={t('actions.createCollection')}>
                <button
                  type="button"
                  aria-label={t('actions.createCollection')}
                  onClick={() => setCreateOpen(true)}
                  className="flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--cb-s3)] hover:text-foreground"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                </button>
              </ActionTooltip>
            </div>
            {collections.length === 0 ? (
              <p className="px-2.5 py-1 text-[11px] text-muted-foreground/70">
                {t('collections.empty')}
              </p>
            ) : (
              <div className="space-y-0.5">
                {collections.map((col) => {
                  const active = activeSection === 'collection' && selectedCollectionId === col.id;
                  return (
                    <div
                      key={col.id}
                      className={cn(
                        'group flex h-[30px] items-center justify-between rounded-full px-2.5 text-[12.5px] transition-colors',
                        active
                          ? 'dt-linear-pill-active font-medium'
                          : 'text-foreground/75 hover:bg-[var(--cb-s3-hover)] hover:text-foreground',
                      )}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() => onSelectSection('collection', col.id)}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: col.color ?? '#8e9299' }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{col.name}</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-muted-foreground tabular-nums group-hover:hidden">
                          {col.itemCount}
                        </span>
                        <ActionTooltip label={t('actions.deleteForever')}>
                          <button
                            type="button"
                            aria-label={t('actions.deleteForever')}
                            onClick={() => setDeleteTarget(col)}
                            className="hidden h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--cb-s3)] hover:text-rose-500 group-hover:inline-flex"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </ActionTooltip>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {tags.length > 0 ? (
            <div className="mt-5 pb-6">
              <div className="mb-1 flex items-center justify-between px-2.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  {t('inspector.tagsLabel')}
                </span>
                {activeTag !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => onSelectTag('all')}
                    className="text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                  >
                    {t('filters.allTags')}
                  </button>
                ) : null}
              </div>
              <div className="space-y-0.5">
                {visibleTags.map((tg) => {
                  const active = activeTag === tg.name;
                  return (
                    <button
                      key={tg.name}
                      type="button"
                      onClick={() => onSelectTag(active ? 'all' : tg.name)}
                      className={cn(
                        'flex h-7 w-full items-center justify-between rounded-full px-2.5 text-left text-[12px] transition-colors',
                        active
                          ? 'dt-linear-pill-active font-medium'
                          : 'text-foreground/75 hover:bg-[var(--cb-s3-hover)] hover:text-foreground',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Hash
                          className="h-3 w-3 shrink-0 text-muted-foreground/80"
                          aria-hidden="true"
                        />
                        <span className="truncate">{tg.name}</span>
                      </span>
                      <span className="ml-2 text-[11px] text-muted-foreground tabular-nums">
                        {tg.itemCount}
                      </span>
                    </button>
                  );
                })}
                {hiddenTagCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setTagsExpanded((v) => !v)}
                    className="flex h-7 w-full items-center rounded-full px-2.5 text-left text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    {tagsExpanded
                      ? t('filters.showLessTags')
                      : t('filters.showMoreTags', { count: hiddenTagCount })}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </ScrollArea>
      </div>

      <div
        className="dt-linear-fade-s0 pointer-events-none absolute inset-x-0 bottom-0 h-7"
        aria-hidden="true"
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('actions.createCollection')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>{t('collections.name')}</Label>
              <Input value={colName} onChange={(e) => setColName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>{t('collections.description')}</Label>
              <Input value={colDesc} onChange={(e) => setColDesc(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>{t('collections.color')}</Label>
              <div className="flex items-center gap-2">
                {COLLECTION_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => setColColor(c)}
                    className={cn(
                      'h-5 w-5 rounded-full border-2 transition-transform',
                      colColor === c ? 'scale-110 border-foreground' : 'border-transparent',
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button onClick={() => void handleSaveCollection()} disabled={!colName.trim()}>
              {t('common:actions.confirm')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('collections.deleteConfirmTitle')}</DialogTitle>
            <DialogDescription>{t('collections.deleteConfirmDesc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if (deleteTarget) {
                  void onDeleteCollection(deleteTarget.id, false);
                  setDeleteTarget(null);
                }
              }}
            >
              {t('collections.keepItems')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  void onDeleteCollection(deleteTarget.id, true);
                  setDeleteTarget(null);
                }
              }}
            >
              {t('actions.moveToTrash')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </aside>
  );
}
