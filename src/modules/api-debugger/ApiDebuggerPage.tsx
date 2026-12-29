import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { usePanelRef } from 'react-resizable-panels';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ClipboardPaste,
  ChevronDown,
  Columns2,
  Rows2,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Cookie,
  Play,
  Pencil,
  Ellipsis,
  Eye,
  FilePlus2,
  PanelLeft,
  Pin,
  Plus,
  RotateCcw,
  Save,
  Send,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { AnimatedIcon, Icon, StatusIcon } from '@/components/icons';
import { EmptyState } from '@/components/data-display';
import { ErrorState, LoadingState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { ResizablePanel, SplitPane, SplitPaneHandle } from '@/components/ui/resizable';
import {
  apiDebugger,
  type ApiExecution,
  type ApiHeader,
  type ApiRequest,
  type ApiTab,
  type ApiWorkspace,
} from '@/shared/ipc/apiDebugger';
import { reportLauncherLocateResult } from '@/shared/ipc/launcher';
import { Menu, MenuTrigger, MenuPopup, MenuItem, MenuSeparator } from '@/components/ui/menu';
import { SaveRequestDialog } from './SaveRequestDialog';
import { ApiSidebar } from './ApiSidebar';
import { CollectionRunner } from './CollectionRunner';
import { GrpcConfig, GrpcResponse } from './GrpcPanel';
import { CookieManager, NetworkOptions } from './NetworkOptions';
import { OAuthEditor } from './OAuthEditor';
import { RequestAssertions } from './RequestAssertions';
import { ApiSelect, AuthEditor, FieldEditor } from './RequestFields';
import { RequestBody } from './RequestBody';
import { RequestPreview, VariablePeek } from './RequestPreview';
import { VariableInput } from './VariableInput';
import { variableBindings, type ReferenceInfo } from './requestVariables';
import { HeaderTable, ResponseViewer } from './ResponseViewer';
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuPopup,
  ContextMenuItem,
} from '@/components/ui/context-menu';
import { toastManager } from '@/components/ui/toast';
import { AppError } from '@/shared/errors';
import { WebSocketPanel } from './WebSocketPanel';
import { readCurl, readImport, writeCurl, writeImport } from './interchange';
import {
  PROTOCOLS,
  protocolOf,
  requestLabel,
  METHODS,
  moveItem,
  newField,
  sensitiveKey,
  newRequest,
  requestAddress,
  updateAddress,
} from './requestModel';
import { makeExecution, useApiWorkspace } from './useApiWorkspace';
import { useApiFileDrop } from './useApiFileDrop';
import './workspace.css';

const HEADER_NAMES = [
  'Accept',
  'Authorization',
  'Cache-Control',
  'Content-Type',
  'Cookie',
  'If-None-Match',
  'Origin',
  'Referer',
  'User-Agent',
  'X-API-Key',
];
const SECTIONS = [
  'params',
  'headers',
  'body',
  'auth',
  'variables',
  'options',
  'assertions',
] as const;

