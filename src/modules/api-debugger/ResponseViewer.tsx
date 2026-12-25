import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { navigateToModule } from '@/app/navigation';
import {
  ArrowDownToLine,
  ChevronRight,
  Copy,
  Radio,
  Search,
  Send,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { EmptyState } from '@/components/data-display';
import { ErrorState, LoadingState } from '@/components/feedback';
import { Icon, StatusIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import {
  formatDateTime,
  formatFileSize,
  formatNumber,
  formatRequestDuration,
} from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { apiDebugger, type ApiHeader, type ApiResponse } from '@/shared/ipc/apiDebugger';
import { useApiWorkspace, type Operation, type ResponseMode } from './useApiWorkspace';
import { CHUNK, decode, decodePage, readCompleteText } from './responseText';
import { ResponseSearch, type ResponseMatch } from './ResponseSearch';
import { ResponseComparison } from './ResponseComparison';
import { AssertionResults } from './RequestAssertions';
import { useApiCopy } from './useApiCopy';
import { JsonExplorer } from './JsonExplorer';

const CodeEditor = lazy(() =>
  import('@/components/editors/CodeEditor').then((mod) => ({ default: mod.CodeEditor })),
);
const COMPLETE_TEXT_LIMIT = 8 * 1024 * 1024;
const IMAGE = /^image\/(?:png|jpeg|gif|webp|bmp|avif)$/i;

function formatXml(raw: string): string {
  if (/<!doctype/i.test(raw)) return raw;
  const document = new DOMParser().parseFromString(raw, 'application/xml');
  if (document.querySelector('parsererror')) return raw;
  const visit = (element: Element, depth: number, inheritedSpace: boolean) => {
    const space = element.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'space');
    const preserve = space === 'preserve' || (space !== 'default' && inheritedSpace);
    if (depth > 64 || preserve || !element.children.length) return;
    const nodes = [...element.childNodes];
    if (
      nodes.some(
        (node) =>
          node.nodeType === Node.CDATA_SECTION_NODE ||
          (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()),
      )
    )
      return;
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE) node.remove();
      else {
        node.before(document.createTextNode('\n' + '  '.repeat(depth + 1)));
        if (node instanceof Element) visit(node, depth + 1, preserve);
      }
    }
    element.append(document.createTextNode('\n' + '  '.repeat(depth)));
  };
  visit(document.documentElement, 0, false);
  return new XMLSerializer().serializeToString(document);
}

