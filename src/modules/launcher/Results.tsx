import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AppWindow,
  ArrowLeft,
  Braces,
  Cable,
  Calculator,
  Clipboard,
  CornerDownLeft,
  Cpu,
  File,
  Folder,
  Globe,
  Info,
  Network,
  Pin,
  Settings,
  Star,
  Terminal,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  operation,
  type Entry,
  type Hit,
  type Mark,
  type Marks,
  type MatchReason,
  type Preview,
} from '@/shared/ipc/launcher';
import { formatDateTime, formatFileSize, formatNumber } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { entryId, fileSource, hitTier } from './providers';
import { disk } from './action';
import { shortenPath } from './providers';
import type { CodeEditorLanguage } from '@/components/editors';

function sourceLabel(s: string, t: (key: string) => string) {
  if (s === 'local') return t('localIndexSource');
  if (s === 'area') return t('startScan');
  if (s === 'Windows Search' || s === 'Everything') return s;
  return t('kind.' + s);
}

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

export interface DisplayRow {
  id: string;
  entry: Entry;
  hit?: Hit;
}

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

function reasonLabel(
  t: (key: string, opts?: Record<string, unknown>) => string,
  reason?: MatchReason,
): string {
  if (!reason || reason === 'home') return '';
  return t('reason.' + reason);
}