function ImportDialog({ close, data }: { close: () => void; data: ApiWorkspace }) {
  const { t } = useTranslation('api');
  const [source, setSource] = useState('');
  const [bundle, setBundle] = useState<ReturnType<typeof readImport>>();
  const [error, setError] = useState<unknown>();
  const [duplicates, setDuplicates] = useState('skip');
  const [busy, setBusy] = useState(false);
  const change = useApiWorkspace((state) => state.change);
  const add = useApiWorkspace((state) => state.add);
  const preview = async (raw: string) => {
    setSource(raw);
    setError(undefined);
    setBundle(undefined);
    try {
      const isJsonOrCurl = /^\s*(?:\{|curl(?:\.exe)?\s)/i.test(raw);
      setBundle(readImport(isJsonOrCurl ? raw : await apiDebugger.openApiYaml(raw)));
    } catch (error) {
      setError(error);
    }
  };
  useApiFileDrop('[data-api-import-drop]', !busy, () => {
    void apiDebugger.droppedImport().then((content) => {
      if (content) preview(content);
    }, setError);
  });
  const read = async (clipboard: boolean) => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await (clipboard
        ? apiDebugger.clipboard(null)
        : apiDebugger.file(t('import'), null));
      if (result) await preview(result);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  };
  const commit = () => {
    if (!bundle) return;
    if (bundle.requests.length === 1 && !bundle.collections.length && !bundle.environments.length) {
      if (data.tabs.length >= 40) {
        setError(new AppError({ code: 'INVALID_ARGUMENT', messageKey: 'api:tabLimit' }));
        return;
      }
      add(bundle.requests[0]);
    } else {
      const signature = (request: ApiRequest) => `${request.method} ${request.url} ${request.name}`;
      const keys = new Set(data.saved.map((item) => signature(item.request)));
      const saved = bundle.requests
        .filter((request) => {
          const key = signature(request);
          const duplicate = keys.has(key);
          keys.add(key);
          return !duplicate || duplicates === 'keep';
        })
        .slice(0, 4000 - data.saved.length)
        .map((request) => ({
          id: crypto.randomUUID(),
          request,
          favorite: false,
          usedAt: Date.now(),
        }));
      change((old) => ({
        ...old,
        saved: [...old.saved, ...saved],
        collections: [...old.collections, ...bundle.collections].slice(0, 200),
        environments: [...old.environments, ...bundle.environments].slice(0, 200),
      }));
    }
    close();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup className="w-[min(92vw,44rem)] max-w-none">
        <DialogHeader>
          <DialogTitle>{t('import')}</DialogTitle>
        </DialogHeader>
        <DialogPanel className="grid gap-(--dt-space-inline)">
          <p className="text-muted-foreground">{t('importHint')}</p>
          <div className="flex flex-wrap gap-1">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void read(false)}>
              <Icon icon={ArrowUpFromLine} />
              {t('chooseFile')}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void read(true)}>
              <Icon icon={ClipboardPaste} />
              {t('fromClipboard')}
            </Button>
          </div>
          <Textarea
            data-api-import-drop
            rows={6}
            className="font-mono"
            value={source}
            aria-label={t('importContent')}
            onChange={(event) => {
              setSource(event.target.value);
              setBundle(undefined);
              setError(undefined);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              const file = event.dataTransfer.files[0];
              if (file && file.size <= 8_000_000) {
                event.preventDefault();
                void file.text().then(preview, setError);
              }
            }}
          />
          {error !== undefined && <ErrorState error={error} />}
          {bundle && (
            <>
              <p role="status">
                {t('importSummary', {
                  requests: bundle.requests.length,
                  collections: bundle.collections.length,
                  environments: bundle.environments.length,
                })}
              </p>
              {bundle.warnings && <p className="text-muted-foreground">{t('importWarnings')}</p>}
              <ul className="max-h-32 overflow-auto">
                {bundle.requests.slice(0, 30).map((request, index) => (
                  <li className="truncate font-mono" key={index}>
                    {request.method} {request.name || request.url}
                  </li>
                ))}
              </ul>
              <label className="flex items-center gap-2">
                {t('duplicates')}
                <ApiSelect
                  value={duplicates}
                  onChange={(event) => setDuplicates(event.target.value)}
                >
                  <option value="skip">{t('skip')}</option>
                  <option value="keep">{t('keep')}</option>
                </ApiSelect>
              </label>
            </>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" disabled={!source || busy} onClick={() => void preview(source)}>
            {t('previewImport')}
          </Button>
          <Button disabled={!bundle || busy} onClick={commit}>
            {t('import')}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function RequestTabs({ data }: { data: ApiWorkspace }) {
  const { t } = useTranslation('api');
  const change = useApiWorkspace((state) => state.change);
  const add = useApiWorkspace((state) => state.add);
  const close = useApiWorkspace((state) => state.close);
  const restore = useApiWorkspace((state) => state.restore);
  const operations = useApiWorkspace((state) => state.operations);
  const copyCurl = async (tab: ApiTab) => {
    try {
      await apiDebugger.clipboard(writeCurl(tab.request));
      toastManager.add({ type: 'success', title: t('copied') });
    } catch {
      toastManager.add({ type: 'error', title: t('copyCurlFailed') });
    }
  };
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [data.activeId]);
  const items = (tab: ApiTab, Item: typeof MenuItem | typeof ContextMenuItem) => (
    <>
      <Item
        onClick={() =>
          requestAnimationFrame(() => useApiWorkspace.setState({ saveDialogId: tab.id }))
        }
      >
        <Icon icon={Pencil} />
        {t('editDetails')}
      </Item>
      <Item
        onClick={() =>
          change((old) => ({
            ...old,
            tabs: old.tabs.map((item) =>
              item.id === tab.id ? { ...item, pinned: !item.pinned } : item,
            ),
          }))
        }
      >
        <Icon icon={Pin} />
        {t(tab.pinned ? 'unpin' : 'pin')}
      </Item>
      <Item disabled={data.tabs.length >= 40} onClick={() => add(tab.request)}>
        <Icon icon={Copy} />
        {t('duplicate')}
      </Item>
      <Item onClick={() => void copyCurl(tab)}>
        <Icon icon={Terminal} />
        {t('copyCurl')}
      </Item>
      <Item
        disabled={
          !data.tabs.some(
            (item) => item.id !== tab.id && !item.pinned && !operations[item.id]?.pending,
          )
        }
        onClick={() => close(tab.id, true)}
      >
        <Icon icon={X} />
        {t('closeOthers')}
      </Item>
    </>
  );
  return (
    <>
      <div className="api-tab-strip">
        <div ref={strip} className="api-tab-scroll" role="group" aria-label={t('requestTabs')}>
          {data.tabs.map((tab, index) => {
            const active = data.activeId === tab.id;
            const saved = data.saved.find((item) => item.id === tab.savedId);
            const dirty = saved
              ? JSON.stringify(saved.request) !== JSON.stringify(tab.request)
              : Boolean(tab.request.url || tab.request.name);
            const name = tab.request.name || tab.request.url || t('untitled');
            return (
              <ContextMenu key={tab.id}>
                <ContextMenuTrigger
                  data-active={active}
                  className="api-request-tab"
                  draggable
                  onDragStart={(event) =>
                    event.dataTransfer.setData('application/x-api-tab', tab.id)
                  }
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    const from = data.tabs.findIndex(
                      (item) => item.id === event.dataTransfer.getData('application/x-api-tab'),
                    );
                    if (from >= 0) {
                      event.preventDefault();
                      change((old) => ({ ...old, tabs: moveItem(old.tabs, from, index) }));
                    }
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={active}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => change((old) => ({ ...old, activeId: tab.id }))}
                    title={name}
                  >
                    {tab.pinned && <Icon icon={Pin} size="xs" />}
                    <span className="api-method" data-method={requestLabel(tab.request)}>
                      {requestLabel(tab.request)}
                    </span>
                    <span className="truncate">{name}</span>
                    {operations[tab.id]?.pending ? (
                      <StatusIcon status="running" size={14} />
                    ) : dirty ? (
                      <span
                        className="text-muted-foreground"
                        title={t('unsaved')}
                        aria-label={t('unsaved')}
                      >
                        ●
                      </span>
                    ) : null}
                  </button>
                  {active && (
                    <Menu>
                      <MenuTrigger
                        render={
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={t('requestActions')}
                            title={t('requestActions')}
                          />
                        }
                      >
                        <Icon icon={Ellipsis} />
                      </MenuTrigger>
                      <MenuPopup align="start">{items(tab, MenuItem)}</MenuPopup>
                    </Menu>
                  )}
                  {!tab.pinned && (
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      title={t('closeTab')}
                      aria-label={t('closeTab')}
                      disabled={operations[tab.id]?.pending}
                      onClick={() => close(tab.id)}
                    >
                      <Icon icon={X} />
                    </Button>
                  )}
                </ContextMenuTrigger>
                <ContextMenuPopup>{items(tab, ContextMenuItem)}</ContextMenuPopup>
              </ContextMenu>
            );
          })}
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          title={t('newRequest')}
          aria-label={t('newRequest')}
          disabled={data.tabs.length >= 40}
          onClick={() => add()}
        >
          <Icon icon={Plus} />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          title={t('restoreTab')}
          aria-label={t('restoreTab')}
          disabled={!data.closed.length || data.tabs.length >= 40}
          onClick={restore}
        >
          <Icon icon={RotateCcw} />
        </Button>
      </div>
    </>
  );
}

