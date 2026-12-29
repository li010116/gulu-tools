import { translateDynamicKey as tr } from '@/i18n';
import { commandRegistry } from '@/shared/commands';
import {
  catalog,
  match,
  type Entry,
  type Hit,
  type Kind,
  type Marks,
  type Query,
} from '@/shared/ipc/launcher';
import { SETTINGS_CATEGORIES, getAllRegisteredSettings } from '@/modules/settings';
import { calculate } from './calculate';
import { storedCommands, systems, validUrl, type Custom } from './custom';
import {
  PREFIXES,
  changeFileFilterText,
  changeScopeText,
  formatPathArg,
  isSubdirectoryOf,
  localFolder,
  parseExtensionList,
  parseQuery,
  parseSizeBytes,
  parseUtcDateSeconds,
  pathScope,
  prefixOf,
  removeSpan,
  resolveMultipleInText,
  type ConditionOp,
  type ParseResult,
  type ParsedCondition,
  type QueryIssue,
  type QueryIssueCode,
  type SearchArea,
} from './queryParser';

export const kinds: Kind[] = [
  'calc',
  'app',
  'command',
  'custom',
  'folder',
  'file',
  'setting',
  'port',
  'process',
  'api',
  'frp',
  'web',
  'clip',
];

export {
  systems,
  validUrl,
  type Custom,
  localFolder,
  pathScope,
  isSubdirectoryOf,
  formatPathArg,
  parseExtensionList,
  parseSizeBytes,
  parseUtcDateSeconds,
  removeSpan,
  resolveMultipleInText,
  type ConditionOp,
  type ParseResult,
  type ParsedCondition,
  type QueryIssue,
  type QueryIssueCode,
  type SearchArea,
};

export interface Engine {
  name: string;
  key: string;
  url: string;
}

export const engines: Engine[] = [
  ['Bing', 'b', 'https://www.bing.com/search?q='],
  ['Google', 'g', 'https://www.google.com/search?q='],
  ['Baidu', 'bd', 'https://www.baidu.com/s?wd='],
  ['GitHub', 'gh', 'https://github.com/search?q='],
  ['Gitee', 'ge', 'https://search.gitee.com/?q='],
  ['Stack Overflow', 'so', 'https://stackoverflow.com/search?q='],
  ['npm', 'npm', 'https://www.npmjs.com/search?q='],
  ['MDN', 'mdn', 'https://developer.mozilla.org/search?q='],
].map(([name = '', key = '', url = '']) => ({ name, key, url: url + '{q}' }));

export const defaults = {
  everything: 0,
  windowsSearch: false,
  roots: [] as string[],
  apps: [] as string[],
  exclude: ['node_modules', '.git', 'target', 'dist', 'build', '.cache', 'tmp', 'temp'],
  disabled: [] as Kind[],
  priority: kinds,
  skip: [] as Kind[],
  pinyin: true,
  fuzzy: true,
  preview: true,
  position: 'cursor',
  scope: '',
  limit: 6,
  days: 30,
  recent: true,
  favorites: true,
  incognito: false,
  clipboard: false,
  custom: [] as Custom[],
  engines,
  paused: false,
  defaultAction: 'open',
  limits: {} as Record<string, number>,
};

export type Config = typeof defaults;

export function config(x: unknown): Config {
  const c = { ...defaults, ...(x as Partial<Config>) };
  if (c.position !== 'saved' && c.position !== 'current') c.position = 'cursor';
  if (c.defaultAction !== 'reveal') c.defaultAction = 'open';
  for (const key of ['roots', 'apps', 'exclude', 'disabled', 'skip'] as const)
    if (!Array.isArray(c[key]) || c[key].some((s) => typeof s !== 'string')) c[key] = [];
  c.priority = [...new Set([...(Array.isArray(c.priority) ? c.priority : []), ...kinds])].filter(
    (k) => kinds.includes(k),
  );
  c.custom = storedCommands(c.custom);
  c.engines = Array.isArray(c.engines)
    ? c.engines.filter(
        (e) =>
          e &&
          typeof e.name === 'string' &&
          typeof e.key === 'string' &&
          validUrl(e.url) &&
          e.url.includes('{q}'),
      )
    : engines;
  if (typeof c.scope !== 'string' || (c.scope && !kinds.some((k) => prefix(k) === c.scope)))
    c.scope = '';
  return c;
}

