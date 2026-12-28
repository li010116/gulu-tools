import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AppWindow,
  File,
  Folder,
  Terminal,
  Settings,
  Network,
  Cpu,
  Braces,
  Cable,
  Clipboard,
  Calculator,
  Globe,
  Zap,
  Star,
  Pin,
  CornerDownLeft,
} from 'lucide-react';
import { operation, type Entry, type Marks, type Preview } from '@/shared/ipc/launcher';
import { formatFileSize, formatDateTime, formatNumber } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { fileSource } from './providers';
import { disk } from './action';
import type { CodeEditorLanguage } from '@/components/editors';
const Editor = lazy(() => import('@/components/editors').then((m) => ({ default: m.CodeEditor })));
const icons = {
  app: AppWindow,
  file: File,
  folder: Folder,
  command: Terminal,
  setting: Settings,
  port: Network,
  process: Cpu,
  api: Braces,
  frp: Cable,
  clip: Clipboard,
  calc: Calculator,
  web: Globe,
  custom: Zap,
};
const cache = new Map<string, string>();
export function SymbolIcon({ entry: e }: { entry: Entry }) {
  const Icon = icons[e.kind];
  const [value, setValue] = useState('');
  useEffect(() => {
    if ((!disk(e) && e.kind !== 'app') || cache.has(e.target)) return;
    let live = true;
    const timer = setTimeout(
      () =>
        void operation<string | null>('icon', e.target)
          .then((icon) => {
            if (!icon || !live) return;
            if (cache.size >= 192) cache.delete(cache.keys().next().value || '');
            cache.set(e.target, icon);
            setValue(e.target);
          })
          .catch(() => {}),
      65,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [e]);
  const src = cache.get(e.target);
  return (
    <span className="ls-symbol" data-loaded={value === e.target}>
      {src ? <img alt="" src={src} /> : <Icon size={18} />}
    </span>
  );
}
function Highlight({ s, q }: { s: string; q: string }) {
  const words = q
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 20)
    .map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return words.length
    ? s
        .split(new RegExp('(' + words.join('|') + ')', 'gi'))
        .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
    : s;
}
export function Results({
  rows,
  active,
  pick,
  run,
  marks,
  query,
}: {
  rows: Entry[];
  active?: Entry;
  pick?: (e: Entry) => void;
  run: (e: Entry) => void;
  marks: Marks;
  query: string;
}) {
  const { t: translate } = useTranslation('launcher');
  const t = translate as unknown as (key: string, opts?: Record<string, unknown>) => string;
  const ref = useRef<HTMLDivElement>(null);
  const hovered = useRef<string | null>(null);
  const selected = rows.findIndex((x) => x === active);
  const long = rows.length > 20;
  const virtual = useVirtualizer({
    enabled: long,
    count: rows.length,
    getScrollElement: () => ref.current,
    estimateSize: (i) => (rows[i]?.kind === rows[i - 1]?.kind ? 52 : 81),
    initialRect: { width: 520, height: 440 },
    overscan: 5,
  });
  useEffect(() => {
    // The pointer can reach a partially visible row. Only keyboard navigation
    // should scroll it into view and move other results under the pointer.
    const fromPointer = hovered.current === active?.target;
    hovered.current = null;
    if (selected < 0 || fromPointer) return;
    if (long) virtual.scrollToIndex(selected, { align: 'auto' });
    else document.getElementById('ls-' + selected)?.scrollIntoView({ block: 'nearest' });
  }, [selected, virtual, long, active?.target]);
  return (
    <div
      ref={ref}
      role="listbox"
      id="ls-results"
      aria-label={t('results')}
      className="ls-list"
      hidden={rows.length === 0}
    >
      <div style={{ height: long ? virtual.getTotalSize() : undefined, position: 'relative' }}>
        {(long ? virtual.getVirtualItems() : rows.map((_, index) => ({ index, start: 0 }))).map(
          (v) => {
            const e = rows[v.index]!,
              is = e === active,
              mark = marks[e.target];
            return (
              <div
                key={e.target}
                ref={long ? virtual.measureElement : undefined}
                data-index={v.index}
                style={long ? { position: 'absolute', insetInline: 0, top: v.start } : undefined}
              >
                {(rows[v.index - 1]?.section || rows[v.index - 1]?.kind) !==
                  (e.section || e.kind) && (
                  <div className="ls-group">{t(e.section || 'kind.' + e.kind)}</div>
                )}
                <button
                  id={'ls-' + v.index}
                  role="option"
                  aria-selected={is}
                  tabIndex={-1}
                  className="ls-row"
                  onMouseDown={(ev) => ev.preventDefault()}
                  onMouseMove={(event) => {
                    if (!is && pick && (event.movementX || event.movementY)) {
                      hovered.current = e.target;
                      pick(e);
                    }
                  }}
                  onClick={() => run(e)}
                >
                  <SymbolIcon entry={e} />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate">
                      <Highlight s={e.name} q={query} />
                    </strong>
                    <span className="block truncate text-muted-foreground" dir="auto">
                      {disk(e)
                        ? e.target
                        : e.kind === 'app'
                          ? t('storeApp')
                          : (e.kind === 'command' ? e.detail.split(' · ')[0] : e.detail) ||
                            t('kind.' + e.kind)}
                    </span>
                  </span>
                  {e.section === 'bestMatches' && (
                    <small className="text-muted-foreground">{t('kind.' + e.kind)}</small>
                  )}
                  {fileSource(e) && (
                    <small className="text-muted-foreground">{fileSource(e)}</small>
                  )}
                  {mark?.hotkey && <kbd>{mark.hotkey}</kbd>}
                  {mark?.pin && <Pin size={14} />}
                  {mark?.fav && <Star size={14} fill="currentColor" />}
                  {is ? (
                    <CornerDownLeft size={15} />
                  ) : v.index < 9 ? (
                    <kbd>Alt {v.index + 1}</kbd>
                  ) : null}
                </button>
              </div>
            );
          },
        )}
      </div>
    </div>
  );
}
export function Details({ e }: { e: Entry }) {
  const { t: translate } = useTranslation('launcher');
  const t = translate as unknown as (key: string, opts?: Record<string, unknown>) => string;
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [loaded, set] = useState<{ id: string; data?: Preview }>();
  const data = loaded?.id === e.target ? loaded.data : undefined;
  useEffect(() => {
    if (!disk(e)) return;
    let live = true;
    const timer = setTimeout(
      () =>
        void operation<Preview>('preview', e.target)
          .then((data) => {
            if (live) set({ id: e.target, data });
          })
          .catch(() => {
            if (live) set({ id: e.target });
          }),
      220,
    );
    return () => {
      clearTimeout(timer);
      live = false;
    };
  }, [e]);
  const ext = e.target.split('.').pop()?.toLowerCase() || '';
  const lang: Record<string, CodeEditorLanguage> = {
    json: 'json',
    toml: 'toml',
    ini: 'ini',
    xml: 'xml',
    html: 'html',
    js: 'javascript',
    ts: 'javascript',
    yaml: 'yaml',
    yml: 'yaml',
  };
  return (
    <aside className="ls-preview">
      <div className="ls-preview-top">
        <SymbolIcon entry={e} />
        <span>{t('kind.' + e.kind)}</span>
        {fileSource(e) && <small>{fileSource(e)}</small>}
      </div>
      <h3>{e.name}</h3>
      <p className={disk(e) ? 'ls-preview-path' : undefined} title={disk(e) ? e.target : undefined}>
        {disk(e)
          ? e.target
          : e.kind === 'app'
            ? t('storeApp')
            : e.kind === 'command'
              ? e.detail.split(' · ')[0]
              : e.detail}
      </p>
      {disk(e) && !data && <p>{loaded?.id === e.target ? t('unavailable') : t('loading')}</p>}
      {data && (
        <>
          {data.image && <img alt={e.name} src={data.image} />}
          {e.kind !== 'folder' && (
            <p>
              {[
                ext.toUpperCase(),
                data.dimensions,
                formatFileSize(data.size, locale),
                data.text && 'UTF-8',
                data.text && t('lines', { n: formatNumber(data.text.split('\n').length, locale) }),
              ]
                .filter(Boolean)
                .join(' · ')}
              {data.truncated ? ' …' : ''}
            </p>
          )}
          {data.text &&
            (lang[ext] ? (
              <Suspense>
                <Editor language={lang[ext]} height={210} value={data.text} readOnly />
              </Suspense>
            ) : (
              <pre>{data.text}</pre>
            ))}
          <div className="ls-timestamps">
            {data.modified && (
              <div>
                {t('modified')} {formatDateTime(data.modified, locale)}
              </div>
            )}
            {data.created && (
              <div>
                {t('created')} {formatDateTime(data.created, locale)}
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