function RequestEditor({ tab, data }: { tab: ApiTab; data: ApiWorkspace }) {
  const { t } = useTranslation('api');
  const sectionId = useId();
  const selected = useApiWorkspace((state) => state.sections[tab.id]);
  const setSection = (value: string) =>
    useApiWorkspace.setState((state) => ({ sections: { ...state.sections, [tab.id]: value } }));
  const [address, setAddress] = useState<string | null>(null);
  const [preview, setPreview] = useState<ApiExecution>();
  const [headers, setHeaders] = useState<ApiHeader[]>();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<unknown>();
  const [urlSuggestions, setUrlSuggestions] = useState<string[]>([]);
  const request = tab.request;
  const protocol = protocolOf(request);
  const websocket = protocol === 'WebSocket';
  const sections = SECTIONS.filter((item) =>
    request.grpc
      ? item !== 'params' && item !== 'assertions'
      : !websocket || (item !== 'body' && item !== 'assertions'),
  );
  const section =
    sections.find((item) => item === selected) ??
    (!websocket && (request.grpc || request.body.kind !== 'none') ? 'body' : 'params');
  const operation = useApiWorkspace((state) => state.operations[tab.id]);
  const temporary = useApiWorkspace((state) => state.temporary[tab.id]);
  const edit = useApiWorkspace((state) => state.edit);
  const patch = (value: Partial<ApiRequest>) => {
    setHeaders(undefined);
    edit(tab.id, { ...request, ...value });
  };
  const execution = makeExecution(useApiWorkspace.getState(), tab.id);
  const variables = variableBindings(execution);
  const variableKeys = [...variables.keys()];
  const secrets = variableKeys.filter((key) => variables.get(key)?.row.sensitive);
  const previewable = !websocket && !request.grpc;
  const editVariable = (name: string, { binding, masked }: ReferenceInfo) => {
    const scope = binding?.scope === 'temporary' ? 'temporary' : 'request';
    const local = binding?.scope === 'temporary' || binding?.scope === 'request';
    const index = local ? binding.index : request.variables.length;
    if (!local) {
      if (request.variables.length >= 128) return;
      const auth = request.auth.kind === 'inherit' ? execution?.collection?.auth : request.auth;
      const sensitive = masked || auth?.reference.slice(2, -2).trim() === name;
      patch({ variables: [...request.variables, { ...newField(name), sensitive }] });
    }
    setPreview(undefined);
    setSection('variables');
    requestAnimationFrame(() => {
      const cell = document
        .getElementById(sectionId + '-' + scope)
        ?.querySelector<HTMLElement>(`[data-row="${index}"] [data-column="value"]`);
      cell?.focus();
    });
  };

  const historyVersion = useApiWorkspace((state) => state.historyVersion);
  useEffect(() => {
    let live = true;
    void apiDebugger.history({ url: '', method: '', status: '', environment: '', offset: 0 }).then(
      ({ items }) => {
        if (live) setUrlSuggestions([...new Set(items.map((item) => item.url))]);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [historyVersion]);
  return (
    <section
      className="api-editor flex h-full min-h-0 flex-col overflow-auto bg-(--dt-surface-base)"
      aria-label={t('request')}
    >
      <div className="api-request-line">
        <div className="api-address">
          <div className="api-method-control" data-method={requestLabel(request)}>
            {!websocket && !request.grpc && (
              <Input
                unstyled
                value={request.method}
                aria-label={t('method')}
                onChange={(event) => patch({ method: event.target.value })}
                onFocus={(event) => event.target.select()}
                spellCheck={false}
              />
            )}
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 px-1"
                    disabled={operation?.pending}
                    aria-label={t('methodProtocol')}
                    title={t('methodProtocol')}
                  />
                }
              >
                {protocol !== 'HTTP' && <span className="api-method">{protocol}</span>}
                <Icon icon={ChevronDown} />
              </MenuTrigger>
              <MenuPopup align="start">
                {!websocket && !request.grpc && (
                  <>
                    {METHODS.map((method) => (
                      <MenuItem key={method} onClick={() => patch({ method })}>
                        <span className="api-method" data-method={method}>
                          {method}
                        </span>
                        {request.method === method && <Icon icon={Check} className="ms-auto" />}
                      </MenuItem>
                    ))}
                    <MenuSeparator />
                  </>
                )}
                {PROTOCOLS.map((value) => (
                  <MenuItem
                    key={value}
                    onClick={() => {
                      setError(undefined);
                      setHeaders(undefined);
                      setAddress(null);
                      useApiWorkspace.getState().selectProtocol(tab.id, value);
                    }}
                  >
                    {value}
                    {protocol === value && <Icon icon={Check} className="ms-auto" />}
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
          </div>
          <VariableInput
            keys={variableKeys}
            id="api-debugger-url"
            value={address ?? requestAddress(request)}
            unstyled
            className="api-url min-w-0 flex-1 font-mono"
            spellCheck={false}
            aria-label={t('url')}
            placeholder={
              websocket
                ? 'wss://example.com'
                : request.grpc
                  ? 'https://localhost:50051'
                  : t('urlHint')
            }
            list={`${sectionId}-urls`}
            aria-invalid={error !== undefined}
            onBlur={() => setAddress(null)}
            autoComplete="off"
            onValue={(value) => {
              setError(undefined);
              setHeaders(undefined);
              setAddress(value);
              const next = updateAddress(request, value);
              if (websocket && /^https?:\/\//i.test(next.url)) next.websocket = false;
              edit(tab.id, next);
            }}
            onPaste={(event) => {
              const raw = event.clipboardData.getData('text');
              if (!/^\s*curl(?:\.exe)?\s/i.test(raw)) return;
              event.preventDefault();
              try {
                setAddress(null);
                setError(undefined);
                if (data.tabs.length >= 40)
                  throw new AppError({ code: 'INVALID_ARGUMENT', messageKey: 'api:tabLimit' });
                useApiWorkspace.getState().add(readCurl(raw.trim()));
              } catch (error) {
                setError(error);
              }
            }}
          />
          <datalist id={`${sectionId}-urls`}>
            {[
              ...new Set([
                ...urlSuggestions,
                ...data.saved.map((item) => item.request.url),
                ...variableKeys.map((key) => `{{${key}}}`),
              ]),
            ].map((url) => (
              <option key={url} value={url} />
            ))}
          </datalist>
          {execution && (address ?? requestAddress(request)).includes('{{') && (
            <VariablePeek execution={execution} editVariable={editVariable} />
          )}
          {previewable && (
            <Button
              variant="ghost"
              size="icon-xs"
              className="my-auto me-1"
              aria-label={t('preflight.title')}
              title={t('preflight.title')}
              disabled={!request.url.trim()}
              onClick={() => setPreview(execution)}
            >
              <Icon icon={Eye} />
            </Button>
          )}
        </div>
        {websocket ? (
          <Button
            className="api-send"
            disabled={!request.url.trim()}
            onClick={() => document.getElementById('api-ws-toggle')?.click()}
          >
            <AnimatedIcon icon={Send} trigger="hover" />
            WebSocket
          </Button>
        ) : (
          <Button
            disabled={
              !operation?.pending &&
              (!request.url.trim() || (request.grpc ? !request.grpcMethod : !request.method.trim()))
            }
            className={operation?.pending ? undefined : 'api-send'}
            variant={operation?.pending ? 'secondary' : 'default'}
            onClick={() => {
              const state = useApiWorkspace.getState();
              void (operation?.pending ? state.cancel(tab.id) : state.send(tab.id));
            }}
          >
            <AnimatedIcon icon={operation?.pending ? Square : Send} trigger="hover" />
            {t(operation?.pending ? 'cancel' : 'send')}
          </Button>
        )}
        <Button
          variant="outline"
          title={t('save')}
          aria-label={t('save')}
          onClick={() => void useApiWorkspace.getState().save()}
        >
          <Icon icon={Save} />
          <span className="api-save-label">{t('saveShort')}</span>
        </Button>
      </div>
      <Tabs value={section} onValueChange={setSection} className="min-h-0 flex-1 gap-0">
        <TabsList variant="underline" size="sm" className="w-full justify-start overflow-x-auto">
          {sections.map((item) => (
            <TabsTab value={item} key={item} className="grow-0">
              {t(item === 'headers' ? 'requestHeaders' : item === 'body' ? 'requestBody' : item)}
              {item === 'params' && request.query.length > 0 && (
                <span className="api-count">{request.query.length}</span>
              )}
              {item === 'headers' && request.headers.length > 0 && (
                <span className="api-count">{request.headers.length}</span>
              )}
              {item === 'body' && request.body.kind !== 'none' && (
                <span className="api-count">{t(`bodyKind.${request.body.kind}`)}</span>
              )}
            </TabsTab>
          ))}
        </TabsList>
        <div className="min-h-0 flex-1 space-y-(--dt-space-inline) overflow-auto p-(--dt-space-panel)">
          {error !== undefined && <ErrorState error={error} />}
          {section === 'params' && (
            <FieldEditor
              rows={request.query}
              title={t('queryParams')}
              suggestions={variableKeys}
              onChange={(query) => patch({ query })}
            />
          )}
          {section === 'headers' && (
            <>
              <FieldEditor
                rows={request.headers}
                title={t('requestHeaders')}
                suggestions={variableKeys}
                keySuggestions={HEADER_NAMES}
                onChange={(headers) => patch({ headers })}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!request.url}
                loading={checking}
                onClick={() => {
                  const execution = makeExecution(useApiWorkspace.getState(), tab.id);
                  if (!execution) return;
                  if (previewable) return setPreview(execution);
                  setChecking(true);
                  setError(undefined);
                  void apiDebugger
                    .preview(execution)
                    .then((result) => setHeaders(result.headers), setError)
                    .finally(() => setChecking(false));
                }}
              >
                {t('finalHeaders')}
              </Button>
              {headers && <HeaderTable headers={headers} />}
            </>
          )}
          {section === 'body' && (
            <>
              {request.grpc && <GrpcConfig request={request} change={patch} />}
              <RequestBody
                tabId={tab.id}
                body={request.body}
                suggestions={variableKeys}
                grpc={request.grpc}
                change={(body) => {
                  if (body.kind === 'graphql' && request.body.kind !== 'graphql') {
                    setHeaders(undefined);
                    useApiWorkspace.getState().selectProtocol(tab.id, 'GraphQL');
                  } else if (protocol === 'GraphQL' && body.kind !== 'graphql') {
                    setHeaders(undefined);
                    const store = useApiWorkspace.getState();
                    if (store.operations[tab.id]?.pending) return;
                    store.selectProtocol(tab.id, 'HTTP');
                    const restored = useApiWorkspace
                      .getState()
                      .data?.tabs.find((item) => item.id === tab.id)?.request;
                    if (restored)
                      store.edit(tab.id, {
                        ...restored,
                        body: { ...restored.body, kind: body.kind },
                      });
                    setSection('body');
                  } else patch({ body });
                }}
              />
            </>
          )}
          {section === 'assertions' && <RequestAssertions request={request} change={patch} />}
          {section === 'auth' && (
            <>
              <AuthEditor
                auth={request.auth}
                suggestions={secrets}
                onChange={(auth) => patch({ auth })}
              />
              {request.auth.kind === 'oauth' && (
                <OAuthEditor
                  id={tab.id}
                  request={request}
                  change={(oauth) => patch({ auth: { ...request.auth, oauth } })}
                />
              )}
            </>
          )}
          {section === 'variables' && (
            <>
              <p className="text-muted-foreground">{t('precedence')}</p>
              <FieldEditor
                id={sectionId + '-request'}
                title={t('scope.request')}
                variables
                rows={request.variables}
                onChange={(variables) => patch({ variables })}
                suggestions={variableKeys}
              />
              <FieldEditor
                id={sectionId + '-temporary'}
                title={t('scope.temporary')}
                variables
                rows={temporary ?? []}
                onChange={(rows) =>
                  useApiWorkspace.setState((state) => ({
                    temporary: { ...state.temporary, [tab.id]: rows },
                  }))
                }
                suggestions={variableKeys}
              />
              <dl className="space-y-1 border-t pt-2">
                {[...variables].map(([key, { scope, row }]) => (
                  <div key={key} className="grid grid-cols-[1fr_1fr_1fr] gap-2">
                    <dt className="truncate font-mono">{key}</dt>
                    <dd className="text-muted-foreground">{t(`scope.${scope}`)}</dd>
                    <dd className="truncate font-mono">
                      {row.sensitive || sensitiveKey(key) ? t('masked') : row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {section === 'options' && (
            <>
              <div className="grid max-w-xl gap-3 sm:grid-cols-2">
                <label className="grid gap-1">
                  {t('timeout')}
                  <Input
                    data-api-fix="timeout"
                    type="number"
                    min={100}
                    max={3_600_000}
                    value={request.timeoutMs}
                    onChange={(event) =>
                      patch({
                        timeoutMs: Math.max(0, Math.min(3_600_000, Number(event.target.value))),
                      })
                    }
                  />
                </label>
                <label className="grid gap-1">
                  {t('redirects')}
                  <Input
                    data-api-fix="redirects"
                    type="number"
                    min={0}
                    max={10}
                    value={request.redirects}
                    onChange={(event) =>
                      patch({ redirects: Math.max(0, Math.min(10, Number(event.target.value))) })
                    }
                  />
                </label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => useApiWorkspace.setState({ saveDialogId: tab.id })}
                >
                  <Icon icon={Pencil} />
                  {t('editDetails')}
                </Button>
              </div>
              {!websocket && !request.grpc && (
                <NetworkOptions
                  value={request.network}
                  onChange={(network) => patch({ network })}
                />
              )}
            </>
          )}
        </div>
      </Tabs>
      {preview && (
        <RequestPreview
          execution={preview}
          close={() => setPreview(undefined)}
          editVariable={editVariable}
        />
      )}
    </section>
  );
}

export function ApiDebuggerPage() {
  const { t } = useTranslation(['api', 'navigation']);
  const [route, setRoute] = useSearchParams();
  const [wide, setWide] = useState(false);
  const measurePanels = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const measure = () => setWide(node.clientWidth >= 720);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const requestPanel = usePanelRef();
  const responsePanel = usePanelRef();
  const [editorExpanded, setEditorExpanded] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [importing, setImporting] = useState(false);
  const [cookieManager, setCookieManager] = useState(false);
  const [runnerOpen, setRunnerOpen] = useState(false);
  const saveDialogId = useApiWorkspace((state) => state.saveDialogId);
  const [sidebar, setSidebar] = useState(() => window.matchMedia('(min-width: 60rem)').matches);
  const [fileError, setFileError] = useState<unknown>();
  const data = useApiWorkspace((state) => state.data);
  const error = useApiWorkspace((state) => state.error);
  const pending = useApiWorkspace((state) => state.persistPending);
  const operations = useApiWorkspace((state) => state.operations);
  const active = data?.tabs.find((tab) => tab.id === data.activeId);
  const activeOperation = active ? operations[active.id]?.id : undefined;
  useEffect(() => {
    if (activeOperation && responsePanel.current?.isCollapsed()) responsePanel.current.expand();
  }, [activeOperation, responsePanel]);
  const saving = data?.tabs.find((item) => item.id === saveDialogId);
  const incoming = useRef('');
  useEffect(() => {
    void useApiWorkspace.getState().initialize();
    return () => {
      if (useApiWorkspace.getState().persistPending) void useApiWorkspace.getState().flush();
    };
  }, []);
  useEffect(() => {
    if (requestPanel.current?.isCollapsed()) requestPanel.current.expand();
    if (responsePanel.current?.isCollapsed()) responsePanel.current.expand();
  }, [active?.id, requestPanel, responsePanel]);
  const seed = route.get('localPort');
  const savedTarget = route.get('request');
  const collectionTarget = route.get('collection');
  const lrTarget = route.get('_lr');
  const openedTarget = useRef<string | null>(null);
  const confirmedLrRef = useRef<string | null>(null);
  const [libraryFocus, setLibraryFocus] = useState({ id: '', revision: 0 });
  useEffect(() => {
    if (!savedTarget) openedTarget.current = null;
    if (!data || (!savedTarget && !collectionTarget && !lrTarget)) return;
    const confirmOnce = (ok: boolean, reason?: 'notFound' | 'invalid') => {
      if (!lrTarget || confirmedLrRef.current === lrTarget) return;
      confirmedLrRef.current = lrTarget;
      reportLauncherLocateResult(lrTarget, ok, reason);
    };
    if (!savedTarget && !collectionTarget) {
      confirmOnce(true);
      setRoute({}, { replace: true });
      return;
    }
    // Opening a saved request synchronously updates the store before the router clears the query.
    if (savedTarget && openedTarget.current === savedTarget) return;
    openedTarget.current = savedTarget;
    let expandCollectionId = collectionTarget || '';
    if (savedTarget) {
      const item = data.saved.find((entry) => entry.id === savedTarget);
      if (item) {
        if (data.tabs.length >= 40 && !data.tabs.some((tab) => tab.savedId === item.id)) {
          toastManager.add({ type: 'error', title: t('tabLimit') });
          confirmOnce(false, 'invalid');
          setRoute({}, { replace: true });
          return;
        }
        useApiWorkspace.getState().add(item.request, item.id);
        if (!expandCollectionId && item.request.collectionId) {
          expandCollectionId = item.request.collectionId;
        }
        confirmOnce(true);
      } else {
        confirmOnce(false, 'notFound');
      }
    } else if (collectionTarget) {
      const colExists = data.collections.some((c) => c.id === collectionTarget);
      confirmOnce(colExists, colExists ? undefined : 'notFound');
    }
    if (expandCollectionId) {
      const frame = requestAnimationFrame(() => {
        setSidebar(true);
        setLibraryFocus((old) => ({ id: expandCollectionId, revision: old.revision + 1 }));
        setRoute({}, { replace: true });
      });
      return () => cancelAnimationFrame(frame);
    }
    setRoute({}, { replace: true });
  }, [data, savedTarget, collectionTarget, lrTarget, setRoute, t]);
  const seedHost = route.get('host');
  const seedScheme = route.get('scheme');
  useEffect(() => {
    if (!data || !seed) {
      incoming.current = '';
      return;
    }
    if (incoming.current === seed) return;
    const port = Number(seed);
    if (!Number.isInteger(port) || port < 1 || port > 65_535) return;
    incoming.current = seed;
    const host =
      seedHost && /^(?:[a-z\d.-]+|\[[0-9a-f:]+\])$/i.test(seedHost) ? seedHost : '127.0.0.1';
    useApiWorkspace.getState().add({
      ...newRequest(),
      url: `${seedScheme === 'https' ? 'https' : 'http'}://${host}:${port}/`,
    });
    setRoute({}, { replace: true });
  }, [data, seed, seedHost, seedScheme, setRoute]);
  const activeOps = useMemo(
    () => Object.values(operations).filter((operation) => operation.pending).length,
    [operations],
  );
  if (!data)
    return (
      <div className="p-(--dt-space-panel)">
        {error ? (
          <ErrorState error={error} onRetry={() => void useApiWorkspace.getState().initialize()} />
        ) : (
          <LoadingState />
        )}
      </div>
    );
  const update = useApiWorkspace.getState().change;
  const horizontal = wide && data.sideBySide;
  const sizeKey = horizontal ? 'requestWidth' : 'requestSize';
  const requestSize = data[sizeKey];
  const main = (
    <div className="size-full min-w-0" ref={measurePanels}>
      <SplitPane
        key={sizeKey}
        orientation={horizontal ? 'horizontal' : 'vertical'}
        defaultLayout={{ request: requestSize, response: 100 - requestSize }}
        onLayoutChanged={({ request, response }) => {
          if (request && response && Math.abs(request - requestSize) > 0.1)
            update((old) => ({ ...old, [sizeKey]: request }));
        }}
      >
        <ResizablePanel
          id="request"
          panelRef={requestPanel}
          collapsible={
            !active || (!active.request.grpc && protocolOf(active.request) !== 'WebSocket')
          }
          onResize={({ asPercentage }) => setExpanded(asPercentage === 0)}
          minSize={horizontal ? 310 : '24%'}
          defaultSize={`${requestSize}%`}
        >
          {active ? (
            <RequestEditor key={active.id} tab={active} data={data} />
          ) : (
            <div className="grid h-full place-content-center">
              <EmptyState
                icon={<Icon icon={FilePlus2} />}
                title={t('noRequest')}
                description={t('noRequestHint')}
              />
              <Button size="sm" onClick={() => useApiWorkspace.getState().add()}>
                {t('newRequest')}
              </Button>
            </div>
          )}
        </ResizablePanel>
        <SplitPaneHandle />
        <ResizablePanel
          id="response"
          minSize={horizontal ? 310 : '24%'}
          collapsible
          panelRef={responsePanel}
          onResize={({ asPercentage }) => setEditorExpanded(asPercentage === 0)}
        >
          {active?.request.grpc ? (
            <GrpcResponse
              key={active.id}
              operation={operations[active.id]}
              cancel={() => void useApiWorkspace.getState().cancel(active.id)}
            />
          ) : active && protocolOf(active.request) === 'WebSocket' ? (
            <WebSocketPanel
              key={active.id}
              id={active.id}
              canConnect={Boolean(active.request.url.trim())}
            />
          ) : (
            <ResponseViewer
              tabId={active?.id ?? ''}
              expanded={expanded}
              toggleExpanded={() => {
                const panel = requestPanel.current;
                if (panel?.isCollapsed()) panel.expand();
                else panel?.collapse();
              }}
              key={active?.id}
              operation={active ? operations[active.id] : undefined}
              streaming={Boolean(active && operations[active.id]?.streaming)}
              onCancel={() => {
                if (active) void useApiWorkspace.getState().cancel(active.id);
              }}
            />
          )}
        </ResizablePanel>
      </SplitPane>
    </div>
  );
  return (
    <section className="api-workspace" aria-label={t('navigation:routes.api')}>
      <header className="api-workspace-header">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            size="icon-sm"
            variant="ghost"
            title={t('library')}
            aria-label={t('library')}
            aria-pressed={sidebar}
            onClick={() => setSidebar(!sidebar)}
          >
            <Icon icon={PanelLeft} />
          </Button>
        </div>
        <RequestTabs data={data} />
        <div className="api-tools">
          {wide && (
            <Button
              variant="ghost"
              size="icon-sm"
              title={t(data.sideBySide ? 'verticalSplit' : 'horizontalSplit')}
              aria-label={t(data.sideBySide ? 'verticalSplit' : 'horizontalSplit')}
              onClick={() => update((old) => ({ ...old, sideBySide: !old.sideBySide }))}
            >
              <Icon icon={data.sideBySide ? Rows2 : Columns2} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            title={t(editorExpanded ? 'restoreSplit' : 'expandEditor')}
            aria-label={t(editorExpanded ? 'restoreSplit' : 'expandEditor')}
            onClick={() => {
              const panel = responsePanel.current;
              if (panel?.isCollapsed()) panel.expand();
              else panel?.collapse();
            }}
          >
            <Icon icon={editorExpanded ? Minimize2 : Maximize2} />
          </Button>
          <ApiSelect
            className="max-w-40"
            value={data.environmentId}
            aria-label={t('environment')}
            onChange={(event) => update((old) => ({ ...old, environmentId: event.target.value }))}
          >
            <option value="">{t('noEnvironment')}</option>
            {data.environments.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </ApiSelect>
          <Menu>
            <MenuTrigger
              render={
                <Button size="icon-sm" variant="ghost" aria-label={t('tools')} title={t('tools')} />
              }
            >
              <Icon icon={Ellipsis} />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem
                onClick={() => {
                  requestPanel.current?.resize('50%');
                }}
              >
                <Icon icon={horizontal ? Columns2 : Rows2} />
                {t('balance')}
              </MenuItem>
              <MenuItem onClick={() => setImporting(true)}>
                <Icon icon={ArrowUpFromLine} />
                {t('import')}
              </MenuItem>
              <MenuItem onClick={() => setCookieManager(true)}>
                <Icon icon={Cookie} />
                {t('cookies')}
              </MenuItem>
              <MenuItem onClick={() => setRunnerOpen(true)}>
                <Icon icon={Play} />
                {t('runner')}
              </MenuItem>
              <MenuItem
                disabled={
                  !data.saved.length && !data.collections.length && !data.environments.length
                }
                onClick={() => {
                  setFileError(undefined);
                  void apiDebugger
                    .file(
                      t('export'),
                      writeImport(
                        data.collections,
                        data.saved.map((item) => item.request),
                        data.environments,
                      ),
                    )
                    .catch(setFileError);
                }}
              >
                <Icon icon={ArrowDownToLine} />
                {t('export')}
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </header>
      {(error || fileError !== undefined) && (
        <ErrorState
          error={error ?? fileError}
          onRetry={error ? () => void useApiWorkspace.getState().flush() : undefined}
        />
      )}
      {saving && <SaveRequestDialog key={saving.id} tab={saving} data={data} />}
      <div className="min-h-0 flex-1">
        {sidebar ? (
          <SplitPane
            orientation="horizontal"
            defaultLayout={{ library: data.sidebarSize, workspace: 100 - data.sidebarSize }}
            onLayoutChanged={(layout) => {
              if (layout.library !== undefined && Math.abs(layout.library - data.sidebarSize) > 0.1)
                update((old) => ({ ...old, sidebarSize: layout.library! }));
            }}
          >
            <ResizablePanel
              id="library"
              minSize="12rem"
              maxSize="45%"
              defaultSize={`${data.sidebarSize}%`}
            >
              <ApiSidebar
                key={libraryFocus.revision}
                data={data}
                collectionTarget={libraryFocus.id}
              />
            </ResizablePanel>
            <SplitPaneHandle />
            <ResizablePanel id="workspace">{main}</ResizablePanel>
          </SplitPane>
        ) : (
          main
        )}
      </div>
      <footer className="api-workspace-footer">
        <span role="status">
          {error ? t('saveFailed') : pending ? t('persisting') : t('savedLocally')}
        </span>
        <span>
          {activeOps > 0 ? t('activeRequests', { count: activeOps }) : t('localWorkspace')}
        </span>
      </footer>
      {importing && <ImportDialog data={data} close={() => setImporting(false)} />}
      {cookieManager && (
        <CookieManager suggestedUrl={active?.request.url} close={() => setCookieManager(false)} />
      )}
      {runnerOpen && <CollectionRunner data={data} close={() => setRunnerOpen(false)} />}
    </section>
  );
}