export const prefixes = PREFIXES;

export function prefix(k: Kind) {
  return prefixOf(k);
}

export function changeScope(raw: string, current: string, next: Kind | '') {
  return changeScopeText(raw, current, next);
}

export function changeFileFilter(raw: string, op: ConditionOp | 'clear', value = '') {
  return changeFileFilterText(raw, op, value);
}

export function parse(
  raw: string,
  c: Config,
  marks: Marks,
  id: number,
  area?: SearchArea,
  filters = '',
): ParseResult {
  return parseQuery(raw, c.engines, marks, id, area, filters);
}

export function commands() {
  return commandRegistry
    .listForPalette({ route: '/launcher', isDesktopRuntime: true, developerModeEnabled: false })
    .filter(
      ({ command, availability }) =>
        command.implemented &&
        availability.enabled &&
        command.id !== 'launcher.openOverlay' &&
        !command.id.startsWith('api.search') &&
        command.category !== 'developer',
    )
    .map(({ command }) => command);
}

export function entryId(e: Entry): string {
  if (e.id) return e.id;
  if (e.kind === 'app' || e.kind === 'file' || e.kind === 'folder') {
    return `${e.kind}:${e.target.replaceAll('/', '\\').toLowerCase()}`;
  }
  return `${e.kind}:${e.target}`;
}

export function hitId(h: Hit): string {
  return h.id || entryId(h.entry);
}

export function hitTier(h: Hit): number {
  if (typeof h.tier === 'number') return h.tier;
  if (h.entry.kind === 'web' || h.score < 0) return 7;
  if (h.score === 0) return 0;
  if (h.score >= 900) return 1;
  if (h.score >= 800) return 2;
  if (h.score >= 700) return 3;
  if (h.score >= 470) return 4;
  if (h.score >= 350) return 5;
  return 6;
}

const row = (kind: Kind, name: string, target: string, detail = ''): Entry => ({
  id: `${kind}:${target}`,
  kind,
  name,
  target,
  detail,
  sources: [kind],
});

function local(c: Config) {
  const entries = commands().map((x) =>
    row(
      'command',
      x.id === 'module.openMonitor' ? tr('launcher:monitor') : tr(x.titleKey),
      'cmd:' + x.id,
      [x.descriptionKey ? tr(x.descriptionKey) : '', (x.keywords || []).join(' ')]
        .filter(Boolean)
        .join(' · '),
    ),
  );
  for (const [section, key] of [
    ['cpu-gpu', 'cpu'],
    ['memory-storage', 'memory'],
    ['network', 'network'],
    ['diagnostics', 'diagnostics'],
    ['hardware', 'hardware'],
    ['history-alerts', 'alerts'],
  ])
    entries.push(
      row(
        'command',
        tr('launcher:' + key),
        '/monitor?focus=' + section,
        key === 'memory' ? 'RAM storage' : key === 'cpu' ? 'CPU GPU' : key || '',
      ),
    );
  for (const x of SETTINGS_CATEGORIES)
    entries.push(
      row('setting', tr(x.labelKey), '/settings?section=' + x.id, tr('launcher:toolbox')),
    );
  for (const x of getAllRegisteredSettings())
    if (!x.reservedForTask)
      entries.push(
        row(
          'setting',
          tr(x.titleKey),
          '/settings?section=' +
            x.category +
            '&focus=' +
            encodeURIComponent(x.domTargetId || 'setting-' + x.key.replaceAll('.', '-')),
          x.keywords.join(' '),
        ),
      );
  for (const id of systems)
    entries.push(row('setting', tr('launcher:sys.' + id), 'sys:' + id, 'Windows · ' + id));
  for (const a of c.custom)
    if (a.enabled)
      entries.push(
        row(
          'custom',
          [a.icon, a.name].filter(Boolean).join(' '),
          'user:' + a.id,
          [a.alias, a.keywords, a.description, a.group, a.hotkey].join(' '),
        ),
      );
  return entries;
}

export interface Context {
  q: Query;
  c: Config;
  signal: AbortSignal;
  saved?: Entry[];
  engine?: Engine;
  issues?: QueryIssue[];
}

