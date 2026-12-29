import { checkShortcut } from './custom';
import { HotkeyRecorder } from '@/components/shortcuts/HotkeyRecorder';
import { matchesKeyboardEvent } from '@/shared/shortcuts';
import { loadI18nNamespaces, I18N_NAMESPACES, translateDynamicKey as tr } from '@/i18n';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ArrowUpRight,
  Ellipsis,
  GripHorizontal,
  ListFilter,
  PanelRight,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Star,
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
  operation,
  type Entry,
  type Hit,
  type Kind,
  type Status,
} from '@/shared/ipc/launcher';
import {
  bestMatches,
  changeFileFilter,
  changeScope,
  config,
  entryId,
  formatPathArg,
  groups,
  hitId,
  isCurrentBatch,
  isSubdirectoryOf,
  localFolder,
  parse,
  pathScope,
  prefix,
  prefixes,
  providers,
  shortenPath,
  removeSpan,
  resetProviders,
  resolveMultipleInText,
  runProvider,
  selectActiveRow,
  selectProviders,
  type ProviderBatch,
  type SearchArea,
} from './providers';
import {
  findAliasConflict,
  frequent,
  moveFavorite,
  readMarks,
  record,
  splitMarks,
  updateMark,
} from './history';
import { disk, execute, LauncherLocateError, main } from './action';
import { useAreaScan } from './useAreaScan';
import {
  AreaBar,
  AreaDialog,
  ConditionBar,
  type ConditionChip,
  type FilterDraft,
  type LocationsInfo,
} from './SearchArea';
import { Details, Results, type DisplayRow } from './Results';
import { beginTimingSession, commitTimingSession, noteTimingBatch } from './diagnostics';
import './launcher.css';

let requestId = Date.now() * 1000;
const getQueryInput = () => document.querySelector<HTMLInputElement>('#ls-query');
const focusQuery = (cursor?: number) => {
  const input = getQueryInput();
  if (!input) return;
  input.focus();
  if (typeof cursor === 'number') {
    const pos = Math.max(0, Math.min(input.value.length, cursor));
    try {
      input.setSelectionRange(pos, pos);
    } catch {
      // Ignore selection range errors on unsupported inputs.
    }
  }
};

function formatBytesInput(bytes: number): string {
  if (bytes <= 0) return '';
  if (bytes % 1073741824 === 0) return `${bytes / 1073741824}GiB`;
  if (bytes % 1048576 === 0) return `${bytes / 1048576}MiB`;
  if (bytes % 1024 === 0) return `${bytes / 1024}KiB`;
  return `${bytes}B`;
}

