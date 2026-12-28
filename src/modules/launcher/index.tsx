import { checkShortcut } from './custom';
import { HotkeyRecorder } from '@/components/shortcuts/HotkeyRecorder';
import { matchesKeyboardEvent } from '@/shared/shortcuts';
import { loadI18nNamespaces, I18N_NAMESPACES } from '@/i18n';
import {
  useLayoutEffect,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Settings2,
  ListFilter,
  Ellipsis,
  PanelRight,
  ArrowUpRight,
  Search,
  Star,
  GripHorizontal,
  ShieldCheck,
} from 'lucide-react';
import { SearchInput } from '@/components/ui/input-extras';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { formatFileSize } from '@/i18n/formatters';
import { useLocaleStore, useSettingsStore, useShortcutStore } from '@/stores';
import { isTauriRuntime } from '@/shared/ipc';
import {
  catalog,
  control,
  openLauncher,
  type Entry,
  type Kind,
  type Hit,
  type Status,
} from '@/shared/ipc/launcher';
import { translateDynamicKey as tr } from '@/i18n';
import {
  bestMatches,
  localFolder,
  pathScope,
  type SearchArea,
  changeScope,
  changeFileFilter,
  config,
  groups,
  parse,
  prefix,
  prefixes,
  providers,
  resetProviders,
} from './providers';
import { readMarks, updateMark, splitMarks, record, frequent, moveFavorite } from './history';
import { disk, execute, main } from './action';
import { useAreaScan } from './useAreaScan';
import { AreaBar, AreaDialog } from './SearchArea';
import { Details, Results } from './Results';
import './launcher.css';