export interface ProviderCapabilities {
  fileFilters?: boolean;
  directory?: boolean;
  excludeDirs?: boolean;
  multiExt?: boolean;
  nameOnly?: boolean;
  shallow?: boolean;
}

export type ProviderAvailability =
  | { status: 'available' }
  | { status: 'disabled'; reasonKey: 'sourceDisabled' | 'privatePaused' | 'denied' }
  | { status: 'unauthorized'; reasonKey: 'sourceDisabled' | 'privatePaused' | 'denied' }
  | { status: 'paused'; reasonKey: 'sourceDisabled' | 'privatePaused' | 'denied' }
  | { status: 'unavailable'; reasonKey: 'sourceDisabled' | 'privatePaused' | 'denied' };

export type ProviderBatchStatus =
  'ok' | 'partial' | 'truncated' | 'timeout' | 'cancelled' | 'error';

export interface ProviderBatch {
  providerId: string;
  queryId: number;
  status: ProviderBatchStatus;
  hits: Hit[];
  indexRevision?: number;
  errorCode?: string;
}

export function isCurrentBatch(batch: ProviderBatch, activeQueryId: number): boolean {
  return batch.queryId === activeQueryId && batch.status !== 'cancelled';
}

export function selectActiveRow<T extends { id: string }>(
  rows: readonly T[],
  activeQueryId: number,
  rowsQueryId: number,
  lockedId?: string,
): T | undefined {
  if (rowsQueryId !== activeQueryId) return undefined;
  return lockedId === undefined ? rows[0] : rows.find((row) => row.id === lockedId);
}

export interface SearchProvider {
  id: string;
  kinds?: readonly Kind[];
  capabilities?: ProviderCapabilities;
  availability?: (ctx: Context) => ProviderAvailability;
  supports: (ctx: Context) => boolean;
  run: (ctx: Context) => Promise<Hit[]>;
}

interface RegisteredProvider {
  provider: SearchProvider;
  token: symbol;
  controllers: Set<AbortController>;
}

const registry = new Map<string, RegisteredProvider>();

export function registerProvider(provider: SearchProvider): () => void {
  if (registry.has(provider.id)) {
    throw new Error(`Launcher provider "${provider.id}" is already registered.`);
  }
  const token = Symbol(provider.id);
  const entry: RegisteredProvider = {
    provider,
    token,
    controllers: new Set(),
  };
  registry.set(provider.id, entry);
  return () => {
    const current = registry.get(provider.id);
    if (!current || current.token !== token) return;
    for (const controller of current.controllers) {
      controller.abort();
    }
    current.controllers.clear();
    registry.delete(provider.id);
    cached.delete(provider.id);
  };
}

export function providers(): SearchProvider[] {
  return [...registry.values()].map((item) => item.provider);
}

export function abortProviderRequests(id: string): void {
  const item = registry.get(id);
  if (!item) return;
  for (const controller of item.controllers) {
    controller.abort();
  }
  item.controllers.clear();
}

function hasAnyFileFilter(q: Query): boolean {
  return Boolean(
    q.directory ||
    q.ext ||
    q.exts?.length ||
    q.excludeDirs?.length ||
    q.shallow ||
    q.nameOnly ||
    q.category ||
    q.min ||
    q.max ||
    q.maxExclusive ||
    q.after ||
    q.before,
  );
}

export function providerSatisfiesQuery(provider: SearchProvider, ctx: Context): boolean {
  const { q } = ctx;
  if (ctx.issues && ctx.issues.length > 0) return false;
  if (provider.availability) {
    const avail = provider.availability(ctx);
    if (avail.status !== 'available') return false;
  }
  const caps = provider.capabilities;
  if (caps) {
    if (q.directory && !caps.directory) return false;
    if (q.excludeDirs?.length && !caps.excludeDirs) return false;
    if ((q.exts?.length ?? 0) > 1 && !caps.multiExt) return false;
    if (q.nameOnly && !caps.nameOnly) return false;
    if (q.shallow && !caps.shallow) return false;
    if (hasAnyFileFilter(q) && !caps.fileFilters) return false;
  }
  return provider.supports(ctx);
}