export function Results({
  rows,
  activeId,
  pick,
  run,
  marks,
  query,
  stale,
}: {
  rows: DisplayRow[];
  activeId?: string;
  pick?: (row: DisplayRow) => void;
  run: (row: DisplayRow) => void;
  marks: Marks;
  query: string;
  stale?: boolean;
}) {
  const { t: translate } = useTranslation('launcher');
  const t = translate as unknown as (key: string, opts?: Record<string, unknown>) => string;
  const ref = useRef<HTMLDivElement>(null);
  const hovered = useRef<string | null>(null);
  const pointerPos = useRef<{ x: number; y: number } | null>(null);
  const selected = activeId ? rows.findIndex((x) => x.id === activeId) : -1;
  const long = rows.length > 20;
  const virtual = useVirtualizer({
    enabled: long,
    count: rows.length,
    getScrollElement: () => ref.current,
    estimateSize: (i) =>
      (rows[i]?.entry.section || rows[i]?.entry.kind) ===
      (rows[i - 1]?.entry.section || rows[i - 1]?.entry.kind)
        ? 52
        : 81,
    initialRect: { width: 520, height: 440 },
    overscan: 5,
  });

  useEffect(() => {
    // Only keyboard navigation scrolls selection into view so the list never shifts under a resting pointer.
    const fromPointer = hovered.current === activeId;
    hovered.current = null;
    if (selected < 0 || fromPointer) return;
    if (long) virtual.scrollToIndex(selected, { align: 'auto' });
    else document.getElementById('ls-' + selected)?.scrollIntoView({ block: 'nearest' });
  }, [selected, virtual, long, activeId]);

  return (
    <div
      ref={ref}
      role="listbox"
      id="ls-results"
      aria-label={t('results')}
      className={'ls-list' + (stale ? ' ls-list-stale' : '')}
      hidden={rows.length === 0}
    >
      <div style={{ height: long ? virtual.getTotalSize() : undefined, position: 'relative' }}>
        {(long ? virtual.getVirtualItems() : rows.map((_, index) => ({ index, start: 0 }))).map(
          (v) => {
            const row = rows[v.index]!;
            const e = row.entry;
            const is = row.id === activeId;
            const mark = marks[e.target];
            const sources = row.hit?.sources ?? e.sources;
            const extSource = fileSource(e);
            const subtitle = disk(e)
              ? shortenPath(e.target)
              : e.kind === 'app'
                ? t('storeApp')
                : (e.kind === 'command' ? e.detail.split(' · ')[0] : e.detail) ||
                  t('kind.' + e.kind);
            return (
              <div
                key={row.id}
                ref={long ? virtual.measureElement : undefined}
                data-index={v.index}
                style={long ? { position: 'absolute', insetInline: 0, top: v.start } : undefined}
              >
                {(rows[v.index - 1]?.entry.section || rows[v.index - 1]?.entry.kind) !==
                  (e.section || e.kind) && (
                  <div className="ls-group">{t(e.section || 'kind.' + e.kind)}</div>
                )}
                <button
                  id={'ls-' + v.index}
                  role="option"
                  aria-selected={is}
                  tabIndex={-1}
                  className="ls-row"
                  title={disk(e) ? e.target : e.detail || e.name}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onMouseMove={(event) => {
                    const prev = pointerPos.current;
                    const moved =
                      prev === null
                        ? Boolean(event.movementX || event.movementY)
                        : Math.abs(event.clientX - prev.x) + Math.abs(event.clientY - prev.y) >= 2;
                    pointerPos.current = { x: event.clientX, y: event.clientY };
                    if (!is && pick && moved) {
                      hovered.current = row.id;
                      pick(row);
                    }
                  }}
                  onClick={() => run(row)}
                >
                  <SymbolIcon entry={e} />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate">
                      <Highlight s={e.name} q={query} />
                    </strong>
                    <span className="block truncate text-muted-foreground" dir="auto">
                      {subtitle}
                    </span>
                  </span>
                  {e.section === 'bestMatches' && (
                    <small className="text-muted-foreground">{t('kind.' + e.kind)}</small>
                  )}
                  {(extSource || (sources && sources.length > 1)) && (
                    <small className="text-muted-foreground">
                      {sources && sources.length > 1
                        ? sources.map((s) => sourceLabel(s, t)).join(' + ')
                        : extSource && sourceLabel(extSource, t)}
                    </small>
                  )}
                  {mark?.hotkey && <kbd>{mark.hotkey}</kbd>}
                  {mark?.pin && <Pin size={14} aria-label={t('pinned')} />}
                  {mark?.fav && <Star size={14} fill="currentColor" aria-label={t('starred')} />}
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

export function Details({
  e,
  hit,
  mark,
  inspectReason,
  onBack,
  onAction,
}: {
  e: Entry;
  hit?: Hit;
  mark?: Mark;
  inspectReason?: boolean;
  onBack?: () => void;
  onAction?: (op: 'alias' | 'hide' | 'forget') => void;
}) {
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
          .then((result) => {
            if (live) set({ id: e.target, data: result });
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
    ts: 'typescript',
    yaml: 'yaml',
    yml: 'yaml',
  };

  const primaryReason = reasonLabel(t, hit?.reason);
  const sources = ((hit?.sources?.length ? hit.sources : e.sources) ?? []).map((s) =>
    sourceLabel(s, t),
  );
  const tier = hit ? hitTier(hit) : 0;
  const canMark = !['clip', 'calc', 'web', 'port', 'process'].includes(e.kind);

  return (
    <aside className="ls-preview">
      {onBack && (
        <Button size="sm" variant="ghost" className="mb-2" onClick={onBack}>
          <ArrowLeft size={14} />
          {t('backToResults')}
        </Button>
      )}
      <div className="ls-preview-top">
        <SymbolIcon entry={e} />
        <span>{t('kind.' + e.kind)}</span>
        {sources.length > 0 ? (
          <small>{sources.join(' · ')}</small>
        ) : (
          fileSource(e) && <small>{fileSource(e)}</small>
        )}
      </div>
      <h3>{e.name}</h3>
      {primaryReason && (
        <p className="ls-reason-badge">
          <Info size={13} aria-hidden="true" />
          <span>{primaryReason}</span>
        </p>
      )}
      <p className={disk(e) ? 'ls-preview-path' : undefined} title={disk(e) ? e.target : undefined}>
        {disk(e)
          ? e.target
          : e.kind === 'app'
            ? t('storeApp')
            : e.kind === 'command'
              ? e.detail.split(' · ')[0]
              : e.detail}
      </p>
      {inspectReason && hit && (
        <div className="ls-reason-box">
          <strong>{t('op.inspectReason')}</strong>
          <dl>
            <div>
              <dt>{t('reasonTier')}</dt>
              <dd>{tier > 0 && tier <= 6 ? t('tierValue', { tier }) : primaryReason || '—'}</dd>
            </div>
            <div>
              <dt>{t('reasonSource')}</dt>
              <dd>{sources.length ? sources.join(', ') : hit.source || t('kind.' + e.kind)}</dd>
            </div>
            <div>
              <dt>{t('reasonPreference')}</dt>
              <dd>
                {[
                  mark?.pin && t('pinned'),
                  mark?.fav && t('starred'),
                  mark?.alias && `${t('alias')}: ${mark.alias}`,
                  mark?.count && t('usageCount', { n: formatNumber(mark.count, locale) }),
                ]
                  .filter(Boolean)
                  .join(' · ') || t('reasonNone')}
              </dd>
            </div>
            <div>
              <dt>{t('reasonIdentity')}</dt>
              <dd className="truncate font-mono" title={entryId(e)}>
                {entryId(e)}
              </dd>
            </div>
          </dl>
          {canMark && onAction && (
            <div className="ls-reason-actions">
              <Button size="sm" variant="outline" onClick={() => onAction('alias')}>
                {t('op.alias')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => onAction('hide')}>
                {t('op.hide')}
              </Button>
              {mark?.last ? (
                <Button size="sm" variant="ghost" onClick={() => onAction('forget')}>
                  {t('op.forget')}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      )}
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
