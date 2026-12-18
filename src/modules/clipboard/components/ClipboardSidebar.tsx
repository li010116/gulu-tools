import {
  BarChart3,
  Clock,
  FileCode2,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Pin,
  Star,
  Tag,
  Trash2,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/button-extras';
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

const COLLECTION_COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6'];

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
  const [colColor, setColColor] = useState<string>(COLLECTION_COLORS[0] ?? '#2563EB');
  const [deleteTarget, setDeleteTarget] = useState<CollectionDto | null>(null);

  const navItems: Array<{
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
    { id: 'snippets', label: t('scopes.snippets'), icon: FileCode2, count: status.snippetCount },
    { id: 'trash', label: t('scopes.trash'), icon: Trash2, count: status.trashItems },
    { id: 'stats', label: t('scopes.stats'), icon: BarChart3 },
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

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-card/40">
      <ScrollArea className="flex-1 px-2.5 py-3">
        <div className="space-y-1">
          {navItems.map((item) => {
            const IconComp = item.icon;
            const active = activeSection === item.id && selectedCollectionId === null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id, null)}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm transition-colors',
                  active
                    ? 'bg-primary/12 font-medium text-primary'
                    : 'text-foreground/85 hover:bg-muted/70',
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <IconComp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' ? (
                  <Badge variant="outline" className="ml-1.5 px-1.5 py-0 text-[11px] tabular-nums">
                    {item.count}
                  </Badge>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('collections.title')}
            </span>
            <IconButton
              label={t('actions.createCollection')}
              icon={<FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />}
              size="icon-xs"
              variant="ghost"
              onClick={() => setCreateOpen(true)}
            />
          </div>
          {collections.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">{t('collections.empty')}</p>
          ) : (
            <div className="space-y-0.5">
              {collections.map((col) => {
                const active = activeSection === 'collection' && selectedCollectionId === col.id;
                return (
                  <div
                    key={col.id}
                    className={cn(
                      'group flex items-center justify-between rounded-md px-2 py-1 text-sm',
                      active
                        ? 'bg-primary/12 font-medium text-primary'
                        : 'text-foreground/85 hover:bg-muted/70',
                    )}
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      onClick={() => onSelectSection('collection', col.id)}
                    >
                      <Folder
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: col.color ?? undefined }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{col.name}</span>
                    </button>
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {col.itemCount}
                      </span>
                      <button
                        type="button"
                        aria-label={t('actions.deleteForever')}
                        onClick={() => setDeleteTarget(col)}
                        className="hidden rounded p-0.5 text-muted-foreground hover:text-destructive group-hover:inline-flex"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {tags.length > 0 ? (
          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between px-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t('inspector.tagsLabel')}
              </span>
              {activeTag !== 'all' ? (
                <button
                  type="button"
                  onClick={() => onSelectTag('all')}
                  className="text-[11px] text-primary hover:underline"
                >
                  {t('filters.allTags')}
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-1 px-1.5">
              {tags.slice(0, 18).map((tg) => (
                <button
                  key={tg.name}
                  type="button"
                  onClick={() => onSelectTag(activeTag === tg.name ? 'all' : tg.name)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors',
                    activeTag === tg.name
                      ? 'border-primary bg-primary/12 text-primary'
                      : 'border-border bg-background/60 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>{tg.name}</span>
                  <span className="opacity-70 tabular-nums">{tg.itemCount}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </ScrollArea>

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
                      'h-6 w-6 rounded-full border-2',
                      colColor === c ? 'border-foreground scale-110' : 'border-transparent',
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
              {t('actions.restore')}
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