export function selectProviders(ctx: Context): {
  active: SearchProvider[];
  unavailable: Array<{
    id: string;
    availability: Exclude<ProviderAvailability, { status: 'available' }>;
  }>;
} {
  const active: SearchProvider[] = [];
  const unavailable: Array<{
    id: string;
    availability: Exclude<ProviderAvailability, { status: 'available' }>;
  }> = [];
  if (ctx.issues && ctx.issues.length > 0) {
    return { active, unavailable };
  }
  for (const provider of providers()) {
    const matchesScope = !ctx.q.scope || !provider.kinds || provider.kinds.includes(ctx.q.scope);
    if (provider.availability) {
      const avail = provider.availability(ctx);
      if (avail.status !== 'available') {
        if (matchesScope) unavailable.push({ id: provider.id, availability: avail });
        continue;
      }
    }
    if (providerSatisfiesQuery(provider, ctx)) {
      active.push(provider);
    }
  }
  return { active, unavailable };
}

export async function runProvider(
  provider: SearchProvider,
  ctx: Context,
  indexRevision?: number,
): Promise<ProviderBatch> {
  const reg = registry.get(provider.id);
  const child = new AbortController();
  const onParentAbort = () => child.abort();
  if (ctx.signal.aborted) {
    child.abort();
  } else {
    ctx.signal.addEventListener('abort', onParentAbort, { once: true });
  }
  reg?.controllers.add(child);
  try {
    if (child.signal.aborted) {
      return {
        providerId: provider.id,
        queryId: ctx.q.id,
        status: 'cancelled',
        hits: [],
        indexRevision,
      };
    }
    const hits = await provider.run({ ...ctx, signal: child.signal });
    if (child.signal.aborted) {
      return {
        providerId: provider.id,
        queryId: ctx.q.id,
        status: 'cancelled',
        hits: [],
        indexRevision,
      };
    }
    const truncated =
      (provider.id === 'Windows Search' || provider.id === 'Everything') && hits.length >= 100;
    return {
      providerId: provider.id,
      queryId: ctx.q.id,
      status: truncated ? 'truncated' : 'ok',
      hits,
      indexRevision,
    };
  } catch (err) {
    const code = (err as { code?: string; name?: string } | null)?.code;
    const name = (err as { name?: string } | null)?.name;
    if (child.signal.aborted || code === 'CANCELLED' || name === 'AbortError') {
      return {
        providerId: provider.id,
        queryId: ctx.q.id,
        status: 'cancelled',
        hits: [],
        indexRevision,
      };
    }
    if (code === 'TIMEOUT') {
      return {
        providerId: provider.id,
        queryId: ctx.q.id,
        status: 'timeout',
        hits: [],
        indexRevision,
        errorCode: code,
      };
    }
    return {
      providerId: provider.id,
      queryId: ctx.q.id,
      status: 'error',
      hits: [],
      indexRevision,
      errorCode: code,
    };
  } finally {
    ctx.signal.removeEventListener('abort', onParentAbort);
    reg?.controllers.delete(child);
  }
}

const fullFileCaps: ProviderCapabilities = {
  fileFilters: true,
  directory: true,
  excludeDirs: true,
  multiExt: true,
  nameOnly: true,
  shallow: true,
};

registerProvider({
  id: 'apps',
  kinds: ['app'],
  availability: ({ c }) =>
    c.disabled.includes('app')
      ? { status: 'disabled', reasonKey: 'sourceDisabled' }
      : { status: 'available' },
  supports: ({ q, c }) =>
    !c.disabled.includes('app') && !hasAnyFileFilter(q) && (!q.scope || q.scope === 'app'),
  run: ({ q, signal }) => match({ ...q, appsOnly: true }, signal),
});

registerProvider({
  id: 'names',
  kinds: ['file', 'folder'],
  capabilities: fullFileCaps,
  supports: ({ q, c }) =>
    !!q.text &&
    !q.exact &&
    !q.directory &&
    (q.scope
      ? (q.scope === 'file' || q.scope === 'folder') && !c.disabled.includes(q.scope)
      : !c.disabled.includes('file') || !c.disabled.includes('folder')),
  run: ({ q, signal }) => match({ ...q, namesOnly: true }, signal),
});

