import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Braces,
  Pencil,
  FolderInput,
  Copy,
  ChevronRight,
  ChevronDown,
  Ellipsis,
  Clock3,
  FilePlus2,
  Folder,
  FolderClosed,
  Layers,
  Plus,
  RefreshCw,
  FileText,
  Send,
  Star,
  Trash2,
} from 'lucide-react';
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuPopup,
  ContextMenuItem,
} from '@/components/ui/context-menu';
import { Menu, MenuTrigger, MenuPopup, MenuItem } from '@/components/ui/menu';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/input-extras';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { ErrorState } from '@/components/feedback';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import { formatShortDate, formatTime } from '@/i18n/formatters';
import {
  apiDebugger,
  type ApiCollection,
  type ApiEnvironment,
  type ApiHistoryItem,
  type ApiSavedRequest,
  type ApiWorkspace,
} from '@/shared/ipc/apiDebugger';
import { useLocaleStore } from '@/stores';
import { AuthEditor, ApiSelect, FieldEditor } from './RequestFields';
import {
  newCollection,
  newRequest,
  requestLabel,
  updateAddress,
  updateSavedRequest,
  moveItem,
} from './requestModel';
import { useApiWorkspace } from './useApiWorkspace';

interface Props {
  data: ApiWorkspace;
}