export function HeaderTable({ headers }: { headers: ApiHeader[] }) {
  const { t } = useTranslation('api');
  return (
    <table className="w-full table-fixed text-left text-(--dt-font-size-caption)">
      <thead>
        <tr className="border-b">
          <th className="w-1/3 py-2">{t('key')}</th>
          <th>{t('value')}</th>
          <th className="w-28">{t('source')}</th>
        </tr>
      </thead>
      <tbody>
        {headers.map((header, index) => (
          <tr key={index} className="border-b border-border/60">
            <td className="break-all py-2 pr-2 font-mono">{header.name}</td>
            <td className="break-all pr-2 font-mono">
              {header.masked ? t('masked') : header.value}
            </td>
            <td className="text-muted-foreground">
              {t(header.generated ? 'generated' : 'provided')}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const PREVIEW_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'UL',
  'OL',
  'LI',
  'B',
  'STRONG',
  'I',
  'EM',
  'CODE',
  'PRE',
  'BR',
  'HR',
  'BLOCKQUOTE',
  'SPAN',
  'TABLE',
  'TR',
  'TH',
  'TD',
  'TBODY',
  'THEAD',
]);
function offlineHtml(raw: string): string {
  const template = document.createElement('template');
  template.innerHTML = raw;
  const result = document.createElement('div');
  const copy = (child: Node, parent: HTMLElement, depth: number) => {
    if (depth > 48) return;
    if (child.nodeType === Node.TEXT_NODE) {
      parent.append(document.createTextNode(child.textContent ?? ''));
      return;
    }
    if (
      !(child instanceof HTMLElement) ||
      ['SCRIPT', 'STYLE', 'IFRAME', 'FORM', 'NOSCRIPT'].includes(child.tagName)
    )
      return;
    const allowed = PREVIEW_TAGS.has(child.tagName);
    const target = allowed ? document.createElement(child.tagName) : parent;
    if (allowed) parent.append(target);
    child.childNodes.forEach((node) => copy(node, target, depth + 1));
  };
  template.content.childNodes.forEach((child) => copy(child, result, 0));
  return (
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'">' +
    result.innerHTML
  );
}

function hexText(bytes: Uint8Array, offset: number): string {
  const lines = [];
  for (let i = 0; i < Math.min(bytes.length, 16 * 1024); i += 16) {
    const row = bytes.subarray(i, i + 16);
    const hex = Array.from(row, (b) => b.toString(16).padStart(2, '0')).join(' ');
    const ascii = Array.from(row, (b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join(
      '',
    );
    lines.push(`${(offset + i).toString(16).padStart(8, '0')}  ${hex.padEnd(47)}  ${ascii}`);
  }
  return lines.join('\n');
}

function ResponseBody({ info, tabId }: { info: ApiResponse; tabId: string }) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const view = useApiWorkspace((state) => state.sessions[tabId]?.viewer);
  const mode =
    view?.mode === 'tree' && info.bytes > COMPLETE_TEXT_LIMIT ? 'pretty' : (view?.mode ?? 'pretty');
  const offset = view?.responseId === info.id ? view.offset : 0;
  const updateView = (next: ResponseMode, position: number) =>
    useApiWorkspace.getState().updateSession(tabId, {
      viewer: { mode: next, offset: position, responseId: info.id },
    });
  const setOffset = (position: number) => updateView(mode, position);
  const [findRequest, find] = useState(0);
  const [jsonSource, setJsonSource] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{
    key: string;
    text: string;
    data: string;
    hex: string;
    bytes: Uint8Array;
  }>();
  const [searching, setSearching] = useState(false);
  const [match, setMatch] = useState<ResponseMatch>();
  const findButton = useRef<HTMLButtonElement>(null);
  const [pretty, setPretty] = useState('');
  const [error, setError] = useState<unknown>();
  const clipboard = useApiCopy();
  const size = mode === 'hex' ? 16 * 1024 : CHUNK;
  const page = Math.floor(offset / size);
  const start = page * size;
  const prefix = mode === 'hex' ? 0 : Math.min(start, 3);
  const pagedText = info.bytes > CHUNK && (mode === 'raw' || mode === 'pretty');
  const hit = pagedText && match && Math.floor(match.offset / size) === page ? match : undefined;
  // A match straddling a boundary should be visible in full on its starting page.
  const length = hit
    ? Math.max(size, hit.offset - start + new TextEncoder().encode(hit.query).length)
    : size;
  const key = [start, prefix, length].join('/');
  const body = loaded?.key === key ? loaded : undefined;
  const revealMatch = useMemo(() => {
    if (!hit || !body) return;
    const before = decodePage(body.bytes.subarray(0, prefix + hit.offset - start), prefix, true);
    return { offset: before.replace(/\r\n/g, '\n').length, length: hit.query.length };
  }, [body, hit, prefix, start]);
  const mime = info.contentType.split(';')[0]?.trim() ?? '';
  const largeTree = mode === 'tree' && info.bytes > CHUNK && info.bytes <= COMPLETE_TEXT_LIMIT;
  const xml = mode === 'pretty' && /(?:\/|\+)xml$/i.test(mime) && !pagedText;
  const xmlText = xml && body ? formatXml(body.text) : undefined;
  useEffect(() => {
    if (!largeTree || jsonSource !== null) return;
    let closed = false;
    void readCompleteText(info, () => closed).then(
      (text) => {
        if (!closed) setJsonSource(text);
      },
      (error: unknown) => {
        if (!closed) setError(error);
      },
    );
    return () => {
      closed = true;
    };
  }, [info, jsonSource, largeTree]);
  useEffect(() => {
    let closed = false;
    void apiDebugger.read(info.id, start - prefix, length + prefix).then(
      (data) => {
        if (closed) return;
        const bytes = decode(data);
        setLoaded({
          key,
          bytes,
          text: decodePage(bytes, prefix, start + length >= info.bytes),
          data,
          hex: size === CHUNK ? '' : hexText(bytes, start),
        });
        setError(undefined);
      },
      (error: unknown) => {
        if (!closed) setError(error);
      },
    );
    return () => {
      closed = true;
    };
  }, [info.id, info.bytes, start, size, prefix, length, key]);
  const copyPage = () => {
    if (!body) return;
    if (mode === 'hex') return clipboard.copy(body.hex);
    if (largeTree && jsonSource !== null) return clipboard.copy(jsonSource);
    if (mode === 'pretty' && !pagedText) return clipboard.copy(xmlText ?? (pretty || body.text));
    // The extra bytes shown for a cross-page search result belong to the next page.
    clipboard.copy(
      length > size ? decodePage(body.bytes.subarray(0, prefix + size), prefix, false) : body.text,
    );
  };
  const copyAll = async () => {
    try {
      if (info.bytes <= COMPLETE_TEXT_LIMIT) clipboard.copy(await readCompleteText(info));
    } catch (error) {
      setError(error);
    }
  };
  return (
    <div
      className="api-response-body flex h-full min-h-0 flex-col gap-2"
      data-api-paged-response={pagedText || undefined}
    >
      <div className="api-response-actions">
        <Tabs
          className="api-response-modes"
          value={mode}
          onValueChange={(value) => {
            const next = value as ResponseMode;
            const keepSearch = pagedText && (next === 'raw' || next === 'pretty');
            if (!keepSearch) {
              setSearching(false);
              setMatch(undefined);
            }
            updateView(next, next === 'tree' || next === 'preview' ? 0 : offset);
          }}
        >
          <TabsList
            size="sm"
            className="max-w-full overflow-x-auto justify-start"
            aria-label={t('displayMode')}
          >
            {(['pretty', 'raw', 'preview', 'tree', 'hex'] as const).map((value) => (
              <TabsTab
                className="px-2"
                key={value}
                value={value}
                disabled={value === 'tree' && info.bytes > COMPLETE_TEXT_LIMIT}
              >
                {t(`display.${value}`)}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
        <Button
          ref={findButton}
          data-api-response-find
          size="icon-xs"
          variant="ghost"
          title={t('searchResponse')}
          aria-label={t('searchResponse')}
          disabled={mode === 'preview'}
          onClick={() => {
            if (pagedText && !searching) setSearching(true);
            else if (mode === 'tree' || pagedText)
              document.getElementById('api-response-search')?.focus();
            else find((count) => count + 1);
          }}
        >
          <Icon icon={Search} />
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabled={!body || (largeTree && jsonSource === null)}
          onClick={copyPage}
        >
          <Icon icon={Copy} />
          {t(clipboard.copied ? 'copied' : largeTree ? 'copyAll' : 'copyPage')}
        </Button>
        {!largeTree && (
          <Button
            size="xs"
            variant="ghost"
            disabled={info.bytes > COMPLETE_TEXT_LIMIT}
            onClick={() => void copyAll()}
          >
            {t('copyAll')}
          </Button>
        )}
        {info.bytes > size && mode !== 'tree' && (
          <div className="flex items-center gap-1">
            <Button
              size="icon-xs"
              variant="outline"
              aria-label={t('previous')}
              title={t('previous')}
              disabled={page === 0}
              onClick={() => setOffset((page - 1) * size)}
            >
              <Icon icon={ChevronRight} className="rotate-180" />
            </Button>
            <span className="tabular-nums text-muted-foreground">
              {formatNumber(page + 1, locale)} /{' '}
              {formatNumber(Math.ceil(info.bytes / size), locale)}
            </span>
            <Button
              size="icon-xs"
              variant="outline"
              aria-label={t('next')}
              title={t('next')}
              disabled={(page + 1) * size >= info.bytes}
              onClick={() => setOffset((page + 1) * size)}
            >
              <Icon icon={ChevronRight} />
            </Button>
          </div>
        )}
      </div>
      {searching && pagedText && (
        <ResponseSearch
          id={info.id}
          onMatch={(next) => {
            setMatch(next);
            if (next) setOffset(Math.floor(next.offset / size) * size);
          }}
          onClose={() => {
            setSearching(false);
            setMatch(undefined);
            findButton.current?.focus();
          }}
        />
      )}
      {error !== undefined || clipboard.error !== undefined ? (
        <ErrorState error={error ?? clipboard.error} />
      ) : null}
      <div className="min-h-32 flex-1 overflow-auto">
        {!body && !error && <LoadingState inline />}
        {body &&
          (xmlText !== undefined ? (
            <Suspense fallback={<LoadingState inline />}>
              <CodeEditor
                readOnly
                value={xmlText}
                findRequest={findRequest}
                ariaLabel={t('response')}
                language="xml"
                height="100%"
              />
            </Suspense>
          ) : largeTree && jsonSource === null ? (
            <LoadingState />
          ) : mode === 'tree' || (mode === 'pretty' && !pagedText) ? (
            <JsonExplorer
              findRequest={findRequest}
              raw={mode === 'tree' && jsonSource !== null ? jsonSource : body.text}
              mode={mode}
              onCopy={clipboard.copy}
              onPretty={setPretty}
            />
          ) : mode === 'preview' ? (
            mime === 'text/html' && page === 0 ? (
              <iframe
                title={t('offlinePreview')}
                className="size-full border bg-background"
                sandbox=""
                srcDoc={offlineHtml(body.text)}
              />
            ) : IMAGE.test(mime) && info.bytes <= CHUNK ? (
              <img
                alt={t('responseImage')}
                className="max-h-full max-w-full object-contain"
                src={`data:${mime};base64,${body.data}`}
              />
            ) : (
              <p className="text-muted-foreground">{t('noPreview')}</p>
            )
          ) : (
            <Suspense fallback={<LoadingState inline />}>
              <CodeEditor
                findRequest={findRequest}
                readOnly
                value={
                  mode === 'hex'
                    ? body.hex
                    : pagedText
                      ? body.text.replace(/\r\n?/g, '\n')
                      : body.text
                }
                revealMatch={revealMatch}
                ariaLabel={t('response')}
                language="plaintext"
                height="100%"
              />
            </Suspense>
          ))}
      </div>
    </div>
  );
}

interface StreamEvent {
  id: string;
  type: string;
  data: string;
  raw: string;
}
function StreamView({ id, running }: { id: string; running: boolean }) {
  const { t } = useTranslation('api');
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [raw, setRaw] = useState(false);
  const [scroll, setScroll] = useState(true);
  const [failure, setFailure] = useState<unknown>();
  const [progress, setProgress] = useState<ApiResponse | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const state = useRef({ position: 0, pending: '', decoder: new TextDecoder(), lastId: '' });
  const clipboard = useApiCopy();
  useEffect(() => {
    let disposed = false;
    let timeout: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const info = await apiDebugger.progress(id);
        if (disposed) return;
        setProgress(info);
        const stream = state.current;
        const batch: StreamEvent[] = [];
        if (info && stream.position < info.bytes) {
          const bytes = decode(await apiDebugger.read(id, stream.position, CHUNK));
          if (disposed) return;
          stream.position += bytes.length;
          stream.pending += stream.decoder.decode(bytes, {
            stream: running || stream.position < info.bytes,
          });
          // Keep a trailing CR until the next byte so split CRLFs are handled once.
          const hold = stream.pending.endsWith('\r') && running ? '\r' : '';
          const lines = stream.pending
            .slice(0, hold ? -1 : undefined)
            .replace(/\r\n?/g, '\n')
            .split('\n\n');
          stream.pending = (lines.pop() ?? '') + hold;
          for (const chunk of lines) {
            const values: string[] = [];
            let type = 'message';
            for (const line of chunk.split('\n')) {
              const colon = line.indexOf(':');
              const field = colon < 0 ? line : line.slice(0, colon);
              const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
              if (field === 'data') values.push(value);
              if (field === 'id' && !value.includes('\0')) stream.lastId = value;
              if (field === 'event' && value) type = value;
            }
            if (values.length)
              batch.push({ id: stream.lastId, type, data: values.join('\n'), raw: chunk });
          }
          if (stream.pending.length > 2 * 1024 * 1024) throw new Error(t('errors.limit'));
        }
        if (batch.length) setEvents((old) => [...old, ...batch].slice(-500));
        if (running || (info && stream.position < info.bytes))
          timeout = setTimeout(() => void update(), 220);
      } catch (error) {
        if (disposed) return;
        if (running) timeout = setTimeout(() => void update(), 300);
        else setFailure(error);
      }
    }
    void update();
    return () => {
      disposed = true;
      clearTimeout(timeout);
    };
  }, [id, running, t]);
  useEffect(() => {
    if (scroll && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [events, scroll]);
  return (
    <div className="flex h-full min-h-32 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Icon icon={Radio} />
        <span className="text-muted-foreground">{progress?.status ?? t('waitingEvents')}</span>
        <Button size="xs" variant="outline" aria-pressed={raw} onClick={() => setRaw(!raw)}>
          {t('display.raw')}
        </Button>
        <Button
          size="xs"
          variant="outline"
          aria-pressed={scroll}
          onClick={() => setScroll(!scroll)}
        >
          {t(scroll ? 'pauseScroll' : 'resumeScroll')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabled={!events.length}
          onClick={() =>
            clipboard.copy(events.map((event) => (raw ? event.raw : event.data)).join('\n\n'))
          }
        >
          {t('copyEvents')}
        </Button>
      </div>
      {failure !== undefined && <ErrorState error={failure} />}
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto rounded-md border bg-background">
        {events.map((event, index) => (
          <div className="border-b px-3 py-2" key={`${event.id}-${index}`}>
            <div className="flex gap-2 font-mono text-(--dt-font-size-caption) text-muted-foreground">
              <b className="text-primary">{event.type}</b>
              {event.id}
            </div>
            <pre className="whitespace-pre-wrap break-all font-mono">
              {raw ? event.raw : event.data}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}

const repairTargets = {
  url: ['url', 'url'],
  refused: ['url', 'url'],
  dns: ['url', 'url'],
  connection: ['url', 'url'],
  connectTimeout: ['options', 'connectTimeout'],
  requestTimeout: ['options', 'timeout'],
  proxy: ['options', 'proxy'],
  redirect: ['options', 'redirects'],
  tls: ['options', 'customCa'],
  certificate: ['options', 'customCa'],
  header: ['headers', 'requestHeaders'],
  variable: ['variables', 'variables'],
  cycle: ['variables', 'variables'],
  secret: ['variables', 'variables'],
  auth: ['auth', 'auth'],
  oauthExpired: ['auth', 'auth'],
  json: ['body', 'requestBody'],
  attachment: ['body', 'requestBody'],
} as const;

export function ResponseViewer({
  tabId,
  expanded,
  toggleExpanded,
  operation,
  streaming,
  onCancel,
}: {
  operation?: Operation;
  tabId: string;
  expanded: boolean;
  toggleExpanded: () => void;
  streaming: boolean;
  onCancel: () => void;
}) {
  const { t } = useTranslation('api');
  const navigate = useNavigate();
  const locale = useLocaleStore((s) => s.formattingLocale);
  const selected = useApiWorkspace((state) => state.responseSections[tabId] ?? 'body');
  const setTab = (value: string) =>
    useApiWorkspace.setState((state) => ({
      responseSections: { ...state.responseSections, [tabId]: value },
    }));
  const [fileError, setFileError] = useState<unknown>();
  const info = operation?.response;
  const loopbackPort = info?.remoteAddress?.match(/^(?:127\.\d+\.\d+\.\d+|\[::1\]):(\d+)$/)?.[1];
  const baseline = operation?.baseline;
  const tab = info && (selected !== 'compare' || baseline) ? selected : 'body';
  const stream = streaming && operation !== undefined && (operation.pending || info);

  const error = operation?.error;
  const reason = error?.messageKey?.split('api:errors.')[1];
  const target =
    reason && Object.hasOwn(repairTargets, reason)
      ? repairTargets[reason as keyof typeof repairTargets]
      : undefined;
  const failure = !error ? null : error.code === 'CANCELLED' ? (
    <p role="status" className="text-muted-foreground">
      {t('requestCancelled')}
    </p>
  ) : (
    <div className="space-y-2">
      <ErrorState error={error} />
      <div className="flex flex-wrap items-center gap-2">
        {target && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (expanded) toggleExpanded();
              const [section, field] = target;
              if (section !== 'url')
                useApiWorkspace.setState((s) => ({
                  sections: { ...s.sections, [tabId]: section },
                }));
              requestAnimationFrame(() => {
                const element = document.querySelector<HTMLElement>(
                  section === 'url'
                    ? '#api-debugger-url'
                    : section === 'options'
                      ? '[data-api-fix="' + field + '"]'
                      : '.api-editor [role="tab"][aria-selected="true"]',
                );
                element?.focus();
                element?.scrollIntoView({ block: 'nearest' });
              });
            }}
          >
            {t('checkTarget', { target: t(target[1]) })}
          </Button>
        )}
        {(error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT') && (
          <Button size="sm" variant="outline" onClick={() => navigateToModule(navigate, 'monitor')}>
            {t('monitorNetwork')}
          </Button>
        )}
      </div>
    </div>
  );
  const header = (
    <div className="api-pane-heading api-response-heading">
      <h2 className="font-semibold" data-current={!operation?.previous} role="status">
        {t(operation?.previous ? 'previousResponse' : 'response')}
      </h2>
      {info && (
        <>
          <Badge
            variant="outline"
            className={info.status < 400 ? 'api-response-ok' : 'text-destructive-foreground'}
          >
            {info.status} {info.reason}
          </Badge>
          <span className="tabular-nums text-muted-foreground">
            {formatRequestDuration(info.totalMs, locale)} · {formatFileSize(info.bytes, locale)} ·{' '}
            {info.protocol}
          </span>
          <Button
            size="icon-xs"
            className="ms-auto"
            variant="ghost"
            title={t('download')}
            aria-label={t('download')}
            onClick={() => {
              setFileError(undefined);
              void apiDebugger.download(info.id, t('download')).catch(setFileError);
            }}
          >
            <Icon icon={ArrowDownToLine} />
          </Button>
        </>
      )}
      <Button
        variant="ghost"
        size="icon-xs"
        className={info ? undefined : 'ms-auto'}
        onClick={toggleExpanded}
        aria-label={t(expanded ? 'restoreSplit' : 'expandResponse')}
        title={t(expanded ? 'restoreSplit' : 'expandResponse')}
      >
        <Icon icon={expanded ? Minimize2 : Maximize2} />
      </Button>
    </div>
  );
  return (
    <section
      className="flex h-full min-h-0 flex-col overflow-hidden bg-(--dt-surface-base)"
      aria-label={t('response')}
    >
      {!stream && !info && header}
      {stream || info ? (
        <Tabs
          className="api-response-panels min-h-0 flex-1 gap-0"
          value={tab}
          onValueChange={setTab}
        >
          <div className="api-response-bar">
            {header}
            <TabsList
              variant="underline"
              size="sm"
              className="w-full justify-start overflow-x-auto"
            >
              {(
                ['body', 'compare', 'headers', 'cookies', 'timing', 'actual', 'checks'] as const
              ).map((item) =>
                item === 'compare' && !baseline ? null : (
                  <TabsTab
                    key={item}
                    value={item}
                    className="grow-0"
                    disabled={!info && item !== 'body'}
                  >
                    {t(item === 'headers' ? 'responseHeaders' : item)}
                  </TabsTab>
                ),
              )}
            </TabsList>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-(--dt-space-panel) py-(--dt-space-toolbar-gap)">
            {fileError !== undefined && <ErrorState error={fileError} />}
            {failure}
            {tab === 'body' &&
              (stream && operation ? (
                <StreamView key={operation.id} id={operation.id} running={operation.pending} />
              ) : info ? (
                <ResponseBody key={info.id} info={info} tabId={tabId} />
              ) : null)}
            {info && baseline && tab === 'compare' && (
              <ResponseComparison tabId={tabId} baseline={baseline} current={info} />
            )}
            {info && tab === 'headers' && <HeaderTable headers={info.headers} />}
            {info && tab === 'checks' && <AssertionResults checks={info.checks} />}
            {info && tab === 'cookies' && (
              <HeaderTable
                headers={info.headers.filter((header) => header.name === 'set-cookie')}
              />
            )}
            {info && tab === 'actual' && (
              <>
                <dl className="mb-3 grid grid-cols-[auto_1fr] gap-2">
                  <dt>{t('url')}</dt>
                  <dd className="break-all font-mono">{info.url}</dd>
                  <dt>{t('remoteAddress')}</dt>
                  <dd className="font-mono">{info.remoteAddress ?? t('unavailable')}</dd>
                  <dt>{t('receivedAt')}</dt>
                  <dd>{formatDateTime(info.receivedAt, locale)}</dd>
                  {info.certificateSha256 && (
                    <>
                      <dt>{t('certificateFingerprint')}</dt>
                      <dd className="break-all font-mono">{info.certificateSha256}</dd>
                    </>
                  )}
                </dl>
                <HeaderTable headers={info.requestHeaders} />
                {loopbackPort && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigateToModule(navigate, 'process', { port: loopbackPort })}
                  >
                    {t('viewPortProcess')}
                  </Button>
                )}
              </>
            )}
            {info && tab === 'timing' && (
              <dl className="grid grid-cols-[minmax(8rem,auto)_1fr_auto] items-center gap-3">
                {(
                  [
                    'dns',
                    'tcp',
                    'tls',
                    'sending',
                    'responseHeaders',
                    'downloadTime',
                    'total',
                  ] as const
                ).map((key, i) => {
                  const value = [
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    info.headersMs,
                    info.downloadMs,
                    info.totalMs,
                  ][i];
                  return (
                    <div className="contents" key={key}>
                      <dt>{t(`timingLabel.${key}`)}</dt>
                      <dd>
                        {value !== undefined && (
                          <div className="h-2 overflow-hidden rounded-sm bg-muted">
                            <div
                              className="h-full bg-primary"
                              style={{
                                width: `${info.totalMs > 0 ? (value / info.totalMs) * 100 : 0}%`,
                                marginInlineStart:
                                  key === 'downloadTime' && info.totalMs > 0
                                    ? `${(info.headersMs / info.totalMs) * 100}%`
                                    : undefined,
                              }}
                            />
                          </div>
                        )}
                      </dd>
                      <dd className="text-end tabular-nums text-muted-foreground">
                        {value === undefined
                          ? t('unavailable')
                          : formatRequestDuration(value, locale)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </div>
        </Tabs>
      ) : operation?.pending ? (
        <LoadingState label={t('sending')} onCancel={onCancel} className="flex-1" />
      ) : operation?.error ? (
        <div className="min-h-0 overflow-auto p-(--dt-space-panel)">{failure}</div>
      ) : (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState
            icon={<Icon icon={Send} />}
            title={t('noResponse')}
            description={t('noResponseHint')}
          />
        </div>
      )}
      {(stream || operation?.previous) && operation?.pending && (
        <div className="flex items-center gap-2 border-t p-2 text-muted-foreground">
          <StatusIcon status="running" size={16} />
          {t('sending')}
          <Button size="xs" variant="ghost" onClick={onCancel}>
            {t('cancel')}
          </Button>
        </div>
      )}
    </section>
  );
}