registerProvider({
  id: 'paths',
  kinds: ['app', 'file', 'folder'],
  capabilities: fullFileCaps,
  availability: ({ q, c }) => {
    if (q.scope && c.disabled.includes(q.scope)) {
      return { status: 'disabled', reasonKey: 'sourceDisabled' };
    }
    if (
      !q.scope &&
      c.disabled.includes('file') &&
      c.disabled.includes('folder') &&
      c.disabled.includes('app')
    ) {
      return { status: 'disabled', reasonKey: 'sourceDisabled' };
    }
    return { status: 'available' };
  },
  supports: ({ q, c }) => {
    if (!pathScope(q.scope)) return false;
    if (q.scope === 'app' && !hasAnyFileFilter(q)) return false;
    if (q.scope && c.disabled.includes(q.scope)) return false;
    return true;
  },
  run: ({ q, signal }) => match(q, signal),
});

registerProvider({
  id: 'saved',
  kinds: ['file', 'folder'],
  capabilities: fullFileCaps,
  availability: ({ c }) =>
    c.incognito ? { status: 'paused', reasonKey: 'privatePaused' } : { status: 'available' },
  supports: ({ q, c, saved }) =>
    !c.incognito && !!saved?.length && (!q.scope || q.scope === 'folder' || q.scope === 'file'),
  run: ({ q, signal, saved }) => match(q, signal, saved),
});

registerProvider({
  id: 'tools',
  kinds: ['command', 'custom', 'setting'],
  availability: ({ q, c }) => {
    if (
      q.scope &&
      ['command', 'custom', 'setting'].includes(q.scope) &&
      c.disabled.includes(q.scope)
    ) {
      return { status: 'disabled', reasonKey: 'sourceDisabled' };
    }
    return { status: 'available' };
  },
  supports: ({ q, c }) =>
    !hasAnyFileFilter(q) &&
    (!q.scope ||
      (['command', 'custom', 'setting'].includes(q.scope) && !c.disabled.includes(q.scope))),
  run: ({ q, c, signal }) => {
    const marks = { ...q.marks };
    for (const a of c.custom) {
      const key = 'user:' + a.id;
      if (a.enabled && a.alias && !marks[key]?.alias)
        marks[key] = { ...marks[key], alias: a.alias };
    }
    return match({ ...q, marks }, signal, local(c));
  },
});

for (const [id, kind] of [
  ['Windows Search', 'windows'],
  ['Everything', 'everything'],
] as const) {
  registerProvider({
    id,
    kinds: ['file', 'folder'],
    capabilities: fullFileCaps,
    availability: ({ c }) => {
      if (c.incognito) return { status: 'paused', reasonKey: 'privatePaused' };
      if (kind === 'windows' ? !c.windowsSearch : !(c.everything > 0)) {
        return { status: 'disabled', reasonKey: 'sourceDisabled' };
      }
      return { status: 'available' };
    },
    supports: ({ q, c }) => {
      if (c.incognito || (kind === 'windows' ? !c.windowsSearch : !(c.everything > 0)))
        return false;
      const hasExt = Boolean(q.ext || q.exts?.length);
      if (kind === 'windows' && !q.scope && hasExt) return !c.disabled.includes('file');
      return (
        (q.scope === 'file' || q.scope === 'folder') &&
        !c.disabled.includes(q.scope) &&
        Boolean(q.text || (kind === 'windows' && hasExt))
      );
    },
    run: async ({ q, signal }) => {
      // Coalesce typing before invoking either optional service.
      await new Promise<void>((resolve) => setTimeout(resolve, 120));
      if (signal.aborted) return [];
      const firstExt = q.exts?.[0] || q.ext;
      const term = kind === 'windows' ? [q.text, firstExt].filter(Boolean).join(' ') : q.text;
      const entries = await catalog(kind, term, signal);
      if (signal.aborted) return [];
      return match(q, signal, entries);
    },
  });
}

export function fileSource(e: Entry) {
  return (e.kind === 'file' || e.kind === 'folder') &&
    (e.detail === 'Windows Search' || e.detail === 'Everything')
    ? e.detail
    : undefined;
}

const cached = new Map<string, { until: number; items: Entry[] }>();

export function resetProviders(id?: string) {
  if (id) {
    cached.delete(id);
    abortProviderRequests(id);
  } else {
    cached.clear();
  }
}