function History() {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const generation = useApiWorkspace((state) => state.historyVersion);
  const [query, setQuery] = useState({
    url: '',
    method: '',
    status: '',
    environment: '',
    offset: 0,
  });
  const [items, setItems] = useState<ApiHistoryItem[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [selected, select] = useState<string[]>([]);
  const [clear, setClear] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [reload, setReload] = useState(0);
  const [view, setView] = useState<{ type: string; text: string }>();
  useEffect(() => {
    let live = true;
    const timeout = setTimeout(() => {
      void apiDebugger.history(query).then(
        (items) => {
          if (live) {
            setItems(items);
            setPageCount(items.length);
            setFailure(undefined);
          }
        },
        (error: unknown) => {
          if (live) setFailure(error);
        },
      );
    }, 150);
    return () => {
      live = false;
      clearTimeout(timeout);
    };
  }, [generation, query, reload]);
  const change = (ids: string[], favorite: boolean | null, all = false) => {
    void apiDebugger.changeHistory(ids, favorite, all).then(() => {
      setReload((n) => n + 1);
      select([]);
    }, setFailure);
  };
  const newest = (item: ApiHistoryItem, send = false) => {
    void apiDebugger.restoreHistory(item.id).then((restored) => {
      const store = useApiWorkspace.getState();
      if (!store.data || store.data.tabs.length >= 40) return;
      store.add(restored ?? updateAddress({ ...newRequest(), method: item.method }, item.url));
      if (send) {
        const id = useApiWorkspace.getState().data?.activeId;
        if (id) void store.send(id);
      }
    }, setFailure);
  };
  const viewBody = async (id: string) => {
    try {
      const decoder = new TextDecoder();
      let offset = 0;
      let text = '';
      let type = '';
      while (offset < 1024 * 1024) {
        const page = await apiDebugger.historyBody(id, offset);
        if (!page) return;
        type = page.contentType;
        const bytes = Uint8Array.from(atob(page.base64), (character) => character.charCodeAt(0));
        text += decoder.decode(bytes, { stream: true });
        offset += bytes.length;
        if (!bytes.length || offset >= page.total) break;
      }
      setView({ type, text: text + decoder.decode() });
    } catch (error) {
      setFailure(error);
    }
  };
  return (
    <div className="space-y-2">
      <SearchInput
        size="sm"
        value={query.url}
        onValueChange={(url) => setQuery({ ...query, url, offset: 0 })}
        placeholder={t('filterUrl')}
        aria-label={t('filterUrl')}
      />
      <div className="grid grid-cols-2 gap-1">
        {(['method', 'status', 'environment'] as const).map((key) => (
          <Input
            key={key}
            size="sm"
            placeholder={t(key)}
            aria-label={t(key)}
            value={query[key]}
            onChange={(event) => setQuery({ ...query, [key]: event.target.value, offset: 0 })}
          />
        ))}
        <Button
          size="xs"
          variant="ghost"
          aria-label={t('refresh')}
          title={t('refresh')}
          onClick={() => setReload((n) => n + 1)}
        >
          <Icon icon={RefreshCw} />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          size="xs"
          variant="ghost"
          disabled={!selected.length}
          onClick={() => change(selected, null)}
        >
          {t('deleteSelected')}
        </Button>
        <Button size="xs" variant="ghost" onClick={() => setClear(true)}>
          {t('clearHistory')}
        </Button>
      </div>
      {failure !== undefined && <ErrorState error={failure} />}
      {!items.length && <p className="py-4 text-center text-muted-foreground">{t('noHistory')}</p>}
      {items.map((item, index) => {
        const day = formatShortDate(item.receivedAt, locale);
        return (
          <div key={item.id}>
            {(index === 0 || day !== formatShortDate(items[index - 1]!.receivedAt, locale)) && (
              <p className="py-2 font-medium text-muted-foreground">{day}</p>
            )}
            <div className="api-saved-row">
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                aria-label={item.url}
                onChange={(event) =>
                  select(
                    event.target.checked
                      ? [...selected, item.id]
                      : selected.filter((id) => id !== item.id),
                  )
                }
              />
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => newest(item)}
                title={item.url}
              >
                <span className="block truncate font-mono">
                  {item.method} {item.url}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {item.status} · {formatTime(item.receivedAt, locale)} {item.environment}
                </span>
              </button>
              {item.hasBody && (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  title={t('historyBody')}
                  aria-label={t('historyBody')}
                  onClick={() => void viewBody(item.id)}
                >
                  <Icon icon={FileText} />
                </Button>
              )}
              <Button
                size="icon-xs"
                variant="ghost"
                title={t('resend')}
                aria-label={t('resend')}
                onClick={() => newest(item, true)}
              >
                <Icon icon={Send} />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                title={t('favorite')}
                aria-label={t('favorite')}
                aria-pressed={item.favorite}
                onClick={() => change([item.id], !item.favorite)}
              >
                <Icon
                  icon={Star}
                  className={item.favorite ? 'fill-current text-primary' : undefined}
                />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                title={t('remove')}
                aria-label={t('remove')}
                onClick={() => change([item.id], null)}
              >
                <Icon icon={Trash2} />
              </Button>
            </div>
          </div>
        );
      })}
      <div className="flex gap-1">
        <Button
          size="xs"
          variant="outline"
          disabled={query.offset === 0}
          onClick={() => {
            select([]);
            setQuery({ ...query, offset: query.offset - 50 });
          }}
        >
          {t('previous')}
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={pageCount < 50}
          onClick={() => {
            select([]);
            setQuery({ ...query, offset: query.offset + 50 });
          }}
        >
          {t('next')}
        </Button>
      </div>
      <DangerDialog
        open={clear}
        onOpenChange={setClear}
        title={t('clearHistory')}
        description={t('clearHistoryHint')}
        onConfirm={() => {
          change([], null, true);
          setClear(false);
        }}
      />
      {view && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setView(undefined);
          }}
        >
          <DialogPopup className="w-[min(94vw,48rem)] max-w-none">
            <DialogHeader>
              <DialogTitle>{t('historyBody')}</DialogTitle>
            </DialogHeader>
            <p className="text-muted-foreground">{view.type}</p>
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-all rounded-md border p-2 font-mono">
              {view.text}
            </pre>
          </DialogPopup>
        </Dialog>
      )}
    </div>
  );
}

function savedMatches(item: ApiSavedRequest, filter: string) {
  return `${item.request.name} ${item.request.method} ${item.request.url}`
    .toLowerCase()
    .includes(filter);
}