export default function Launcher({ overlay = false }: { overlay?: boolean }) {
  const { t: translate, i18n } = useTranslation('launcher');
  const t = translate as unknown as (key: string, opts?: Record<string, unknown>) => string;
  const locale = useLocaleStore((s) => s.formattingLocale);
  const raw = useSettingsStore((s) => s.moduleSettings.launcher);
  const developerModeEnabled = useSettingsStore((s) => s.developer.developerModeEnabled);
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
  const [panelNameOnly, setPanelNameOnly] = useState(false);
  const [filters, setFilters] = useState('');
  const [areaOpen, showArea] = useState(false);
  const [locations, setLocations] = useState<LocationsInfo>();

  const [status, setStatus] = useState<Status>();
  const [marks, setMarks] = useState(() => readMarks(c.days));

  // Per-provider batch map keyed by provider ID for the active query.
  const [batchState, setBatchState] = useState<{
    queryId: number;
    batches: Record<string, ProviderBatch>;
  }>({ queryId: 0, batches: {} });
  const [selectedId, setSelectedId] = useState('');
  const [selectionLocked, setSelectionLocked] = useState(false);
  const [more, expand] = useState<Kind[]>([]);
  const [pendingQuery, setPendingQuery] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [retryRow, setRetryRow] = useState<DisplayRow>();
  const [menu, show] = useState(false);
  const [inspectReason, setInspectReason] = useState(false);
  const [narrowPreviewOpen, setNarrowPreviewOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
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
  const activeQueryIdRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeContextRef = useRef<{
    parsed: ReturnType<typeof parse>;
    c: typeof c;
    saved?: Entry[];
    revision?: number;
  } | null>(null);

  const containerRef = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const check = () => setNarrow(node.clientWidth <= 680);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(check);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const change = useCallback((s: string, nextCursor?: number) => {
    setValue(s);
    setQuery({ text: s });
    setSelectedId('');
    setSelectionLocked(false);
    show(false);
    setInspectReason(false);
    setNarrowPreviewOpen(false);
    assign(undefined);
    edit(undefined);
    expand([]);
    setError('');
    setRetryRow(undefined);
    if (typeof nextCursor === 'number') {
      requestAnimationFrame(() => focusQuery(nextCursor));
    }
  }, []);

  const closeMenu = () => {
    show(false);
    assign(undefined);
    edit(undefined);
    filter('');
    move(0);
    requestAnimationFrame(() => focusQuery());
  };

  const hide = () => (overlay ? control('hide') : Promise.resolve());
  const goto = async (path: string) => {
    await hide();
    await main(path);
  };

  // Immediately clear clipboard hits & abort pending clipboard requests if permission revoked or incognito enabled.
  useEffect(() => {
    if (!c.clipboard || c.incognito) {
      resetProviders('clip');
    }
  }, [c.clipboard, c.incognito]);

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
      focusQuery();
      return;
    }
    const unlisten = getCurrentWindow().onFocusChanged(({ payload }) => {
      setVisible(payload);
      if (payload) {
        change(c.scope);
        setMarks(readMarks(c.days));
        requestAnimationFrame(() => focusQuery());
      } else {
        activeAbortRef.current?.abort();
        change('');
        setArea(undefined);
        setPanelNameOnly(false);
        setFilters('');
        showArea(false);
        setBatchState({ queryId: 0, batches: {} });
        confirm(undefined);
        resetProviders();
      }
    });
    focusQuery();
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
    void operation<LocationsInfo>('locations', '')
      .then((info) => {
        if (live) setLocations(info);
      })
      .catch(() => {});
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

  const effectiveArea = useMemo(
    () =>
      area
        ? { ...area, nameOnly: panelNameOnly || area.nameOnly }
        : panelNameOnly
          ? { path: '', shallow: false, scan: false, nameOnly: true }
          : undefined,
    [area, panelNameOnly],
  );
  const parsed = useMemo(
    () => parse(request.text, c, ranking, ++requestId, effectiveArea, filters),
    [request, c, ranking, effectiveArea, filters],
  );

  const hasIssues = parsed.issues.length > 0;
  const busy = pendingQuery === parsed.q.id;
  const activeArea = useMemo<SearchArea | undefined>(
    () =>
      parsed.q.directory
        ? area?.path.toLowerCase() === parsed.q.directory
          ? {
              ...area,
              shallow: Boolean(parsed.q.shallow),
              excludeDirs: parsed.q.excludeDirs,
            }
          : {
              path: localFolder(parsed.q.directory) || parsed.q.directory,
              shallow: Boolean(parsed.q.shallow),
              scan: false,
              excludeDirs: parsed.q.excludeDirs,
            }
        : undefined,
    [parsed.q, area],
  );

  const scan = useAreaScan(visible && !hasIssues ? activeArea : undefined, parsed.q.excludeDirs);

  const typeQuery = (text: string) => {
    if (area || filters || panelNameOnly) {
      const manual = parse(text, c, {}, 0).q;
      if (!pathScope(manual.scope)) {
        setFilters('');
        setArea(undefined);
        setPanelNameOnly(false);
        scan.reset();
      } else if (manual.directory && area && manual.directory !== area.path.toLowerCase()) {
        setArea(undefined);
        scan.reset();
      }
    }
    change(text);
  };

  const hasQuery = !!(query.trim() || parsed.q.directory || filters || parsed.hasFileFilters);

  const providerSelection = useMemo(
    () =>
      selectProviders({
        ...parsed,
        c,
        signal: new AbortController().signal,
        saved,
      }),
    [parsed, c, saved],
  );

  // Main query dispatch effect (does NOT re-run all providers on area scan progress!).
  useLayoutEffect(() => {
    if (!visible || !ready) return;
    activeQueryIdRef.current = parsed.q.id;
    activeAbortRef.current?.abort();
    const abort = new AbortController();
    activeAbortRef.current = abort;
    const signal = abort.signal;
    const context = { ...parsed, c, signal, saved };
    activeContextRef.current = { parsed, c, saved, revision: status?.revision };

    const { active } = providerSelection;
    if (active.length === 0) return () => abort.abort();

    const debounceMs = parsed.q.scope || !query ? 0 : 12;
    const session = beginTimingSession(
      parsed.q.id,
      overlay ? 'launcher' : 'main',
      parsed.q.scope,
      debounceMs,
    );

    const timer = setTimeout(() => {
      if (signal.aborted) return;
      setPendingQuery(parsed.q.id);
      const collected: Record<string, ProviderBatch> = {};
      // Merge only new batches. A later source must not roll back an incremental directory scan.
      const pending: Record<string, ProviderBatch> = {};
      const publish = () => {
        if (signal.aborted || activeQueryIdRef.current !== parsed.q.id) return;
        const additions = { ...pending };
        for (const key of Object.keys(additions)) delete pending[key];
        setBatchState((prev) => ({
          queryId: parsed.q.id,
          batches: prev.queryId === parsed.q.id ? { ...prev.batches, ...additions } : additions,
        }));
      };
      let delay: ReturnType<typeof setTimeout> | undefined;

      void Promise.all(
        active.map(async (p) => {
          const batch = await runProvider(p, context, status?.revision);
          if (signal.aborted || !isCurrentBatch(batch, activeQueryIdRef.current)) return;
          collected[p.id] = batch;
          pending[p.id] = batch;
          const hasRealApp = batch.hits.some((h) => h.entry.kind === 'app');
          const hasRealFile = batch.hits.some(
            (h) => h.entry.kind === 'file' || h.entry.kind === 'folder',
          );
          if (batch.hits.length > 0) {
            noteTimingBatch(session, hasRealApp, hasRealFile);
          }
          // Fast-path apps/calc/tools publish immediately; slower batches coalesce briefly.
          if (p.id === 'apps' || p.id === 'names' || p.id === 'calc') {
            publish();
          } else if (hasQuery && batch.hits.some((h) => h.entry.kind !== 'web') && !delay) {
            delay = setTimeout(() => {
              delay = undefined;
              publish();
            }, 25);
          }
        }),
      ).then(() => {
        clearTimeout(delay);
        if (signal.aborted || activeQueryIdRef.current !== parsed.q.id) return;
        publish();
        setPendingQuery(null);
        const totalHits = Object.values(collected).reduce((acc, b) => acc + b.hits.length, 0);
        const anyError = Object.values(collected).some(
          (b) => b.status === 'error' || b.status === 'timeout',
        );
        commitTimingSession(session, developerModeEnabled, {
          candidateCount: totalHits,
          zeroResult: totalHits === 0,
          indexCount: status?.count ?? 0,
          status: anyError ? 'partial' : 'ok',
        });
      });
    }, debounceMs);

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
    status?.count,
    i18n.language,
    saved,
    overlay,
    developerModeEnabled,
    providerSelection,
  ]);

  // Refresh ONLY the `paths` provider when temporary area scan yields incremental results.
  const hasScanProgress = scan.progress !== undefined;
  const scanCount = scan.progress?.count;
  const scanBusy = scan.progress?.busy;
  useEffect(() => {
    if (!visible || !ready || !activeArea?.scan || !hasScanProgress) return;
    const snap = activeContextRef.current;
    if (!snap || snap.parsed.issues.length > 0 || activeQueryIdRef.current !== snap.parsed.q.id) {
      return;
    }
    const pathsProvider = providers().find((p) => p.id === 'paths');
    if (!pathsProvider) return;
    const abort = new AbortController();
    const ctx = { ...snap.parsed, c: snap.c, saved: snap.saved, signal: abort.signal };
    if (!pathsProvider.supports(ctx)) return;
    void runProvider(pathsProvider, ctx, snap.revision).then((batch) => {
      if (abort.signal.aborted || !isCurrentBatch(batch, activeQueryIdRef.current)) return;
      setBatchState((prev) =>
        prev.queryId === snap.parsed.q.id
          ? { queryId: prev.queryId, batches: { ...prev.batches, paths: batch } }
          : prev,
      );
    });
    return () => abort.abort();
  }, [visible, ready, activeArea?.scan, hasScanProgress, scanCount, scanBusy]);

  const retryProvider = useCallback(async (providerId: string) => {
    const snap = activeContextRef.current;
    if (!snap || activeQueryIdRef.current !== snap.parsed.q.id) return;
    const targetProvider = providers().find((p) => p.id === providerId);
    if (!targetProvider) return;
    const abort = new AbortController();
    const ctx = { ...snap.parsed, c: snap.c, saved: snap.saved, signal: abort.signal };
    const batch = await runProvider(targetProvider, ctx, snap.revision);
    if (abort.signal.aborted || !isCurrentBatch(batch, activeQueryIdRef.current)) return;
    setBatchState((prev) =>
      prev.queryId === snap.parsed.q.id
        ? { queryId: prev.queryId, batches: { ...prev.batches, [providerId]: batch } }
        : prev,
    );
  }, []);

  const isStale = batchState.queryId !== parsed.q.id;
  const hits = useMemo(
    () =>
      isStale || hasIssues || !visible || !providerSelection.active.length
        ? []
        : Object.values(batchState.batches).flatMap((b) => b.hits),
    [batchState.batches, isStale, hasIssues, visible, providerSelection],
  );
  const failedBatches = useMemo(
    () =>
      isStale
        ? []
        : Object.values(batchState.batches).filter(
            (b) => b.status === 'error' || b.status === 'timeout',
          ),
    [batchState.batches, isStale],
  );
  const truncatedBatches = useMemo(
    () =>
      isStale ? [] : Object.values(batchState.batches).filter((b) => b.status === 'truncated'),
    [batchState.batches, isStale],
  );

  const sorted = useMemo(() => groups(hits, c), [hits, c]);
  const hitById = useMemo(() => {
    const map = new Map<string, Hit>();
    for (const [, list] of sorted) {
      for (const h of list) {
        map.set(hitId(h), h);
      }
    }
    return map;
  }, [sorted]);

  const rows = useMemo((): DisplayRow[] => {
    if (!hasQuery) {
      const entries = sorted.flatMap(([, list]) => list.map((h) => h.entry));
      const pinned: Entry[] = [];
      const starred: Entry[] = [];
      const latest: Entry[] = [];
      const quick: Entry[] = [];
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
      const ordered = [
        ...pinned,
        ...starred,
        ...common.map((e) => ({ ...e, section: 'frequent' })),
        ...latest.filter((e) => !common.includes(e)).slice(0, 12),
        ...quick,
      ];
      return ordered.map((e) => {
        const id = entryId(e);
        return { id, entry: e, hit: hitById.get(id) };
      });
    }

    const top = bestMatches(sorted, c);
    const topIds = new Set(top.map((e) => entryId(e)));
    const grouped: DisplayRow[] = sorted.flatMap(([kind, list]) => {
      const limit = c.limits?.[kind] || c.limit;
      const values: DisplayRow[] = list.map((h) => ({ id: hitId(h), entry: h.entry, hit: h }));
      // Keep locked selection visible if late batches push it past the collapsed limit.
      if (
        values.length <= limit ||
        more.includes(kind) ||
        (selectedId && values.findIndex((r) => r.id === selectedId) >= limit)
      )
        return values;
      return [
        ...values.slice(0, limit),
        {
          id: 'more:' + kind,
          entry: { kind, name: t('more'), target: 'more:' + kind, detail: '' },
        },
      ];
    });
    if (!top.length) return grouped;
    return [
      ...top.map((e) => {
        const id = entryId(e);
        return { id, entry: { ...e, section: 'bestMatches' }, hit: hitById.get(id) };
      }),
      ...grouped.filter((r) => !topIds.has(r.id)),
    ];
  }, [sorted, more, c, t, hasQuery, marks, selectedId, hitById]);

  const currentRow = selectActiveRow(
    rows,
    parsed.q.id,
    batchState.queryId,
    selectionLocked ? selectedId : undefined,
  );
  const current = currentRow?.entry;
  const currentHit = currentRow?.hit;
  const isMore = current?.target.startsWith('more:');
  const mark = current ? marks[current.target] : undefined;

  const actions = current
    ? [
        'open',
        'copy',
        ...(currentHit && hasQuery ? ['inspectReason'] : []),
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

  const run = async (rowSnapshot: DisplayRow | undefined, op = 'open') => {
    const e = rowSnapshot?.entry;
    if (!rowSnapshot || !e || running.current || value !== query || composing.current || hasIssues)
      return;
    // Stale results from a superseded query can never execute.
    if (batchState.queryId !== parsed.q.id) return;
    // Web fallback never steals Enter while local providers are still running.
    if (busy && e.kind === 'web' && !selectionLocked) return;

    // Ensure snapshot is still in the active result list (never fall back to rows[0]).
    if (
      !e.target.startsWith('more:') &&
      op !== 'hotkeyShortcut' &&
      !rows.some((r) => r.id === rowSnapshot.id)
    ) {
      setError(t('selectionLost'));
      return;
    }

    if (e.target.startsWith('more:')) {
      const batch = sorted.find(([k]) => k === e.kind)?.[1];
      const next = batch?.[c.limits?.[e.kind] || c.limit];
      expand((old) => [...old, e.kind]);
      if (next) {
        setSelectedId(hitId(next));
        setSelectionLocked(true);
      }
      focusQuery();
      return;
    }

    const id = e.target;
    const m = marks[id] || {};
    if (op === 'inspectReason') {
      show(false);
      toggle(true);
      setInspectReason(true);
      if (narrow) setNarrowPreviewOpen(true);
      return;
    }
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
      show(true);
      return;
    }
    if (op === 'save' && alias !== undefined && alias.trim()) {
      const conflict = findAliasConflict(alias, id, marks, c.custom);
      if (conflict) {
        setError(t('aliasConflict', { alias: alias.trim(), owner: conflict.owner }));
        return;
      }
    }
    if (op === 'continue') {
      change('=' + e.name);
      requestAnimationFrame(() => focusQuery());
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
        if (op === 'hide') {
          setSelectedId('');
          setSelectionLocked(false);
        }
        closeMenu();
        setError('');
        return;
      }
      setError('');
      setRetryRow(undefined);
      const effectiveOp =
        op === 'elevate'
          ? 'admin'
          : op === 'hotkeyShortcut' || (op === 'open' && disk(e))
            ? c.defaultAction
            : op;
      await execute(e, c, effectiveOp);
      if (!op.startsWith('copy')) await record(c, e).catch(() => setError(t('historyFailed')));
      closeMenu();
      await hide();
    } catch (err) {
      if (err instanceof LauncherLocateError) {
        setRetryRow(rowSnapshot);
        setError(t('locateFailed.' + err.reason));
      } else {
        const code = (err as { code?: string }).code;
        if (code !== 'CANCELLED') setError(code ? tr('errors:codes.' + code) : t('failed'));
      }
    } finally {
      running.current = false;
    }
  };

  const openMenu = () => {
    if (!currentRow || isMore) return;
    setSelectedId(currentRow.id);
    setSelectionLocked(true);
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
      else if (narrow && narrowPreviewOpen) {
        setNarrowPreviewOpen(false);
        setInspectReason(false);
        requestAnimationFrame(() => focusQuery());
      } else if (inspectReason) {
        setInspectReason(false);
        requestAnimationFrame(() => focusQuery());
      } else if (overlay) void hide();
      else change('');
      return;
    }
    if (target.tagName !== 'INPUT') return;
    if (menu) {
      if (alias !== undefined) {
        if (k === 'enter' && !ev.repeat) void run(currentRow, 'save');
        return;
      }
      if (k === 'enter' || k === 'arrowdown' || k === 'arrowup') {
        ev.preventDefault();
        ev.stopPropagation();
        if (k === 'enter') {
          if (!ev.repeat && actions[cursor]) void run(currentRow, actions[cursor]);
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
    if (mapped && !ev.repeat) {
      const restoredEntry = saved?.find((e) => e.target === mapped[0]);
      if (mapped[1].reference && (!restoredEntry || c.disabled.includes(restoredEntry.kind))) {
        setError(t('restoreFailed'));
      } else {
        const entry = restoredEntry ?? {
          kind: 'app' as const,
          target: mapped[0],
          name: mapped[0],
          detail: '',
        };
        void run({ id: entryId(entry), entry }, 'hotkeyShortcut');
      }
    } else if (shortcut && !ev.repeat && !c.disabled.includes('custom')) {
      const entry: Entry = {
        name: shortcut.name,
        kind: 'custom',
        target: 'user:' + shortcut.id,
        detail: shortcut.description,
      };
      void run({ id: entryId(entry), entry }, 'hotkeyShortcut');
    } else if (hit('settings')) void goto('/settings?section=launcher');
    else if (hit('actions')) openMenu();
    else if (
      hit('op.copy') &&
      target.selectionStart === target.selectionEnd &&
      currentRow &&
      !ev.repeat
    )
      void run(currentRow, 'copy');
    else if (
      k === 'tab' &&
      !ev.shiftKey &&
      value &&
      prefixes.some((p) => p.startsWith(value.toLowerCase()) && p !== value)
    )
      change(prefixes.find((p) => p.startsWith(value.toLowerCase())) || value);
    else if (hit('op.reveal') && currentRow && current && disk(current) && !ev.repeat)
      void run(currentRow, 'reveal');
    else if (k === 'enter' && !ev.ctrlKey && !ev.altKey && !ev.shiftKey) {
      if (!ev.repeat) void run(currentRow);
    } else if (ev.altKey && /^[1-9]$/.test(k)) {
      if (!ev.repeat) {
        const slotRow = rows[Number(k) - 1];
        if (slotRow) void run(slotRow);
      }
    } else if ((k === 'arrowdown' || k === 'arrowup') && rows.length) {
      const down = k === 'arrowdown';
      const start = currentRow ? rows.findIndex((r) => r.id === currentRow.id) : down ? -1 : 0;
      const next = rows[(start + (down ? 1 : -1) + rows.length) % rows.length]!;
      setSelectedId(next.id);
      setSelectionLocked(true);
    } else return;
    ev.preventDefault();
    ev.stopPropagation();
  };

  useEffect(() => {
    document.querySelector('.ls-menu [aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const fileQuery = parsed.q;

  const switchScope = (next: Kind | '') => {
    if (!pathScope(next)) {
      setArea(undefined);
      setPanelNameOnly(false);
      setFilters('');
      scan.reset();
    }
    change(changeScope(value, parsed.p, next));
    focusQuery();
  };

  const clearAllFilters = () => {
    setArea(undefined);
    setPanelNameOnly(false);
    setFilters('');
    scan.reset();
    change(changeFileFilter(value, 'clear'));
    focusQuery();
  };

  const removeLastCondition = () => {
    const last = parsed.conditions[parsed.conditions.length - 1];
    if (last) {
      if (last.fromText) {
        const curPos = getQueryInput()?.selectionStart ?? undefined;
        const { text: nextText, cursor: nextCursor } = removeSpan(
          value,
          last.start,
          last.end,
          curPos,
        );
        if (last.op === 'in:') {
          setArea(undefined);
          scan.reset();
          setFilters((prev) => changeFileFilter(prev, 'in:'));
          change(changeFileFilter(nextText, 'in:'), nextCursor);
        } else {
          change(nextText, nextCursor);
        }
      } else {
        setFilters((prev) => changeFileFilter(prev, last.op));
        if (last.op === 'in:') {
          setArea(undefined);
          scan.reset();
        }
      }
      return;
    }
    if (area) {
      setArea(undefined);
      scan.reset();
    }
  };

  const applyFilterDraft = (draft: FilterDraft) => {
    let rawNext = pathScope(fileQuery.scope) ? value : changeScope(value, parsed.p, '');
    // Strip filter tokens from raw input that are now controlled cleanly via panel/filters.
    for (const op of [
      'in:',
      '-in:',
      'depth:',
      'ext:',
      'type:',
      'size>',
      'size<',
      'after:',
      'before:',
    ] as const) {
      rawNext = changeFileFilter(rawNext, op);
    }
    if (!draft.nameOnly && fileQuery.nameOnly) {
      rawNext = changeFileFilter(rawNext, 'name:');
    }
    setPanelNameOnly(draft.nameOnly);

    const panelParts: string[] = [];
    if (draft.exts.length > 0) {
      panelParts.push('ext:' + draft.exts.map((e) => e.replace(/^\./, '')).join(','));
    }
    if (draft.category) panelParts.push('type:' + draft.category);
    if (draft.minSize) panelParts.push('size>' + draft.minSize);
    if (draft.maxSize) panelParts.push('size<' + draft.maxSize);
    if (draft.after) panelParts.push('after:' + draft.after);
    if (draft.before) panelParts.push('before:' + draft.before);
    if (draft.area?.path) {
      for (const ex of draft.excludeDirs) {
        panelParts.push('-in:' + formatPathArg(ex));
      }
    }

    setArea(draft.area);
    setFilters(panelParts.join(' '));
    showArea(false);
    change(rawNext);
    requestAnimationFrame(() => focusQuery());
  };

  const currentDraft: FilterDraft = useMemo(
    () => ({
      area: activeArea,
      exts: fileQuery.exts ?? (fileQuery.ext ? [fileQuery.ext] : []),
      excludeDirs: fileQuery.excludeDirs ?? [],
      nameOnly: Boolean(fileQuery.nameOnly),
      category: fileQuery.category,
      minSize: fileQuery.min > 0 ? formatBytesInput(fileQuery.min - 1) : '',
      maxSize: fileQuery.maxExclusive ? formatBytesInput(fileQuery.maxExclusive) : '',
      after: fileQuery.after ? new Date(fileQuery.after * 1000).toISOString().slice(0, 10) : '',
      before: fileQuery.before ? new Date(fileQuery.before * 1000).toISOString().slice(0, 10) : '',
    }),
    [activeArea, fileQuery],
  );

  // Build active condition chips for the single-row condition bar.
  const conditionChips = useMemo((): ConditionChip[] => {
    const chips: ConditionChip[] = [];
    const removeOp = (op: Parameters<typeof changeFileFilter>[1]) => {
      const curPos = getQueryInput()?.selectionStart ?? undefined;
      if (op === 'in:') {
        setArea(undefined);
        scan.reset();
      }
      setFilters((prev) => changeFileFilter(prev, op));
      change(changeFileFilter(value, op), curPos);
    };

    if (activeArea) {
      chips.push({
        id: 'chip-in',
        label: shortenPath(activeArea.path),
        title: activeArea.path,
        onRemove: () => removeOp('in:'),
      });
      chips.push({
        id: 'chip-depth',
        label: activeArea.shallow ? t('directOnly') : t('recursive'),
        onRemove: () => {
          if (activeArea.shallow) {
            setArea(area ? { ...area, shallow: false } : undefined);
            setFilters((prev) => changeFileFilter(prev, 'depth:'));
            change(changeFileFilter(value, 'depth:'));
          } else {
            change(changeFileFilter(value, 'depth:', '1'));
          }
        },
      });
    }
    if (fileQuery.excludeDirs?.length) {
      for (const dir of fileQuery.excludeDirs) {
        const display = localFolder(dir) || dir;
        chips.push({
          id: 'chip-ex-' + dir,
          label: '-' + shortenPath(display),
          title: t('excludedDirTitle', { path: display }),
          onRemove: () => {
            const cond = parsed.conditions.find(
              (item) => item.op === '-in:' && item.value.toLowerCase() === dir,
            );
            if (cond?.fromText) {
              const curPos = getQueryInput()?.selectionStart ?? undefined;
              const { text: nextText, cursor: nextCursor } = removeSpan(
                value,
                cond.start,
                cond.end,
                curPos,
              );
              change(nextText, nextCursor);
            }
            const remaining = (fileQuery.excludeDirs ?? []).filter((d) => d !== dir);
            setArea((prev) => (prev ? { ...prev, excludeDirs: remaining } : prev));
            setFilters((prev) => {
              let cleaned = changeFileFilter(prev, '-in:');
              for (const keep of remaining) {
                cleaned = [cleaned, '-in:' + formatPathArg(localFolder(keep) || keep)]
                  .filter(Boolean)
                  .join(' ');
              }
              return cleaned;
            });
          },
        });
      }
    }
    const exts = fileQuery.exts?.length ? fileQuery.exts : fileQuery.ext ? [fileQuery.ext] : [];
    if (exts.length > 0) {
      chips.push({
        id: 'chip-ext',
        label: exts.map((x) => x.replace(/^\./, '').toUpperCase()).join(' / '),
        onRemove: () => removeOp('ext:'),
      });
    }
    if (fileQuery.nameOnly) {
      chips.push({
        id: 'chip-name',
        label: t('nameOnlyChip'),
        onRemove: () => {
          setPanelNameOnly(false);
          removeOp('name:');
        },
      });
    }
    if (fileQuery.category) {
      chips.push({
        id: 'chip-type',
        label: t('types.' + fileQuery.category),
        onRemove: () => removeOp('type:'),
      });
    }
    if (fileQuery.min > 0) {
      chips.push({
        id: 'chip-min',
        label: `> ${formatFileSize(fileQuery.min - 1, locale)}`,
        onRemove: () => removeOp('size>'),
      });
    }
    if (fileQuery.maxExclusive && fileQuery.maxExclusive > 0) {
      chips.push({
        id: 'chip-max',
        label: `< ${formatFileSize(fileQuery.maxExclusive, locale)}`,
        onRemove: () => removeOp('size<'),
      });
    }
    if (fileQuery.after > 0) {
      chips.push({
        id: 'chip-after',
        label: `≥ ${new Date(fileQuery.after * 1000).toISOString().slice(0, 10)} UTC`,
        onRemove: () => removeOp('after:'),
      });
    }
    if (fileQuery.before > 0) {
      chips.push({
        id: 'chip-before',
        label: `< ${new Date(fileQuery.before * 1000).toISOString().slice(0, 10)} UTC`,
        onRemove: () => removeOp('before:'),
      });
    }
    return chips;
  }, [activeArea, area, fileQuery, parsed.conditions, value, locale, t, change, scan]);

  const activeFileSources = useMemo(() => {
    const list = [t('localIndexSource')];
    if (!isStale)
      for (const source of ['Windows Search', 'Everything']) {
        const batch = batchState.batches[source];
        if (batch && (batch.status === 'ok' || batch.status === 'truncated')) list.push(source);
      }
    return list;
  }, [batchState.batches, isStale, t]);

  const coveredByIndex = useMemo(() => {
    if (
      !activeArea ||
      !status ||
      status.busy ||
      status.paused ||
      status?.capped ||
      (status?.errors ?? 0) > 0
    )
      return false;
    const roots = locations?.indexedRoots ?? [];
    const target = activeArea.path.toLowerCase();
    return roots.some((root) => {
      const norm = localFolder(root).toLowerCase();
      return norm === target || isSubdirectoryOf(target, norm);
    });
  }, [activeArea, locations?.indexedRoots, status]);

  const hints = prefixes.filter((p) => value && p.startsWith(value.toLowerCase()) && p !== value);
  const unavailableReason =
    providerSelection.active.length === 0 && providerSelection.unavailable.length > 0
      ? t(providerSelection.unavailable[0]!.availability.reasonKey)
      : '';

  const showError =
    error ||
    (!isTauriRuntime()
      ? t('unavailable')
      : parsed.q.scope === 'clip' && !c.clipboard
        ? t('denied')
        : unavailableReason);

  const showPreviewPane = Boolean(current && preview && c.preview && !menu);
  const showNarrowSinglePreview = narrow && showPreviewPane && narrowPreviewOpen;

  return (
    <section
      ref={containerRef}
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
            maxLength={512}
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
            aria-activedescendant={
              currentRow ? 'ls-' + rows.findIndex((r) => r.id === currentRow.id) : undefined
            }
          />
          <Button
            className="ls-area-trigger"
            variant={conditionChips.length > 0 ? 'secondary' : 'ghost'}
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
            onClick={() => {
              if (narrow && current) {
                setNarrowPreviewOpen((prev) => !prev);
              } else {
                toggle(!preview);
              }
            }}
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
            initial={currentDraft}
            overlay={overlay}
            onApply={applyFilterDraft}
            onClose={() => {
              showArea(false);
              requestAnimationFrame(() => focusQuery());
            }}
          />
        )}
        <ConditionBar
          chips={conditionChips}
          onOpenPanel={() => showArea(true)}
          onClearAll={clearAllFilters}
        />
        {activeArea && !hasIssues && (
          <AreaBar
            area={activeArea}
            scan={scan}
            sources={activeFileSources}
            coveredByIndex={coveredByIndex}
            onEdit={() => showArea(true)}
            onScan={() =>
              activeArea.scan
                ? scan.reset()
                : localFolder(activeArea.path)
                  ? applyFilterDraft({ ...currentDraft, area: { ...activeArea, scan: true } })
                  : showArea(true)
            }
            onClear={() => applyFilterDraft({ ...currentDraft, area: undefined, excludeDirs: [] })}
          />
        )}
        {hasIssues && (
          <div role="alert" className="ls-issue-bar">
            {parsed.issues.slice(0, 2).map((issue, idx) => (
              <div key={issue.code + ':' + idx} className="ls-issue-row">
                <span>
                  {t('issue.' + issue.code)}
                  {issue.fragment ? (
                    <>
                      {' '}
                      <code>{issue.fragment}</code>
                    </>
                  ) : null}
                </span>
                <div className="ls-issue-actions">
                  {issue.code === 'multipleIn' &&
                    issue.choices?.map((choice) => (
                      <Button
                        key={choice}
                        size="sm"
                        variant="outline"
                        onClick={() => change(resolveMultipleInText(value, choice))}
                      >
                        {shortenPath(choice)}
                      </Button>
                    ))}
                  {issue.end > issue.start && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const { text: nextText, cursor: nextCursor } = removeSpan(
                          value,
                          issue.start,
                          issue.end,
                          getQueryInput()?.selectionStart ?? undefined,
                        );
                        change(nextText, nextCursor);
                      }}
                    >
                      {t('removeInvalidCondition')}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={clearAllFilters}>
                    {t('clearFilters')}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        {hot?.enabled && !hot.registered && (
          <button className="ls-alert" onClick={() => void goto('/settings?section=shortcuts')}>
            {t('conflict')}
          </button>
        )}
        {showError && (
          <div role="alert" className="ls-alert ls-alert-row">
            <span>{showError}</span>
            {retryRow && (
              <Button size="sm" variant="outline" onClick={() => void run(retryRow)}>
                <RefreshCw size={12} />
                {t('retry')}
              </Button>
            )}
          </div>
        )}
        {failedBatches.length > 0 && (
          <div role="status" className="ls-source-notice">
            <span>
              {t('partial')} ·{' '}
              {failedBatches
                .map((b) =>
                  b.status === 'timeout' ? `${b.providerId} (${t('sourceTimeout')})` : b.providerId,
                )
                .join(', ')}
            </span>
            {failedBatches.map((b) => (
              <Button
                key={b.providerId}
                size="sm"
                variant="outline"
                onClick={() => void retryProvider(b.providerId)}
              >
                <RefreshCw size={12} />
                {t('retrySource', { source: b.providerId })}
              </Button>
            ))}
          </div>
        )}
        {truncatedBatches.length > 0 && (
          <div role="status" className="ls-source-notice">
            <span>
              {t('sourceTruncated', {
                sources: truncatedBatches.map((b) => b.providerId).join(', '),
              })}
            </span>
          </div>
        )}
        {selectionLocked && !currentRow && !busy && !isStale && rows.length > 0 && (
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
                  focusQuery();
                }}
              >
                {h}
              </button>
            ))}
          </div>
        )}
        <div className="ls-body">
          {!showNarrowSinglePreview && (
            <Results
              rows={rows}
              activeId={currentRow?.id}
              query={parsed.q.text}
              marks={marks}
              stale={isStale}
              run={(r) => void run(r)}
              pick={
                menu
                  ? undefined
                  : (r) => {
                      setSelectedId(r.id);
                      setSelectionLocked(true);
                    }
              }
            />
          )}
          {!rows.length && !showNarrowSinglePreview && (
            <div className="ls-empty">
              <Search />
              <strong>
                {hasIssues
                  ? t('invalidFilterStopped')
                  : busy ||
                      (activeArea?.scan && !scan.failed && (!scan.progress || scan.progress.busy))
                    ? t('loading')
                    : activeArea && scan.progress?.completed
                      ? t('emptyScannedArea')
                      : t('empty')}
              </strong>
              <p>
                {hasIssues
                  ? t('invalidFilterTip')
                  : activeArea
                    ? scan.progress?.completed
                      ? t('emptyScannedTip')
                      : activeArea.scan
                        ? t('emptyArea')
                        : coveredByIndex
                          ? t('emptyArea')
                          : t('uncoveredAreaTip')
                    : unavailableReason
                      ? unavailableReason
                      : parsed.q.scope === 'calc'
                        ? t('calcTip')
                        : t('syntax')}
              </p>
              <div className="ls-empty-actions">
                {activeArea && !activeArea.scan && !coveredByIndex && (
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() =>
                      applyFilterDraft({ ...currentDraft, area: { ...activeArea, scan: true } })
                    }
                  >
                    {t('supplementScan')}
                  </Button>
                )}
                {activeArea && scan.progress?.completed && conditionChips.length > 0 && (
                  <Button variant="outline" size="sm" onClick={removeLastCondition}>
                    {t('removeLastCondition')}
                  </Button>
                )}
                {conditionChips.length > 0 && (
                  <Button variant="outline" size="sm" onClick={clearAllFilters}>
                    {t('clearFilters')}
                  </Button>
                )}
                {activeArea && (
                  <Button variant="outline" size="sm" onClick={() => showArea(true)}>
                    {t('changeArea')}
                  </Button>
                )}
                {!c.incognito && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void goto('/settings?section=launcher')}
                  >
                    {activeArea ? t('manageIndexRoots') : t('manage')}
                  </Button>
                )}
              </div>
            </div>
          )}
          {menu && current && currentRow ? (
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
                  <Button onClick={() => void run(currentRow, 'save')}>{t('save')}</Button>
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
                  <div className="ls-line">
                    <Button onClick={() => void run(currentRow, 'save')}>{t('save')}</Button>
                    <Button variant="ghost" onClick={closeMenu}>
                      {t('cancel')}
                    </Button>
                  </div>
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
                      onClick={() => void run(currentRow, a)}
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
            showPreviewPane &&
            (!narrow || narrowPreviewOpen) &&
            current &&
            currentRow &&
            (isMore ? (
              <aside className="ls-preview">
                <h3>{t('kind.' + current.kind)}</h3>
                <Button variant="outline" size="sm" onClick={() => void run(currentRow)}>
                  {t('more')}
                  <kbd>↵</kbd>
                </Button>
              </aside>
            ) : (
              <Details
                e={current}
                hit={currentHit}
                mark={mark}
                inspectReason={inspectReason}
                onBack={
                  narrow
                    ? () => {
                        setNarrowPreviewOpen(false);
                        setInspectReason(false);
                        requestAnimationFrame(() => focusQuery());
                      }
                    : undefined
                }
                onAction={(op) => void run(currentRow, op)}
              />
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
            currentRow &&
            !isMore &&
            !['web', 'clip', 'calc', 'process', 'port'].includes(current.kind) && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t(mark?.fav ? 'op.unfav' : 'op.fav')}
                onClick={() => void run(currentRow, mark?.fav ? 'unfav' : 'fav')}
              >
                <Star fill={mark?.fav ? 'currentColor' : 'none'} />
              </Button>
            )}
          <Button
            variant="ghost"
            size="sm"
            disabled={!currentRow || isMore}
            onClick={() => (menu ? closeMenu() : openMenu())}
          >
            <Ellipsis />
            {t('actions')}
            {binding('actions') && <kbd>{binding('actions')}</kbd>}
          </Button>
          <Button
            size="sm"
            disabled={!currentRow || isStale || hasIssues}
            onClick={() => void run(currentRow)}
          >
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
          if (admin) {
            await run({ id: entryId(admin), entry: admin }, 'elevate');
          }
          confirm(undefined);
        }}
      />
    </section>
  );
}