for (const source of ['process', 'api', 'frp', 'clip'] as const) {
  registerProvider({
    id: source,
    kinds: source === 'process' ? ['process', 'port'] : [source],
    availability: ({ q, c }) => {
      if (source === 'clip') {
        if (c.disabled.includes('clip')) return { status: 'disabled', reasonKey: 'sourceDisabled' };
        if (!c.clipboard) return { status: 'unauthorized', reasonKey: 'denied' };
        if (c.incognito) return { status: 'paused', reasonKey: 'privatePaused' };
        return { status: 'available' };
      }
      if (
        source === 'process'
          ? q.scope === 'port'
            ? c.disabled.includes('port')
            : q.scope === 'process'
              ? c.disabled.includes('process')
              : c.disabled.includes('process') && c.disabled.includes('port')
          : c.disabled.includes(source)
      ) {
        return { status: 'disabled', reasonKey: 'sourceDisabled' };
      }
      return { status: 'available' };
    },
    supports: ({ q, c }) =>
      !hasAnyFileFilter(q) &&
      (source === 'clip'
        ? q.scope === 'clip' && c.clipboard && !c.incognito && !c.disabled.includes('clip')
        : (!q.scope || q.scope === source || (source === 'process' && q.scope === 'port')) &&
          !!(q.text || q.scope || Object.keys(q.marks).length) &&
          (!c.disabled.includes(source) || (source === 'process' && !c.disabled.includes('port')))),
    run: async ({ q, signal }) => {
      const cache = cached.get(source);
      const items =
        cache && cache.until > Date.now()
          ? cache.items
          : await catalog(source, source === 'clip' ? q.text : '', signal);
      if (source !== 'clip' && items !== cache?.items)
        cached.set(source, { until: Date.now() + (source === 'process' ? 3500 : 20000), items });
      return match(source === 'clip' ? { ...q, text: '' } : q, signal, items);
    },
  });
}