function RenameField({ initial, finish }: { initial: string; finish: (name?: string) => void }) {
  const { t } = useTranslation('api');
  const done = useRef(false);
  const submit = (value?: string) => {
    if (done.current) return;
    done.current = true;
    finish(value?.trim() || undefined);
  };
  return (
    <Input
      size="sm"
      autoFocus
      aria-label={t('rename')}
      defaultValue={initial}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => submit(event.target.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape' || event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          submit(event.key === 'Enter' ? event.currentTarget.value : undefined);
        }
      }}
    />
  );
}

function Collections({ data }: Props) {
  const { t } = useTranslation('api');
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<ApiCollection | null>(null);
  const [remove, setRemove] = useState<ApiCollection | null>(null);
  const [mode, setMode] = useState('all');
  const [renaming, rename] = useState('');
  const pendingRename = useRef('');
  const finishMenu = (open: boolean) => {
    if (open || !pendingRename.current) return;
    const key = pendingRename.current;
    pendingRename.current = '';
    requestAnimationFrame(() => rename(key));
  };
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [preview, setPreview] = useState<ApiSavedRequest | null>(null);
  const filter = search.toLowerCase().trim();
  const change = useApiWorkspace((state) => state.change);
  const add = useApiWorkspace((state) => state.add);
  const visible = useMemo(
    () =>
      data.saved.filter(
        (item) => savedMatches(item, filter) && (mode !== 'favorites' || item.favorite),
      ),
    [data.saved, filter, mode],
  );
  const matches = (collection: ApiCollection) =>
    `${collection.name} ${collection.description}`.toLowerCase().includes(filter);
  const toggle = (id: string) =>
    setCollapsed((old) => (old.includes(id) ? old.filter((item) => item !== id) : [...old, id]));
  function drop(event: React.DragEvent, collectionId: string, folderId: string, targetId?: string) {
    const id = event.dataTransfer.getData('application/x-api-saved');
    if (!id) return;
    event.preventDefault();
    event.stopPropagation();
    change((old) => updateSavedRequest(old, id, { collectionId, folderId }, targetId));
  }
  const renameField = (initial: string, save: (name: string) => void) => (
    <RenameField
      initial={initial}
      finish={(name) => {
        rename('');
        if (name && name !== initial) save(name);
      }}
    />
  );
  const requestItems = (item: ApiSavedRequest, Item: typeof MenuItem | typeof ContextMenuItem) => (
    <>
      <Item
        onClick={() => {
          pendingRename.current = item.id;
        }}
      >
        <Icon icon={Pencil} />
        {t('rename')}
      </Item>
      <Item onClick={() => requestAnimationFrame(() => setPreview(item))}>
        <Icon icon={FolderInput} />
        {t('moveRequest')}
      </Item>
      <Item disabled={data.tabs.length >= 40} onClick={() => add(item.request)}>
        <Icon icon={Copy} />
        {t('duplicate')}
      </Item>
    </>
  );
  const active = data.tabs.find((tab) => tab.id === data.activeId)?.savedId;
  const row = (item: ApiSavedRequest) =>
    renaming === item.id ? (
      <div key={item.id}>
        {renameField(item.request.name, (name) =>
          change((old) => updateSavedRequest(old, item.id, { name })),
        )}
      </div>
    ) : (
      <ContextMenu key={item.id} onOpenChangeComplete={finishMenu}>
        <ContextMenuTrigger
          onDragOver={(event) => {
            if (mode === 'all') event.preventDefault();
          }}
          onDrop={(event) => {
            if (mode === 'all')
              drop(event, item.request.collectionId, item.request.folderId, item.id);
          }}
          className="api-saved-row api-tree-row"
          data-selected={active === item.id}
          draggable
          onDragStart={(event) => event.dataTransfer.setData('application/x-api-saved', item.id)}
        >
          <button
            type="button"
            className="min-w-0 flex-1 truncate rounded-sm text-left focus-visible:ring-2 focus-visible:ring-ring"
            aria-current={active === item.id ? 'true' : undefined}
            onClick={() => add(item.request, item.id)}
            title={item.request.url}
          >
            <b className="api-method me-2" data-method={requestLabel(item.request)}>
              {requestLabel(item.request)}
            </b>
            {item.request.name || item.request.url || t('untitled')}
          </button>
          <Button
            variant="ghost"
            size="icon-xs"
            title={t('favorite')}
            aria-label={t('favorite')}
            aria-pressed={item.favorite}
            onClick={() =>
              change((old) => ({
                ...old,
                saved: old.saved.map((entry) =>
                  entry.id === item.id ? { ...entry, favorite: !entry.favorite } : entry,
                ),
              }))
            }
          >
            <Icon icon={Star} className={item.favorite ? 'fill-current text-primary' : undefined} />
          </Button>
          <Menu onOpenChangeComplete={finishMenu}>
            <MenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  title={t('requestActions')}
                  aria-label={t('requestActions')}
                />
              }
            >
              <Icon icon={Ellipsis} />
            </MenuTrigger>
            <MenuPopup align="end">{requestItems(item, MenuItem)}</MenuPopup>
          </Menu>
        </ContextMenuTrigger>
        <ContextMenuPopup>{requestItems(item, ContextMenuItem)}</ContextMenuPopup>
      </ContextMenu>
    );
  const branch = (collection: ApiCollection, id: string, element: ReactElement) => {
    const key = id ? collection.id + '/' + id : collection.id;
    const entry = id ? collection.folders.find((item) => item.id === id) : collection;
    if (!entry) return null;
    if (renaming === key)
      return renameField(entry.name, (name) =>
        change((old) => ({
          ...old,
          collections: old.collections.map((item) =>
            item.id !== collection.id
              ? item
              : id
                ? {
                    ...item,
                    folders: item.folders.map((folder) =>
                      folder.id === id ? { ...folder, name } : folder,
                    ),
                  }
                : { ...item, name },
          ),
        })),
      );
    return (
      <ContextMenu onOpenChangeComplete={finishMenu}>
        <ContextMenuTrigger
          render={element}
          draggable
          onDragStart={(event) =>
            event.dataTransfer.setData(
              id ? 'application/x-api-folder' : 'application/x-api-collection',
              id || collection.id,
            )
          }
          onDrop={(event) => {
            const source = event.dataTransfer.getData(
              id ? 'application/x-api-folder' : 'application/x-api-collection',
            );
            if (!source) return;
            event.preventDefault();
            event.stopPropagation();
            change((old) => {
              if (!id)
                return {
                  ...old,
                  collections: moveItem(
                    old.collections,
                    old.collections.findIndex((c) => c.id === source),
                    old.collections.findIndex((c) => c.id === collection.id),
                  ),
                };
              const from = collection.folders.findIndex((f) => f.id === source);
              const to = collection.folders.findIndex((f) => f.id === id);
              if (
                from < 0 ||
                to < 0 ||
                collection.folders[from]?.parentId !== collection.folders[to]?.parentId
              )
                return old;
              return {
                ...old,
                collections: old.collections.map((item) =>
                  item.id === collection.id
                    ? { ...item, folders: moveItem(item.folders, from, to) }
                    : item,
                ),
              };
            });
          }}
        />
        <ContextMenuPopup>
          <ContextMenuItem
            disabled={data.tabs.length >= 40}
            onClick={() => add({ ...newRequest(), collectionId: collection.id, folderId: id })}
          >
            <Icon icon={FilePlus2} />
            {t('newRequest')}
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              pendingRename.current = key;
            }}
          >
            <Icon icon={Pencil} />
            {t('rename')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => requestAnimationFrame(() => setEdit(collection))}>
            <Icon icon={Folder} />
            {t('editCollection')}
          </ContextMenuItem>
        </ContextMenuPopup>
      </ContextMenu>
    );
  };
  const folder = (collection: ApiCollection, id: string, depth: number): React.ReactNode => {
    if (depth > 24) return null;
    const node = collection.folders.find((item) => item.id === id);
    if (!node) return null;
    return (
      <div className="ms-2 border-s ps-1" key={id}>
        {branch(
          collection,
          id,
          <div
            className="api-saved-row"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => drop(event, collection.id, id)}
          >
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-1 truncate text-left focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => toggle(id)}
              aria-expanded={!collapsed.includes(id)}
            >
              <Icon icon={collapsed.includes(id) ? ChevronRight : ChevronDown} size={12} />
              <Icon icon={FolderClosed} size={14} />
              <span className="truncate">{node.name}</span>
            </button>
          </div>,
        )}
        {!collapsed.includes(id) && (
          <>
            {visible
              .filter(
                (item) =>
                  item.request.collectionId === collection.id && item.request.folderId === id,
              )
              .map(row)}
            {collection.folders
              .filter((item) => item.parentId === id)
              .map((item) => folder(collection, item.id, depth + 1))}
          </>
        )}
      </div>
    );
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-1">
        <SearchInput
          size="sm"
          value={search}
          onValueChange={setSearch}
          className="min-w-0 flex-1"
          placeholder={t('searchCollections')}
          aria-label={t('searchCollections')}
        />
        <Button
          size="icon-sm"
          variant="outline"
          title={t('newCollection')}
          aria-label={t('newCollection')}
          disabled={data.collections.length >= 200}
          onClick={() => setEdit(newCollection())}
        >
          <Icon icon={Plus} />
        </Button>
      </div>
      <Tabs value={mode} onValueChange={setMode}>
        <TabsList
          className="w-full overflow-x-auto justify-start"
          size="sm"
          aria-label={t('filterRequests')}
        >
          {(['all', 'favorites', 'recent'] as const).map((key) => (
            <TabsTab className="px-1" key={key} value={key}>
              {t(key === 'all' ? 'allShort' : key)}
            </TabsTab>
          ))}
        </TabsList>
      </Tabs>
      {mode === 'all' ? (
        <>
          {data.collections
            .filter(
              (collection) =>
                matches(collection) ||
                visible.some((item) => item.request.collectionId === collection.id),
            )
            .map((collection) => (
              <div key={collection.id} className="min-w-0">
                {branch(
                  collection,
                  '',
                  <div
                    className="api-saved-row"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => drop(event, collection.id, '')}
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 truncate text-left focus-visible:ring-2 focus-visible:ring-ring"
                      title={collection.description}
                      aria-expanded={!collapsed.includes(collection.id)}
                      onClick={() => toggle(collection.id)}
                    >
                      <Icon
                        icon={collapsed.includes(collection.id) ? ChevronRight : ChevronDown}
                        size={12}
                      />
                      <Icon icon={Folder} size={16} />
                      <span className="truncate font-medium">{collection.name}</span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      title={t('newRequest')}
                      aria-label={t('newRequest')}
                      onClick={() => add({ ...newRequest(), collectionId: collection.id })}
                    >
                      <Icon icon={FilePlus2} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      title={t('editCollection')}
                      aria-label={t('editCollection')}
                      onClick={() => setEdit(collection)}
                    >
                      <Icon icon={Ellipsis} />
                    </Button>
                  </div>,
                )}
                {!collapsed.includes(collection.id) && (
                  <div className="ms-2 border-s ps-1">
                    {collection.folders
                      .filter((item) => !item.parentId)
                      .map((item) => folder(collection, item.id, 0))}
                    {visible
                      .filter(
                        (item) =>
                          item.request.collectionId === collection.id && !item.request.folderId,
                      )
                      .map(row)}
                  </div>
                )}
              </div>
            ))}
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => drop(event, '', '')}
          >
            {visible.some((item) => !item.request.collectionId) && (
              <p className="px-1 py-2 text-muted-foreground">{t('unfiled')}</p>
            )}
            {visible.filter((item) => !item.request.collectionId).map(row)}
          </div>
        </>
      ) : (
        [...visible].sort((a, b) => b.usedAt - a.usedAt).map(row)
      )}
      {!visible.length && !(mode === 'all' && data.collections.some(matches)) && (
        <div className="api-library-empty">
          <Icon icon={Folder} size={24} />
          <p>
            {t(
              !data.saved.length && !data.collections.length && !filter && mode === 'all'
                ? 'noCollections'
                : 'noMatches',
            )}
          </p>
          {!filter && mode === 'all' && (
            <Button
              size="sm"
              variant="outline"
              disabled={data.tabs.length >= 40}
              onClick={() => add()}
            >
              <Icon icon={Plus} />
              {t('newRequest')}
            </Button>
          )}
        </div>
      )}
      {edit && (
        <CollectionDialog
          initial={edit}
          close={() => setEdit(null)}
          onSave={(item) => {
            change((old) => ({
              ...old,
              collections: old.collections.some((collection) => collection.id === item.id)
                ? old.collections.map((collection) =>
                    collection.id === item.id ? item : collection,
                  )
                : [...old.collections, item],
            }));
            setEdit(null);
          }}
          onDelete={
            data.collections.some((item) => item.id === edit.id)
              ? () => {
                  setRemove(edit);
                  setEdit(null);
                }
              : undefined
          }
        />
      )}
      {remove && (
        <DangerDialog
          open
          onOpenChange={(open) => {
            if (!open) setRemove(null);
          }}
          title={t('deleteCollection')}
          description={t('deleteCollectionHint')}
          onConfirm={() => {
            change((old) => {
              const detach = (request: ApiSavedRequest['request']) =>
                request.collectionId === remove.id
                  ? { ...request, collectionId: '', folderId: '' }
                  : request;
              return {
                ...old,
                collections: old.collections.filter((item) => item.id !== remove.id),
                saved: old.saved.map((item) => ({ ...item, request: detach(item.request) })),
                tabs: old.tabs.map((item) => ({ ...item, request: detach(item.request) })),
                closed: old.closed.map((item) => ({ ...item, request: detach(item.request) })),
              };
            });
            setRemove(null);
          }}
        />
      )}
      {preview && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
        >
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>
                {preview.request.name || preview.request.url || t('untitled')}
              </DialogTitle>
            </DialogHeader>
            <DialogPanel className="grid gap-(--dt-space-form-gap)">
              <label className="grid gap-1">
                {t('collection')}
                <ApiSelect
                  value={preview.request.collectionId}
                  onChange={(event) =>
                    setPreview({
                      ...preview,
                      request: {
                        ...preview.request,
                        collectionId: event.target.value,
                        folderId: '',
                      },
                    })
                  }
                >
                  <option value="">{t('unfiled')}</option>
                  {data.collections.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </ApiSelect>
              </label>
              <label className="grid gap-1">
                {t('folder')}
                <ApiSelect
                  value={preview.request.folderId}
                  onChange={(event) =>
                    setPreview({
                      ...preview,
                      request: { ...preview.request, folderId: event.target.value },
                    })
                  }
                >
                  <option value="">{t('rootFolder')}</option>
                  {data.collections
                    .find((item) => item.id === preview.request.collectionId)
                    ?.folders.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </ApiSelect>
              </label>
            </DialogPanel>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  add(preview.request);
                  setPreview(null);
                }}
              >
                {t('duplicate')}
              </Button>
              <Button
                onClick={() => {
                  change((old) =>
                    updateSavedRequest(old, preview.id, {
                      collectionId: preview.request.collectionId,
                      folderId: preview.request.folderId,
                    }),
                  );
                  setPreview(null);
                }}
              >
                {t('save')}
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      )}
    </div>
  );
}

