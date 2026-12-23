import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Ellipsis,
  FileText,
  FolderInput,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Star,
  Trash2,
  ListChecks,
} from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/feedback';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogPanel,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/input-extras';
import { Menu, MenuTrigger, MenuPopup, MenuItem } from '@/components/ui/menu';
import {
  formatShortDate,
  formatTime,
  formatRequestDuration,
  formatNumber,
} from '@/i18n/formatters';
import {
  apiDebugger,
  type ApiHistoryItem,
  type ApiHistoryQuery,
  type ApiRequest,
  type ApiWorkspace,
} from '@/shared/ipc/apiDebugger';
import { useLocaleStore } from '@/stores';
import { newRequest, requestAddress, updateAddress } from './requestModel';
import { decode } from './responseText';
import { useApiWorkspace } from './useApiWorkspace';

const emptyQuery: ApiHistoryQuery = { url: '', method: '', status: '', environment: '', offset: 0 };
const PAGE_SIZE = 50;
type Action = 'edit' | 'save' | 'resend';

export function RequestHistory({ data }: { data: ApiWorkspace }) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const generation = useApiWorkspace((s) => s.historyVersion);
  const [query, setQuery] = useState(emptyQuery);
  const [advanced, setAdvanced] = useState(false);
  const [page, setPage] = useState<{
    query: ApiHistoryQuery;
    items: ApiHistoryItem[];
    hasMore: boolean;
  }>();
  const [selection, select] = useState<string[] | null>(null);
  const [removing, remove] = useState<string[]>();
  const [failure, setFailure] = useState<unknown>();
  const [view, setView] = useState<{ type: string; text: string }>();
  const [preview, setPreview] = useState<{
    item: ApiHistoryItem;
    request: ApiRequest | null;
  }>();
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const currentEnv =
    data.environments.find((env) => env.id === data.environmentId)?.name || t('noEnvironment');
  const originalEnv = preview?.item.environment || t('noEnvironment');
  const filtered = !!(query.method || query.status || query.environment);
  const canAdd = data.tabs.length < 40;
  const items = page?.query === query ? page.items : [];
  const toggleSelection = (id: string) => {
    select((ids) => ids && (ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]));
  };
  const update = (patch: Partial<ApiHistoryQuery>) => {
    select(null);
    setFailure(undefined);
    setQuery((prev) => ({ ...prev, offset: 0, ...patch }));
  };
  const refresh = () =>
    useApiWorkspace.setState((state) => ({ historyVersion: state.historyVersion + 1 }));
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      void apiDebugger.history(query).then(
        (result) => {
          if (!live) return;
          if (!result.items.length && query.offset > 0) {
            setQuery({ ...query, offset: Math.max(0, query.offset - PAGE_SIZE) });
            return;
          }
          setPage({ ...result, query });
          select(
            (prev) => prev?.filter((id) => result.items.some((item) => item.id === id)) ?? null,
          );
          setFailure(undefined);
        },
        (error: unknown) => {
          if (live) setFailure(error);
        },
      );
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [generation, query]);
  const change = async (ids: string[], favorite: boolean | null, all = false) => {
    try {
      await apiDebugger.changeHistory(ids, favorite, all);
      select(null);
      if (all) setQuery(emptyQuery);
      refresh();
    } catch (reason) {
      setFailure(reason);
    }
  };
  const open = (request: ApiRequest, action: Action) => {
    const state = useApiWorkspace.getState();
    if (!state.data || state.data.tabs.length >= 40) return;
    state.add(request);
    const next = useApiWorkspace.getState().data?.activeId;
    if (!next || next === state.data.activeId) return;
    if (action === 'resend') void state.send(next);
    if (action === 'save') void state.save();
    setPreview(undefined);
  };
  const restore = async (item: ApiHistoryItem, action: Action) => {
    if (busy) return;
    setBusy(true);
    try {
      const request = await apiDebugger.restoreHistory(item.id);
      if (!request || action === 'resend') setPreview({ item, request });
      else open(request, action);
    } catch (reason) {
      setFailure(reason);
    } finally {
      setBusy(false);
    }
  };
  const viewBody = async (id: string) => {
    try {
      const decoder = new TextDecoder();
      let offset = 0;
      let text = '';
      let type = '';
      while (offset < 1024 * 1024) {
        const page = await apiDebugger.historyBody(id, offset);
        if (!page) {
          refresh();
          return;
        }
        type = page.contentType;
        const bytes = decode(page.base64);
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
    <div className="flex h-full min-h-0 flex-col gap-(--dt-space-inline)">
      <div className="flex items-center gap-1">
        <SearchInput
          size="sm"
          className="min-w-0 flex-1"
          maxLength={2048}
          value={query.url}
          onValueChange={(url) => update({ url })}
          placeholder={t('filterUrl')}
          aria-label={t('filterUrl')}
        />
        <Button
          size="icon-xs"
          variant={advanced || filtered ? 'secondary' : 'ghost'}
          title={t('past.filters')}
          aria-label={t('past.filters')}
          aria-expanded={advanced}
          onClick={() => setAdvanced(!advanced)}
        >
          <Icon icon={SlidersHorizontal} />
        </Button>
        <Menu>
          <MenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                title={t('past.manage')}
                aria-label={t('past.manage')}
              />
            }
          >
            <Icon icon={Ellipsis} />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={refresh}>
              <Icon icon={RefreshCw} />
              {t('refresh')}
            </MenuItem>
            <MenuItem disabled={!items.length} onClick={() => select([])}>
              <Icon icon={ListChecks} />
              {t('past.select')}
            </MenuItem>
            <MenuItem onClick={() => remove([])}>
              <Icon icon={Trash2} />
              {t('clearHistory')}
            </MenuItem>
          </MenuPopup>
        </Menu>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="xs"
          variant={query.failuresOnly ? 'secondary' : 'ghost'}
          aria-pressed={!!query.failuresOnly}
          onClick={() => update({ failuresOnly: !query.failuresOnly })}
        >
          {t('past.failures')}
        </Button>
        <Button
          size="xs"
          variant={query.favoritesOnly ? 'secondary' : 'ghost'}
          aria-pressed={!!query.favoritesOnly}
          onClick={() => update({ favoritesOnly: !query.favoritesOnly })}
        >
          <Icon icon={Star} />
          {t('favorites')}
        </Button>
        {(filtered || query.url || query.favoritesOnly || query.failuresOnly) && (
          <Button
            size="xs"
            variant="ghost"
            className="ms-auto"
            onClick={() => {
              select(null);
              setQuery(emptyQuery);
              setAdvanced(false);
            }}
          >
            {t('past.reset')}
          </Button>
        )}
      </div>
      {advanced && (
        <div className="grid grid-cols-2 gap-1">
          {(['method', 'status', 'environment'] as const).map((field) => (
            <Input
              key={field}
              size="sm"
              className={field === 'environment' ? 'col-span-2' : undefined}
              maxLength={field === 'status' ? 3 : field === 'method' ? 32 : 128}
              aria-label={t(field)}
              placeholder={field === 'status' ? t('past.statusHint') : t(field)}
              value={query[field]}
              onChange={(event) => update({ [field]: event.target.value })}
            />
          ))}
        </div>
      )}
      {selection && (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="xs"
            variant="outline"
            disabled={!selection.length}
            onClick={() => remove(selection)}
          >
            {t('deleteSelected')} ({formatNumber(selection.length, locale)})
          </Button>
          <Button size="xs" variant="ghost" onClick={() => select(null)}>
            {t('cancel')}
          </Button>
        </div>
      )}
      {!canAdd && (
        <p role="status" className="text-muted-foreground">
          {t('tabLimit')}
        </p>
      )}
      {failure !== undefined && <ErrorState error={failure} />}
      {page?.query !== query && failure === undefined && <LoadingState inline />}
      <div key={JSON.stringify(query)} className="min-h-0 flex-1 overflow-auto">
        {page?.query === query && !items.length && (
          <p className="py-4 text-center text-muted-foreground">
            {t(
              filtered || query.url || query.favoritesOnly || query.failuresOnly
                ? 'noMatches'
                : 'noHistory',
            )}
          </p>
        )}
        {items.map((item, index) => {
          const day = formatShortDate(item.receivedAt, locale);
          const failed = item.status === null || item.status >= 400;
          const hostEnd = item.url.indexOf('/', item.url.indexOf('://') + 3);
          const path =
            hostEnd > 0 && hostEnd < item.url.length - 1 ? item.url.slice(hostEnd) : item.url;
          const origin =
            path === item.url ? '' : item.url.slice(0, hostEnd).replace(/^https?:\/\//i, '');
          return (
            <div key={item.id}>
              {(!index || day !== formatShortDate(items[index - 1]!.receivedAt, locale)) && (
                <h3 className="py-2 text-(--dt-font-size-caption) font-medium text-muted-foreground">
                  {day}
                </h3>
              )}
              <div className="api-saved-row api-history-row">
                {selection && (
                  <input
                    type="checkbox"
                    className="size-6 shrink-0"
                    checked={selection.includes(item.id)}
                    aria-label={item.url}
                    onChange={() => toggleSelection(item.id)}
                  />
                )}
                <button
                  type="button"
                  className="min-w-0 flex-1 space-y-1 py-2 text-left focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  title={item.url}
                  disabled={!selection && (!canAdd || busy)}
                  aria-pressed={selection ? selection.includes(item.id) : undefined}
                  onClick={() =>
                    selection ? toggleSelection(item.id) : void restore(item, 'edit')
                  }
                >
                  <span className="api-history-summary flex min-w-0 items-center gap-1">
                    <span className="api-method max-w-16 truncate" data-method={item.method}>
                      {item.method}
                    </span>
                    <span className="api-history-path min-w-0 flex-1 truncate font-mono">
                      {path}
                    </span>
                    <span
                      className={
                        failed
                          ? 'font-medium tabular-nums text-destructive-foreground'
                          : 'api-response-ok tabular-nums'
                      }
                    >
                      {item.status ?? t('past.network')}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 tabular-nums text-muted-foreground">
                    <span>{formatTime(item.receivedAt, locale, { showSeconds: true })}</span>
                    <span className="shrink-0">{formatRequestDuration(item.totalMs, locale)}</span>
                    <span className="api-history-origin min-w-0 truncate">
                      {item.environment || origin}
                    </span>
                  </span>
                </button>
                {!selection && (
                  <div className="api-history-actions flex gap-1">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      title={t('favorite')}
                      aria-label={t('favorite')}
                      aria-pressed={item.favorite}
                      onClick={() => void change([item.id], !item.favorite)}
                    >
                      <Icon
                        icon={Star}
                        className={item.favorite ? 'fill-current text-primary' : undefined}
                      />
                    </Button>
                    <Menu>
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
                      <MenuPopup align="end">
                        <MenuItem
                          disabled={!canAdd || busy}
                          onClick={() => void restore(item, 'resend')}
                        >
                          <Icon icon={Send} />
                          {t('resend')}
                        </MenuItem>
                        <MenuItem
                          disabled={!canAdd || busy}
                          onClick={() => void restore(item, 'save')}
                        >
                          <Icon icon={FolderInput} />
                          {t('past.save')}
                        </MenuItem>
                        {item.hasBody && (
                          <MenuItem onClick={() => void viewBody(item.id)}>
                            <Icon icon={FileText} />
                            {t('historyBody')}
                          </MenuItem>
                        )}
                        <MenuItem onClick={() => remove([item.id])}>
                          <Icon icon={Trash2} />
                          {t('remove')}
                        </MenuItem>
                      </MenuPopup>
                    </Menu>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {page?.query === query && (query.offset > 0 || page.hasMore) && (
        <div className="flex flex-wrap items-center justify-between gap-1">
          <Button
            size="xs"
            variant="outline"
            disabled={!query.offset}
            onClick={() => update({ offset: query.offset - PAGE_SIZE })}
          >
            {t('previous')}
          </Button>
          <span className="tabular-nums text-muted-foreground">
            {formatNumber(query.offset / PAGE_SIZE + 1, locale)}
          </span>
          <Button
            size="xs"
            variant="outline"
            disabled={!page.hasMore}
            onClick={() => update({ offset: query.offset + PAGE_SIZE })}
          >
            {t('next')}
          </Button>
        </div>
      )}
      {removing && (
        <DangerDialog
          open
          onOpenChange={(visible) => {
            if (!visible) remove(undefined);
          }}
          title={t(removing.length ? 'deleteSelected' : 'clearHistory')}
          description={
            removing.length
              ? t('past.delete', { amount: formatNumber(removing.length, locale) })
              : t('clearHistoryHint')
          }
          onConfirm={() => change(removing, null, !removing.length)}
        />
      )}
      {preview && (
        <Dialog
          open
          onOpenChange={(visible) => {
            if (!visible) setPreview(undefined);
          }}
        >
          <DialogPopup initialFocus={cancelRef}>
            <DialogHeader>
              <DialogTitle>{t(preview.request ? 'past.review' : 'past.draft')}</DialogTitle>
            </DialogHeader>
            <DialogPanel className="space-y-3">
              <div className="break-all rounded-sm border p-2 font-mono">
                {preview.item.method}{' '}
                {preview.request ? requestAddress(preview.request) : preview.item.url}
              </div>
              <p>
                {originalEnv === currentEnv
                  ? t('past.current', { now: currentEnv })
                  : t('past.environments', { before: originalEnv, now: currentEnv })}
              </p>
              <p className="text-muted-foreground">
                {t(preview.request ? 'past.redacted' : 'past.missing')}
              </p>
              {preview.request && <RequestDetails request={preview.request} />}
            </DialogPanel>
            <DialogFooter>
              <Button ref={cancelRef} variant="ghost" onClick={() => setPreview(undefined)}>
                {t('cancel')}
              </Button>
              <Button
                variant="outline"
                disabled={!canAdd}
                onClick={() =>
                  open(
                    preview.request ??
                      updateAddress(
                        { ...newRequest(), method: preview.item.method },
                        preview.item.url,
                      ),
                    'edit',
                  )
                }
              >
                {t('past.edit')}
              </Button>
              {preview.request && (
                <Button
                  disabled={!canAdd}
                  onClick={() => {
                    if (preview.request) open(preview.request, 'resend');
                  }}
                >
                  <Icon icon={Send} />
                  {t('send')}
                </Button>
              )}
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      )}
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

function RequestDetails({ request }: { request: ApiRequest }) {
  const { t } = useTranslation('api');
  const fields = (rows: ApiRequest['headers']) =>
    rows
      .filter((row) => row.enabled && row.key)
      .map((row) => row.key + ': ' + (row.sensitive ? t('masked') : row.value))
      .join('\n');
  const headers = fields(request.headers);
  const body = [request.body.text, request.body.variables, fields(request.body.fields)]
    .filter(Boolean)
    .join('\n');
  return (
    <div className="max-h-[32vh] overflow-auto">
      {headers && (
        <>
          <h4 className="font-medium">{t('requestHeaders')}</h4>
          <pre className="whitespace-pre-wrap break-all font-mono">{headers}</pre>
        </>
      )}
      {body && (
        <>
          <h4 className="font-medium">{t('body')}</h4>
          <pre className="whitespace-pre-wrap break-all font-mono">{body}</pre>
        </>
      )}
    </div>
  );
}