const presets = [1, 10, 100, 1024].map((n) => ({
  bytes: n * 1048576,
  term: n === 1024 ? '1GiB' : n + 'MiB',
}));
let requestId = Date.now() * 1000;
const focus = () => document.querySelector<HTMLInputElement>('#ls-query')?.focus();
export default function Launcher({ overlay = false }: { overlay?: boolean }) {
  const { t: translate, i18n } = useTranslation('launcher');
  const t = translate as unknown as (key: string, opts?: Record<string, unknown>) => string;
  const locale = useLocaleStore((s) => s.formattingLocale);
  const raw = useSettingsStore((s) => s.moduleSettings.launcher);
  const c = useMemo(() => config(raw), [raw]);
  const hot = useShortcutStore((s) => s.globalStatuses['global.launcher']);
  const [value, setValue] = useState(c.scope);
  const [request, setQuery] = useState({ text: value });
  const query = request.text;
  const [ready, loaded] = useState(false);
  useEffect(() => {
    void loadI18nNamespaces(I18N_NAMESPACES).then(() => loaded(true));
  }, []);
  const [visible, setVisible] = useState(true);
  const [area, setArea] = useState<SearchArea>();
  const [filters, setFilters] = useState('');
  const [areaOpen, showArea] = useState(false);

  const [status, setStatus] = useState<Status>();
  const [marks, setMarks] = useState(() => readMarks(c.days));
  const [hits, setHits] = useState<Hit[]>([]);
  const [selected, select] = useState('');
  const [more, expand] = useState<Kind[]>([]);
  const [busy, setBusy] = useState(false);
  const [failures, fail] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [menu, show] = useState(false);
  const [term, filter] = useState('');
  const [cursor, move] = useState(0);
  const [preview, toggle] = useState(true);
  const shortcutPrefs = useSettingsStore((s) => s.shortcuts.bindings);
  const binding = (key: string) => {
    const id = 'context.launcher.' + key;
    const pref = shortcutPrefs[id];
    if (pref) return pref.enabled ? pref.accelerator : undefined;
    return useShortcutStore.getState().getEffectiveBinding(id)?.accelerator;
  };
  const [hotkey, assign] = useState<string>();
  const [alias, edit] = useState<string>();
  const [admin, confirm] = useState<Entry>();
  const running = useRef(false);
  const composing = useRef(false);
  const change = useCallback((s: string) => {
    setValue(s);
    setQuery({ text: s });
    setHits([]);
    select('');
    show(false);
    assign(undefined);
    edit(undefined);
    expand([]);
    setError('');
  }, []);
  const closeMenu = () => {
    show(false);
    assign(undefined);
    edit(undefined);
    filter('');
    move(0);
    requestAnimationFrame(focus);
  };
  const hide = () => (overlay ? control('hide') : Promise.resolve());
  const goto = async (path: string) => {
    await hide();
    await main(path);
  };
  useEffect(() => {
    const refresh = () => setMarks(readMarks(c.days));
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('launcher-history', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('launcher-history', refresh);
    };
  }, [c.days]);
  useEffect(() => {
    if (!overlay || !isTauriRuntime()) {
      focus();
      return;
    }
    const unlisten = getCurrentWindow().onFocusChanged(({ payload }) => {
      setVisible(payload);
      if (payload) {
        change(c.scope);
        setMarks(readMarks(c.days));
        requestAnimationFrame(focus);
      } else {
        change('');
        setArea(undefined);
        setFilters('');
        showArea(false);
        setHits([]);
        confirm(undefined);
        resetProviders();
      }
    });
    focus();
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, [overlay, c.scope, c.days, change]);
  useEffect(() => {
    if (!visible || !isTauriRuntime()) return;
    let live = true;
    const sync = () =>
      void control('status')
        .then((s) => {
          if (live) setStatus(s);
        })
        .catch(() => {
          if (live) setError(t('unavailable'));
        });
    sync();
    const timer = setInterval(sync, 2500);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [visible, t]);
  const { ranking, saved: references } = useMemo(
    () => splitMarks(marks, c.incognito),
    [marks, c.incognito],
  );
  const [restored, setRestored] = useState<{ key: string; rows: Entry[]; config: typeof c }>();
  const saved =
    restored?.key === references && restored.config === c && restored.rows.length
      ? restored.rows
      : undefined;
  useEffect(() => {
    if (!visible || !ready || !isTauriRuntime()) return;
    const controller = new AbortController();
    void catalog('saved', references, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setRestored({ key: references, rows, config: c });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(t('restoreFailed'));
      });
    return () => controller.abort();
  }, [c, references, ready, visible, t]);
  const parsed = useMemo(
    () => parse(request.text, c, ranking, ++requestId, area, filters),
    [request, c, ranking, area, filters],
  );
  const scan = useAreaScan(area);
  const typeQuery = (text: string) => {
    if (area || filters) {
      const manual = parse(text, c, {}, 0).q;
      if (!pathScope(manual.scope)) {
        setFilters('');
        setArea(undefined);
        scan.reset();
      } else if (manual.directory && area) {
        setArea(undefined);
        scan.reset();
      }
    }
    change(text);
  };
  const hasQuery = !!(query.trim() || parsed.q.directory || filters);
  const activeArea = parsed.q.directory
    ? area?.path.toLowerCase() === parsed.q.directory
      ? area
      : { path: localFolder(parsed.q.directory) || parsed.q.directory, shallow: false, scan: false }
    : undefined;
  useLayoutEffect(() => {
    if (!visible || !ready) return;
    const abort = new AbortController();
    const signal = abort.signal;
    const context = { ...parsed, c, signal, saved };
    const active =
      parsed.q.directory && !localFolder(parsed.q.directory)
        ? []
        : providers().filter((p) => p.supports(context));
    const timer = setTimeout(
      () => {
        setBusy(true);
        fail([]);

        const all: Hit[] = [];
        const publish = () => {
          if (signal.aborted) return;
          // Until the user navigates, the highest ranked result owns Enter.
          setHits([...all]);
        };
        let delay: ReturnType<typeof setTimeout> | undefined;
        void Promise.all(
          active.map(async (p) => {
            try {
              const batch = await p.run(context);
              if (signal.aborted) return;
              all.push(...batch);
              if (hasQuery && batch.some((h) => h.entry.kind !== 'web') && !delay)
                delay = setTimeout(() => {
                  delay = undefined;
                  publish();
                }, 25);
            } catch {
              if (!signal.aborted) fail((prev) => [...prev, p.id]);
            }
          }),
        ).then(() => {
          clearTimeout(delay);
          if (!signal.aborted) {
            publish();
            setBusy(false);
          }
        });
      },
      parsed.q.scope || !query ? 0 : 12,
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [
    parsed,
    c,
    visible,
    ready,
    query,
    hasQuery,
    status?.revision,
    i18n.language,
    saved,
    scan.progress?.count,
    scan.progress?.busy,
  ]);
  const sorted = useMemo(() => groups(hits, c), [hits, c]);
  const rows = useMemo((): Entry[] => {
    if (!hasQuery) {
      const entries = sorted.flatMap(([, list]) => list.map((h) => h.entry));
      const pinned: Entry[] = [],
        starred: Entry[] = [],
        latest: Entry[] = [],
        quick: Entry[] = [];
      for (const e of entries) {
        const mark = marks[e.target];
        if (mark?.pin) pinned.push({ ...e, section: 'pinned' });
        else if (mark?.fav && c.favorites) starred.push({ ...e, section: 'starred' });
        else if (mark?.last && c.recent && !c.incognito) latest.push({ ...e, section: 'latest' });
        else if (
          e.kind === 'custom' ||
          [
            'cmd:module.openMonitor',
            'cmd:api.open',
            'cmd:clipboard.open',
            'cmd:frp.open',
            'cmd:port.lookup',
            'cmd:app.openSettings',
            'cmd:monitor.toggleFloating',
            'cmd:clipboard.openOverlay',
          ].includes(e.target)
        )
          quick.push({ ...e, section: 'quick' });
      }
      starred.sort(
        (a, b) =>
          (marks[b.target]?.order || 0) - (marks[a.target]?.order || 0) ||
          a.target.localeCompare(b.target),
      );
      latest.sort((a, b) => (marks[b.target]?.last || 0) - (marks[a.target]?.last || 0));
      const common = frequent(latest, marks);
      return [
        ...pinned,
        ...starred,
        ...common.map((e) => ({ ...e, section: 'frequent' })),
        ...latest.filter((e) => !common.includes(e)).slice(0, 12),
        ...quick,
      ];
    }
    const top = bestMatches(sorted, c);
    const grouped = sorted.flatMap(([kind, list]) => {
      const limit = c.limits?.[kind] || c.limit;
      const values = list.map((h) => h.entry);
      // A late provider can move the active result below the collapsed group.
      if (
        values.length <= limit ||
        more.includes(kind) ||
        values.findIndex((e) => e.target === selected) >= limit
      )
        return values;
      return [
        ...values.slice(0, limit),
        { kind, name: t('more'), target: 'more:' + kind, detail: '' },
      ];
    });
    if (!top.length) return grouped;
    return [
      ...top.map((e) => ({ ...e, section: 'bestMatches' })),
      ...grouped.filter((e) => !top.includes(e)),
    ];
  }, [sorted, more, c, t, hasQuery, marks, selected]);
  const picked = rows.find((e) => e.target === selected);
  const current = selected ? picked : rows[0];

  const isMore = current?.target.startsWith('more:');
  const mark = current ? marks[current.target] : undefined;
  const actions = current
    ? [
        'open',
        'copy',
        ...(disk(current)
          ? [
              'reveal',
              'copyFile',
              'copyName',
              'properties',
              current.kind === 'folder' ? 'terminal' : 'openWith',
              ...(current.kind === 'app' && current.detail !== 'area' ? ['admin'] : []),
            ]
          : []),
        ...(current.kind === 'calc' ? ['continue'] : []),
        ...(!['clip', 'calc', 'web', 'port', 'process'].includes(current.kind)
          ? [
              mark?.fav ? 'unfav' : 'fav',
              mark?.pin ? 'unpin' : 'pin',
              'alias',
              ...(disk(current) || current.kind === 'app' ? ['hotkey'] : []),
              'hide',
              ...(mark?.fav ? ['raise', 'lower'] : []),
              ...(mark?.last ? ['forget'] : []),
            ]
          : []),
      ].filter((a) =>
        t('op.' + a)
          .toLowerCase()
          .includes(term.toLowerCase()),
      )
    : [];
  const run = async (e: Entry | undefined, op = 'open') => {
    if (
      !e ||
      running.current ||
      value !== query ||
      composing.current ||
      (busy && e.kind === 'web' && !selected)
    )
      return;
    if (e.target.startsWith('more:')) {
      const batch = sorted.find(([k]) => k === e.kind)?.[1];
      const next = batch?.[c.limits?.[e.kind] || c.limit];
      expand((old) => [...old, e.kind]);
      select(next?.entry.target || '');
      focus();
      return;
    }
    const id = e.target,
      m = marks[id] || {};
    if (op === 'admin') {
      confirm(e);
      return;
    }
    if (op === 'hotkey') {
      assign(m.hotkey || '');
      return;
    }
    if (op === 'save' && hotkey !== undefined && hotkey) {
      const conflict = checkShortcut(
        hotkey,
        c.custom,
        marks,
        useShortcutStore.getState().getAllEffectiveBindings(),
        { mark: id },
      );
      if (conflict) {
        setError(
          t(conflict.key, {
            owner: conflict.titleKey ? tr(conflict.titleKey) : conflict.owner,
            hotkey,
          }),
        );
        return;
      }
    }
    if (op === 'alias') {
      edit(m.alias || '');
      return;
    }
    if (op === 'continue') {
      change('=' + e.name);
      requestAnimationFrame(focus);
      return;
    }
    const patches = {
      fav: { fav: true },
      unfav: { fav: false },
      pin: { pin: true },
      unpin: { pin: false },
      forget: { last: 0, count: 0 },
      hide: { hidden: true },
      save: hotkey !== undefined ? { hotkey } : { alias: alias?.trim() },
    };
    running.current = true;
    try {
      if (op === 'raise' || op === 'lower') {
        moveFavorite(c.days, id, op === 'raise' ? -1 : 1);
        closeMenu();
        return;
      }
      if (Object.hasOwn(patches, op)) {
        await updateMark(c, e, patches[op as keyof typeof patches]);
        select('');
        closeMenu();
        setError('');
        return;
      }
      setError('');
      await execute(
        e,
        c,
        op === 'elevate' ? 'admin' : op === 'open' && disk(e) ? c.defaultAction : op,
      );
      if (!op.startsWith('copy')) await record(c, e).catch(() => setError(t('historyFailed')));
      closeMenu();
      await hide();
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== 'CANCELLED') setError(code ? tr('errors:codes.' + code) : t('failed'));
    } finally {
      running.current = false;
    }
  };
  const openMenu = () => {
    if (!current || isMore) return;
    select(current.target);
    show(true);
    filter('');
    move(0);
    requestAnimationFrame(() => document.getElementById('ls-action')?.focus());
  };
  const key = (ev: KeyboardEvent) => {
    if (
      useShortcutStore.getState().isRecording ||
      ev.nativeEvent.isComposing ||
      ev.keyCode === 229 ||
      composing.current ||
      areaOpen ||
      admin
    )
      return;
    const k = ev.key.toLowerCase();
    const target = ev.target as HTMLInputElement;
    if (k === 'escape') {
      ev.preventDefault();
      ev.stopPropagation();
      if (menu) closeMenu();
      else if (overlay) void hide();
      else change('');
      return;
    }
    if (target.tagName !== 'INPUT') return;
    if (menu) {
      if (alias !== undefined) {
        if (k === 'enter') void run(current, 'save');
        return;
      }
      if (k === 'enter' || k === 'arrowdown' || k === 'arrowup') {
        ev.preventDefault();
        ev.stopPropagation();
        if (k === 'enter') {
          if (actions[cursor]) void run(current, actions[cursor]);
        } else
          move(
            (i) =>
              (i + (k === 'arrowdown' ? 1 : -1) + actions.length) % Math.max(1, actions.length),
          );
      }
      return;
    }
    const hit = (id: string) => {
      const accelerator = binding(id);
      return !!accelerator && matchesKeyboardEvent(ev.nativeEvent, accelerator);
    };
    if (ev.ctrlKey && k === 'c' && target.selectionStart !== target.selectionEnd) return;
    const mapped = Object.entries(marks).find(
      ([, v]) => !v.hidden && v.hotkey && matchesKeyboardEvent(ev.nativeEvent, v.hotkey),
    );
    const shortcut = c.custom.find(
      (a) => a.enabled && a.hotkey && matchesKeyboardEvent(ev.nativeEvent, a.hotkey),
    );
    if (mapped) {
      const restoredEntry = saved?.find((e) => e.target === mapped[0]);
      if (mapped[1].reference && (!restoredEntry || c.disabled.includes(restoredEntry.kind))) {
        setError(t('restoreFailed'));
      } else
        void run(restoredEntry ?? { kind: 'app', target: mapped[0], name: mapped[0], detail: '' });
    } else if (shortcut && !c.disabled.includes('custom'))
      void run({
        name: shortcut.name,
        kind: 'custom',
        target: 'user:' + shortcut.id,
        detail: shortcut.description,
      });
    else if (hit('settings')) void goto('/settings?section=launcher');
    else if (hit('actions')) openMenu();
    else if (hit('op.copy') && target.selectionStart === target.selectionEnd && current)
      void run(current, 'copy');
    else if (
      k === 'tab' &&
      !ev.shiftKey &&
      value &&
      prefixes.some((p) => p.startsWith(value.toLowerCase()) && p !== value)
    )
      change(prefixes.find((p) => p.startsWith(value.toLowerCase())) || value);
    else if (hit('op.reveal') && current && disk(current)) void run(current, 'reveal');
    else if (k === 'enter' && !ev.ctrlKey && !ev.altKey && !ev.shiftKey) void run(current);
    else if (ev.altKey && /^[1-9]$/.test(k)) void run(rows[Number(k) - 1]);
    else if ((k === 'arrowdown' || k === 'arrowup') && rows.length) {
      const down = k === 'arrowdown';
      const start = current ? rows.indexOf(current) : down ? -1 : 0;
      select(rows[(start + (down ? 1 : -1) + rows.length) % rows.length]!.target);
    } else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  useEffect(() => {
    document.querySelector('.ls-menu [aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);
  const fileQuery = parsed.q;
  const minSize = presets.find((x) => x.bytes + 1 === fileQuery.min);
  const switchScope = (next: Kind | '') => {
    if (!pathScope(next)) {
      setArea(undefined);
      setFilters('');
      scan.reset();
    }
    change(changeScope(value, parsed.p, next));
    focus();
  };
  const setFilter = (op: Parameters<typeof changeFileFilter>[1], arg?: string) => {
    if (op === 'clear') {
      setArea(undefined);
      scan.reset();
    }
    setFilters(changeFileFilter(filters, op, arg));
    change(changeFileFilter(value, op));
    if (op !== 'after:') focus();
  };
  const applyArea = (next: SearchArea | undefined, ext?: string) => {
    let raw = pathScope(fileQuery.scope) ? value : changeScope(value, parsed.p, '');
    raw = changeFileFilter(raw, 'in:');
    if (ext !== undefined) {
      raw = changeFileFilter(raw, 'ext:');
      setFilters(changeFileFilter(filters, 'ext:', ext));
    }
    setArea(next);
    scan.reset();
    showArea(false);
    change(raw);
    requestAnimationFrame(focus);
  };
  const hints = prefixes.filter((p) => value && p.startsWith(value.toLowerCase()) && p !== value);
  const showError =
    error ||
    (fileQuery.directory && !localFolder(fileQuery.directory) ? t('badArea') : '') ||
    (!isTauriRuntime()
      ? t('unavailable')
      : parsed.q.scope === 'clip' && !c.clipboard
        ? t('denied')
        : failures.length
          ? t('partial') + ' · ' + failures.join(', ')
          : '');
  return (
    <section
      className={'ls ' + (overlay ? 'ls-overlay' : 'ls-main')}
      onKeyDownCapture={key}
      onCompositionStartCapture={() => {
        composing.current = true;
      }}
      onCompositionEndCapture={() => {
        composing.current = false;
      }}
    >
      {!overlay && (
        <header>
          <h1>{t('title')}</h1>
          <Button variant="outline" onClick={() => void openLauncher()}>
            <ArrowUpRight />
            {t('popup')} {hot?.registered && <kbd>{hot.accelerator}</kbd>}
          </Button>
        </header>
      )}
      <div className="ls-panel">
        <div className="ls-top">
          {overlay && (
            <span data-tauri-drag-region className="ls-grip" title={t('dragWindow')}>
              <GripHorizontal size={16} className="pointer-events-none" />
            </span>
          )}
          <SearchInput
            className="ls-input"
            id="ls-query"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            aria-label={t('title')}
            placeholder={t('placeholder')}
            value={value}
            maxLength={256}
            onValueChange={(v) => {
              setValue(v);
              if (!composing.current) typeQuery(v);
            }}
            debounceMs={0}
            onSearch={(s) => {
              if (s === value && s !== query) typeQuery(s);
            }}
            role="combobox"
            aria-expanded={!!rows.length}
            aria-controls="ls-results"
            aria-activedescendant={current ? 'ls-' + rows.indexOf(current) : undefined}
          />
          <Button
            className="ls-area-trigger"
            variant={activeArea ? 'secondary' : 'ghost'}
            size="sm"
            title={t('areaTitle')}
            aria-label={t('areaTitle')}
            aria-haspopup="dialog"
            onClick={() => showArea(true)}
          >
            <ListFilter />
            <span>{t('areaFilter')}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={t('preview')}
            aria-label={t('preview')}
            aria-pressed={preview && c.preview}
            disabled={!c.preview}
            onClick={() => toggle(!preview)}
          >
            <PanelRight />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={t('settings')}
            aria-label={t('settings')}
            onClick={() => void goto('/settings?section=launcher')}
          >
            <Settings2 />
          </Button>
        </div>
        <div className="ls-scopes">
          {[
            ...([''] as const),
            ...(['app', 'file', 'folder', 'command', 'setting'] as Kind[]).filter(
              (k) => !c.disabled.includes(k),
            ),
          ].map((k) => (
            <button
              key={k}
              aria-pressed={parsed.q.scope === k}
              onClick={() => {
                switchScope(k);
              }}
            >
              {k ? t('kind.' + k) : t('all')}
            </button>
          ))}
          <select
            aria-label={t('categories')}
            value={parsed.q.scope}
            onChange={(ev) => {
              switchScope(ev.target.value as Kind);
            }}
          >
            <option value="">{t('categories')}</option>
            {c.priority
              .filter((k) => !c.disabled.includes(k))
              .map((k) => (
                <option key={k} value={k}>
                  {t('kind.' + k)} · {prefix(k)}
                </option>
              ))}
          </select>
          {busy && <span role="status">{t('loading')}</span>}
        </div>
        {areaOpen && (
          <AreaDialog
            initial={activeArea}
            extension={fileQuery.ext}
            overlay={overlay}
            onApply={applyArea}
            onClose={() => {
              showArea(false);
              requestAnimationFrame(focus);
            }}
          />
        )}
        {activeArea && (
          <AreaBar
            area={activeArea}
            scan={scan}
            onEdit={() => showArea(true)}
            onScan={() =>
              localFolder(activeArea.path)
                ? applyArea({ ...activeArea, scan: true })
                : showArea(true)
            }
            onClear={() => applyArea(undefined)}
          />
        )}
        {(fileQuery.scope === 'file' ||
          (pathScope(fileQuery.scope) &&
            !!(
              activeArea ||
              fileQuery.category ||
              fileQuery.min ||
              fileQuery.max ||
              fileQuery.after ||
              fileQuery.before ||
              fileQuery.ext
            ))) && (
          <div className="ls-scopes ls-filters" role="group" aria-label={t('filterLabel')}>
            {fileQuery.ext && (
              <button
                type="button"
                onClick={() => setFilter('ext:')}
                aria-label={t('clearExtension')}
              >
                {fileQuery.ext} ×
              </button>
            )}
            <select
              aria-label={t('anyType')}
              value={fileQuery.category}
              onChange={(e) => setFilter('type:', e.target.value)}
            >
              <option value="">{t('anyType')}</option>
              {['doc', 'image', 'video', 'audio', 'archive', 'exe', 'code', 'config', 'other'].map(
                (x) => (
                  <option value={x} key={x}>
                    {t('types.' + x)}
                  </option>
                ),
              )}
            </select>
            <select
              aria-label={t('anySize')}
              value={minSize?.term ?? (fileQuery.min ? 'custom' : '')}
              onChange={(e) => setFilter('size>', e.target.value)}
            >
              <option value="">{t('anySize')}</option>
              {presets.map(({ bytes, term }) => (
                <option key={term} value={term}>
                  {t('larger', { size: formatFileSize(bytes, locale) })}
                </option>
              ))}
              {fileQuery.min > 0 && !minSize && (
                <option value="custom">
                  {t('larger', { size: formatFileSize(fileQuery.min - 1, locale) })}
                </option>
              )}
            </select>
            <label>
              {t('since')}{' '}
              <input
                type="date"
                value={
                  fileQuery.after ? new Date(fileQuery.after * 1000).toISOString().slice(0, 10) : ''
                }
                onChange={(e) => setFilter('after:', e.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={!area && !filters && changeFileFilter(value, 'clear') === value.trim()}
              onClick={() => setFilter('clear')}
            >
              {t('clearFilters')}
            </button>
          </div>
        )}
        {hot?.enabled && !hot.registered && (
          <button className="ls-alert" onClick={() => void goto('/settings?section=shortcuts')}>
            {t('conflict')}
          </button>
        )}
        {showError && (
          <p role="alert" className="ls-alert">
            {showError}
          </p>
        )}
        {selected && !picked && !busy && rows.length > 0 && (
          <p role="status" className="ls-hints">
            {t('selectionLost')}
          </p>
        )}
        {hints.length > 0 && (
          <div className="ls-hints">
            <kbd>Tab</kbd>
            {hints.map((h) => (
              <button
                key={h}
                onClick={() => {
                  change(h);
                  focus();
                }}
              >
                {h}
              </button>
            ))}
          </div>
        )}
        <div className="ls-body">
          <Results
            rows={rows}
            active={current}
            query={parsed.q.text}
            marks={marks}
            run={(e) => void run(e)}
            pick={menu ? undefined : (e) => select(e.target)}
          />
          {!rows.length && (
            <div className="ls-empty">
              <Search />
              <strong>
                {busy ||
                (activeArea?.scan && !scan.failed && (!scan.progress || scan.progress.busy))
                  ? t('loading')
                  : t('empty')}
              </strong>
              <p>
                {activeArea
                  ? activeArea.scan
                    ? t('emptyArea')
                    : t('indexedTip')
                  : parsed.q.scope === 'calc'
                    ? t('calcTip')
                    : t('syntax')}
              </p>
              <Button variant="outline" onClick={() => void goto('/settings?section=launcher')}>
                {t('manage')}
              </Button>
            </div>
          )}
          {menu && current ? (
            <aside className="ls-menu">
              {hotkey !== undefined ? (
                <>
                  <HotkeyRecorder
                    scope="context"
                    value={hotkey}
                    onCapture={assign}
                    onClear={() => assign('')}
                    onRecordingChange={(v) => useShortcutStore.getState().setRecording(v)}
                  />
                  <Button onClick={() => void run(current, 'save')}>{t('save')}</Button>
                </>
              ) : alias !== undefined ? (
                <>
                  <Input
                    autoFocus
                    value={alias}
                    maxLength={64}
                    placeholder={t('op.alias')}
                    onChange={(ev) => edit(ev.target.value)}
                  />
                  <Button onClick={() => void run(current, 'save')}>{t('save')}</Button>
                </>
              ) : (
                <>
                  <SearchInput
                    id="ls-action"
                    autoFocus
                    value={term}
                    onValueChange={(v) => {
                      filter(v);
                      move(0);
                    }}
                    placeholder={t('actions')}
                  />
                  {actions.map((a, i) => (
                    <button
                      key={a}
                      aria-selected={i === cursor}
                      role="option"
                      onClick={() => void run(current, a)}
                    >
                      {t(
                        a === 'copy' && disk(current)
                          ? 'op.copyPath'
                          : a === 'open' && current.kind === 'web'
                            ? 'op.searchWeb'
                            : 'op.' + a,
                      )}
                      <kbd>
                        {a === 'copy'
                          ? binding('op.copy')
                          : a === 'open'
                            ? '↵'
                            : a === 'reveal'
                              ? binding('op.reveal')
                              : ''}
                      </kbd>
                    </button>
                  ))}
                </>
              )}
            </aside>
          ) : (
            current &&
            preview &&
            c.preview &&
            (isMore ? (
              <aside className="ls-preview">
                <h3>{t('kind.' + current.kind)}</h3>
                <Button variant="outline" size="sm" onClick={() => void run(current)}>
                  {t('more')}
                  <kbd>↵</kbd>
                </Button>
              </aside>
            ) : (
              <Details e={current} />
            ))
          )}
        </div>
        <footer>
          <span className="flex-1 truncate" role="status">
            {c.incognito ? <ShieldCheck size={14} /> : null}{' '}
            {status?.busy
              ? t('indexing')
              : status?.paused
                ? t('paused')
                : c.incognito
                  ? t('incognito')
                  : t('keyboard')}
          </span>
          {current &&
            !isMore &&
            !['web', 'clip', 'calc', 'process', 'port'].includes(current.kind) && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t(mark?.fav ? 'op.unfav' : 'op.fav')}
                onClick={() => void run(current, mark?.fav ? 'unfav' : 'fav')}
              >
                <Star fill={mark?.fav ? 'currentColor' : 'none'} />
              </Button>
            )}
          <Button
            variant="ghost"
            size="sm"
            disabled={!current || isMore}
            onClick={() => (menu ? closeMenu() : openMenu())}
          >
            <Ellipsis />
            {t('actions')}
            {binding('actions') && <kbd>{binding('actions')}</kbd>}
          </Button>
          <Button size="sm" disabled={!current} onClick={() => void run(current)}>
            {t(
              isMore
                ? 'more'
                : current?.kind === 'calc'
                  ? 'op.copy'
                  : current?.kind === 'web'
                    ? 'op.searchWeb'
                    : 'op.open',
            )}{' '}
            ↵
          </Button>
        </footer>
      </div>
      {!overlay && (
        <div className="ls-help">
          <p>{t('syntax')}</p>
          <p>{t('calcTip')}</p>
          <p>{t('filters')}</p>
        </div>
      )}
      <DangerDialog
        open={!!admin}
        title={t('op.admin')}
        description={admin?.target}
        onOpenChange={(v) => {
          if (!v) confirm(undefined);
        }}
        onConfirm={async () => {
          await run(admin, 'elevate');
          confirm(undefined);
        }}
      />
    </section>
  );
}