function CollectionDialog({
  initial,
  close,
  onSave,
  onDelete,
}: {
  initial: ApiCollection;
  close: () => void;
  onSave: (value: ApiCollection) => void;
  onDelete?: () => void;
}) {
  const { t } = useTranslation('api');
  const [item, setItem] = useState(initial);
  const [section, setSection] = useState('details');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="w-[min(94vw,46rem)] max-w-none">
        <DialogHeader>
          <DialogTitle>{t('editCollection')}</DialogTitle>
        </DialogHeader>
        <Tabs value={section} onValueChange={setSection}>
          <TabsList variant="underline">
            {(['details', 'variables', 'headers', 'auth', 'folders'] as const).map((key) => (
              <TabsTab value={key} key={key}>
                {t(key)}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
        <div className="max-h-[52vh] space-y-2 overflow-auto">
          {section === 'details' && (
            <>
              <label className="grid gap-1">
                {t('name')}
                <Input
                  value={item.name}
                  onChange={(event) => setItem({ ...item, name: event.target.value })}
                />
              </label>
              <label className="grid gap-1">
                {t('description')}
                <Input
                  value={item.description}
                  onChange={(event) => setItem({ ...item, description: event.target.value })}
                />
              </label>
            </>
          )}
          {section === 'variables' && (
            <FieldEditor
              title={t('variables')}
              rows={item.variables}
              variables
              onChange={(variables) => setItem({ ...item, variables })}
            />
          )}
          {section === 'headers' && (
            <FieldEditor
              title={t('headers')}
              rows={item.headers}
              onChange={(headers) => setItem({ ...item, headers })}
            />
          )}
          {section === 'auth' && (
            <AuthEditor
              auth={item.auth}
              onChange={(auth) => setItem({ ...item, auth })}
              suggestions={item.variables.filter((row) => row.sensitive).map((row) => row.key)}
            />
          )}
          {section === 'folders' && (
            <>
              {item.folders.map((folder, index) => (
                <div key={folder.id} className="flex gap-1">
                  <Input
                    size="sm"
                    aria-label={t('folder')}
                    value={folder.name}
                    onChange={(event) =>
                      setItem({
                        ...item,
                        folders: item.folders.map((row) =>
                          row.id === folder.id ? { ...row, name: event.target.value } : row,
                        ),
                      })
                    }
                  />
                  <ApiSelect
                    aria-label={t('parentFolder')}
                    value={folder.parentId}
                    onChange={(event) =>
                      setItem({
                        ...item,
                        folders: item.folders.map((row) =>
                          row.id === folder.id ? { ...row, parentId: event.target.value } : row,
                        ),
                      })
                    }
                  >
                    <option value="">{t('rootFolder')}</option>
                    {item.folders.slice(0, index).map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                  </ApiSelect>
                </div>
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setItem({
                    ...item,
                    folders: [
                      ...item.folders,
                      { id: crypto.randomUUID(), name: t('folder'), parentId: '' },
                    ],
                  })
                }
              >
                <Icon icon={Plus} />
                {t('newFolder')}
              </Button>
            </>
          )}
        </div>
        <DialogFooter>
          {onDelete && (
            <Button variant="destructive-outline" onClick={onDelete}>
              {t('deleteCollection')}
            </Button>
          )}
          <Button disabled={!item.name.trim()} onClick={() => onSave(item)}>
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function Environments({ data }: Props) {
  const { t } = useTranslation('api');
  const change = useApiWorkspace((state) => state.change);
  const [editing, setEditing] = useState<ApiEnvironment | null>(null);
  const [deleted, setDeleted] = useState<ApiEnvironment | null>(null);
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'global' | 'variables'>('global');
  function save(environment: ApiEnvironment) {
    change((old) => ({
      ...old,
      environments: old.environments.some((item) => item.id === environment.id)
        ? old.environments.map((item) => (item.id === environment.id ? environment : item))
        : [...old.environments, environment],
    }));
    setEditing(null);
  }
  return (
    <div className="space-y-2">
      <div className="flex gap-1">
        <SearchInput
          size="sm"
          className="min-w-0 flex-1"
          value={search}
          onValueChange={setSearch}
          placeholder={t('searchEnvironments')}
          aria-label={t('searchEnvironments')}
        />
        <Button
          size="icon-sm"
          variant="outline"
          title={t('newEnvironment')}
          aria-label={t('newEnvironment')}
          onClick={() => setEditing({ id: crypto.randomUUID(), name: '', variables: [] })}
        >
          <Icon icon={Plus} />
        </Button>
      </div>
      {data.environments
        .filter((env) =>
          `${env.name} ${env.variables.map((row) => row.key).join(' ')}`
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
        .map((env) => (
          <div className="api-saved-row" key={env.id}>
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-left focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setEditing(env)}
            >
              {env.name}
            </button>
            <Button
              size="icon-xs"
              variant="ghost"
              title={t('duplicate')}
              aria-label={t('duplicate')}
              onClick={() => {
                setEditing({
                  ...env,
                  id: crypto.randomUUID(),
                  name: `${env.name} ${t('copySuffix')}`,
                  variables: env.variables.map((row) =>
                    row.sensitive ? { ...row, value: '' } : row,
                  ),
                });
              }}
            >
              <Icon icon={Plus} />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              title={t('remove')}
              aria-label={t('remove')}
              onClick={() => setDeleted(env)}
            >
              <Icon icon={Trash2} />
            </Button>
          </div>
        ))}
      <hr className="border-border" />
      <ApiSelect
        aria-label={t('variableScope')}
        value={scope}
        onChange={(event) => setScope(event.target.value as typeof scope)}
      >
        <option value="global">{t('scope.global')}</option>
        <option value="variables">{t('scope.workspace')}</option>
      </ApiSelect>
      <FieldEditor
        title={t('variables')}
        variables
        rows={data[scope]}
        onChange={(rows) => change((old) => ({ ...old, [scope]: rows }))}
      />
      {editing && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        >
          <DialogPopup className="w-[min(94vw,46rem)] max-w-none">
            <DialogHeader>
              <DialogTitle>{t('editEnvironment')}</DialogTitle>
            </DialogHeader>
            <label className="grid gap-1">
              {t('name')}
              <Input
                value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
              />
            </label>
            <div className="max-h-[55vh] overflow-auto">
              <FieldEditor
                title={t('variables')}
                variables
                rows={editing.variables}
                onChange={(variables) => setEditing({ ...editing, variables })}
              />
            </div>
            <DialogFooter>
              <Button disabled={!editing.name.trim()} onClick={() => save(editing)}>
                {t('save')}
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      )}
      {deleted && (
        <DangerDialog
          open
          title={t('deleteEnvironment')}
          description={deleted.name}
          onOpenChange={(open) => {
            if (!open) setDeleted(null);
          }}
          onConfirm={() => {
            change((old) => ({
              ...old,
              environments: old.environments.filter((item) => item.id !== deleted.id),
              environmentId: old.environmentId === deleted.id ? '' : old.environmentId,
            }));
            setDeleted(null);
          }}
        />
      )}
    </div>
  );
}

export function ApiSidebar({ data }: Props) {
  const { t } = useTranslation('api');
  const [tab, setTab] = useState('collections');
  return (
    <aside
      className="api-library flex h-full min-h-0 flex-col bg-(--dt-surface-canvas)"
      aria-label={t('library')}
    >
      <Tabs value={tab} onValueChange={setTab} className="gap-0">
        <TabsList variant="underline" size="sm" className="w-full justify-start overflow-x-auto">
          {(
            [
              ['collections', Layers],
              ['environments', Braces],
              ['history', Clock3],
            ] as const
          ).map(([key, icon]) => (
            <TabsTab
              key={key}
              value={key}
              className="min-w-(--dt-control-h-md) px-1"
              title={t(key)}
              aria-label={t(key)}
            >
              <Icon icon={icon} /> <span className="api-sidebar-label">{t(key)}</span>
            </TabsTab>
          ))}
        </TabsList>
      </Tabs>
      <div className="api-sidebar-inner flex-1 overflow-auto p-(--dt-space-inline)">
        {tab === 'collections' && <Collections data={data} />}
        {tab === 'environments' && <Environments data={data} />}
        {tab === 'history' && <History />}
      </div>
    </aside>
  );
}