registerProvider({
  id: 'calc',
  kinds: ['calc'],
  availability: ({ c }) =>
    c.disabled.includes('calc')
      ? { status: 'disabled', reasonKey: 'sourceDisabled' }
      : { status: 'available' },
  supports: ({ q, c }) =>
    !hasAnyFileFilter(q) &&
    !c.disabled.includes('calc') &&
    (q.scope === 'calc' || (!q.scope && /^[\d.(].*[+*/^-]/.test(q.text))),
  run: async ({ q }) => {
    const result = calculate(q.text);
    return result
      ? [
          {
            id: 'calc:' + result,
            entry: row('calc', result, 'calc:' + result, q.text),
            score: 999,
            tier: 1,
            relevance: 999,
            prefBoost: 0,
            reason: 'calc',
            source: 'calc',
          },
        ]
      : [];
  },
});

registerProvider({
  id: 'web',
  kinds: ['web'],
  availability: ({ c }) =>
    c.disabled.includes('web')
      ? { status: 'disabled', reasonKey: 'sourceDisabled' }
      : { status: 'available' },
  supports: ({ q, c }) =>
    !c.disabled.includes('web') &&
    !!q.text &&
    (!q.scope || q.scope === 'web') &&
    !hasAnyFileFilter(q),
  run: async ({ q, c, engine }) =>
    (engine ? [engine] : c.engines.slice(0, q.scope ? 20 : 1)).map((e, i) => ({
      id: 'web:' + e.key + ':' + q.text,
      entry: row(
        'web',
        e.name + ' · ' + q.text,
        e.url.replaceAll('{q}', encodeURIComponent(q.text)),
        new URL(e.url).hostname,
      ),
      score: -100 - i,
      tier: 7,
      relevance: -100 - i,
      prefBoost: 0,
      reason: 'webFallback',
      source: 'web',
    })),
});

function kindPriorityIndex(kind: Kind, c: Config): number {
  const idx = c.priority.indexOf(kind);
  return idx < 0 ? c.priority.length : idx;
}

/**
 * Shared deterministic comparator aligned with Rust `rank.rs`:
 * 1. Match tier (lower is stronger: 1..6, 0 for home, 7 for web fallback)
 * 2. Intra-tier score adjusted by category priority
 * 3. Text relevance
 * 4. Local entries before external sources on ties
 * 5. Shorter display names first
 * 6. Case-insensitive name, then exact name
 * 7. Stable unique identity
 */
export function compareHits(a: Hit, b: Hit, c: Config): number {
  const ta = hitTier(a);
  const tb = hitTier(b);
  if (ta !== tb) return ta - tb;
  const effA = a.score - 2 * kindPriorityIndex(a.entry.kind, c);
  const effB = b.score - 2 * kindPriorityIndex(b.entry.kind, c);
  if (effB !== effA) return effB - effA;
  const relA = a.relevance ?? a.score;
  const relB = b.relevance ?? b.score;
  if (relB !== relA) return relB - relA;
  const extDiff = Number(!!fileSource(a.entry)) - Number(!!fileSource(b.entry));
  if (extDiff !== 0) return extDiff;
  const lenDiff = a.entry.name.length - b.entry.name.length;
  if (lenDiff !== 0) return lenDiff;
  const lowerA = a.entry.name.toLowerCase();
  const lowerB = b.entry.name.toLowerCase();
  if (lowerA !== lowerB) return lowerA < lowerB ? -1 : 1;
  if (a.entry.name !== b.entry.name) return a.entry.name < b.entry.name ? -1 : 1;
  const idA = hitId(a);
  const idB = hitId(b);
  return idA === idB ? 0 : idA < idB ? -1 : 1;
}

function collectSources(hit: Hit): string[] {
  const out: string[] = [];
  for (const s of [
    ...(hit.sources ?? []),
    ...(hit.entry.sources ?? []),
    ...(hit.source ? [hit.source] : []),
  ]) {
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export function groups(hits: Hit[], c: Config): [Kind, Hit[]][] {
  const grouped = new Map<Kind, Hit[]>();
  const keptByKey = new Map<string, Hit>();

  for (const h of [...hits].sort((a, b) => compareHits(a, b, c))) {
    const e = h.entry;
    if (c.disabled.includes(e.kind)) continue;
    // Files/folders merge by case-insensitive normalized Windows path;
    // apps and other objects merge by stable identity (never by display name alone).
    const key =
      e.kind === 'file' || e.kind === 'folder'
        ? e.target.replaceAll('/', '\\').toLowerCase()
        : hitId(h);
    const existing = keptByKey.get(key);
    if (existing) {
      // Union sources onto the winning (higher-ranked / local) hit without merging permissions.
      const incomingSources = collectSources(h);
      if (incomingSources.length > 0) {
        const merged = collectSources(existing);
        for (const s of incomingSources) {
          if (!merged.includes(s)) merged.push(s);
        }
        existing.sources = merged;
      }
      continue;
    }
    const stored = h.source || h.sources || e.sources ? { ...h, sources: collectSources(h) } : h;
    keptByKey.set(key, stored);
    const group = grouped.get(e.kind) || [];
    group.push(stored);
    grouped.set(e.kind, group);
  }

  return [...grouped].sort((a, b) => compareHits(a[1][0]!, b[1][0]!, c));
}

// Interleave strong matches (tiers 1..4) only when more than one category competes
// for the first screen. Keep remaining results under their own headings.
export function bestMatches(sorted: [Kind, Hit[]][], c: Config): Entry[] {
  const seenKeys = new Set<string>();
  const top = sorted
    .flatMap(([kind, list]) => list.slice(0, c.limits?.[kind] || c.limit))
    .filter((hit) => {
      const tier = hitTier(hit);
      if (tier < 1 || tier > 4) return false;
      const dedupeKey =
        hit.entry.kind === 'process' ? 'process:' + hit.entry.name.toLowerCase() : hitId(hit);
      if (seenKeys.has(dedupeKey)) return false;
      seenKeys.add(dedupeKey);
      return true;
    })
    .sort((a, b) => compareHits(a, b, c))
    .slice(0, 4);
  return new Set(top.map((hit) => hit.entry.kind)).size > 1 ? top.map(({ entry }) => entry) : [];
}

export function shortenPath(fullPath: string): string {
  const clean = fullPath.replaceAll('/', '\\');
  const parts = clean.split('\\').filter(Boolean);
  if (parts.length <= 3 || clean.length < 44) return clean;
  return `${parts[0]}\\…\\${parts.slice(-2).join('\\')}`;
}
