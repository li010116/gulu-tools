import { translateDynamicKey as tr } from '@/i18n';
import { commandRegistry } from '@/shared/commands';
import {
  catalog,
  match,
  type Query,
  type Entry,
  type Kind,
  type Marks,
  type Hit,
} from '@/shared/ipc/launcher';
import { SETTINGS_CATEGORIES, getAllRegisteredSettings } from '@/modules/settings';
import { calculate } from './calculate';
import { systems, validUrl, storedCommands, type Custom } from './custom';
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
export { systems, validUrl, type Custom } from './custom';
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
export const prefixes = [
  'app:',
  'file:',
  'folder:',
  'ext:',
  'port:',
  'pid:',
  'process:',
  'api:',
  'frp:',
  'clip:',
  'setting:',
  'web:',
  'custom:',
  '>',
  '=',
];
export function prefix(k: Kind) {
  return k === 'calc' ? '=' : k === 'command' ? '>' : k + ':';
}
const size = (s: string) => {
  const m = /^(\d+(?:\.\d+)?)([kmgt]?)(i?)b?$/i.exec(s);
  return m
    ? Math.round(
        +Number(m[1]) *
          (m[3] ? 1024 : 1000) ** ('kmgt'.indexOf(m[2]!.toLowerCase()) + Number(Boolean(m[2]!))),
      )
    : 0;
};
export type SearchArea = { path: string; shallow: boolean; scan: boolean };
export function localFolder(input: string) {
  let path = input
    .trim()
    .replace(/^"([^"]+)"$/, '$1')
    .replaceAll('/', '\\');
  if (/^[a-z]:$/i.test(path)) path += '\\';
  if (
    !/^[a-z]:\\/i.test(path) ||
    /[:<>"|?*]/.test(path.slice(2)) ||
    /[\p{Cc}]/u.test(path) ||
    path.split('\\').some((p) => /[. ]$/.test(p))
  )
    return '';
  return path[0]!.toUpperCase() + ':\\' + path.slice(3).split('\\').filter(Boolean).join('\\');
}
export const pathScope = (scope: string) => !scope || ['app', 'file', 'folder'].includes(scope);
const filterPattern = /(?:^|\s)(ext:|in:|type:|size>|size<|after:|before:)("[^"]+"|\S+)/gi;
export function changeScope(raw: string, current: string, next: Kind | '') {
  const text = raw.trim().slice(current.length).trim();
  const term =
    !pathScope(next) && (!current || ['file:', 'folder:', 'app:'].includes(current))
      ? text.replace(filterPattern, '').trim()
      : text;
  return (next ? prefix(next) : '') + term;
}
export function changeFileFilter(
  raw: string,
  op: 'type:' | 'size>' | 'after:' | 'in:' | 'ext:' | 'clear',
  value = '',
) {
  const scope = raw.trim().match(/^(file:|folder:|app:)/i)?.[0] ?? '';
  const body = raw
    .trim()
    .slice(scope.length)
    .replace(filterPattern, (match, key: string) =>
      op === 'clear' || key.toLowerCase() === op ? '' : match,
    )
    .trim();
  return scope + [body, value ? op + value : ''].filter(Boolean).join(' ');
}
export function parse(
  raw: string,
  c: Config,
  marks: Marks,
  id: number,
  area?: SearchArea,
  filters = '',
) {
  let s = raw.trim();
  const engine = c.engines.find((e) => s.toLowerCase().startsWith(e.key.toLowerCase() + ':'));
  const p = engine
    ? engine.key + ':'
    : prefixes.find((x) => s.toLowerCase().startsWith(x) && x !== 'ext:') || '';
  const scope: Kind | '' = engine
    ? 'web'
    : p === '>'
      ? 'command'
      : p === '='
        ? 'calc'
        : p === 'pid:'
          ? 'process'
          : (p.slice(0, -1) as Kind | '');
  s = s.slice(p.length).trim();
  const q: Query = {
    text: s,
    scope,
    id,
    ext: '',
    category: '',
    directory: '',
    min: 0,
    max: 0,
    after: 0,
    before: 0,
    exact: false,
    pidOnly: p === 'pid:',
    limit: 90,
    marks,
  };
  if (pathScope(scope) && filters) s = filters + ' ' + s;
  if (scope !== 'web' && scope !== 'calc') {
    q.text = s
      .replace(filterPattern, (_, op: string, v: string) => {
        const value = v.replaceAll('"', '').toLowerCase();
        switch (op.trim().toLowerCase()) {
          case 'ext:':
            q.ext = '.' + value.replace(/^\./, '');
            break;
          case 'in:':
            q.directory = localFolder(value).toLowerCase() || value;
            break;
          case 'type:':
            q.category = value;
            break;
          case 'size>':
            q.min = size(value) + 1;
            break;
          case 'size<':
            q.max = Math.max(1, size(value) - 1);
            break;
          case 'after:':
            q.after = Math.max(0, Date.parse(value) / 1000 || 0);
            break;
          case 'before:':
            q.before = Math.max(0, Date.parse(value) / 1000 || 0);
        }
        return ' ';
      })
      .trim();
    if (/^".*"$/.test(q.text)) {
      q.text = q.text.slice(1, -1);
      q.exact = true;
    }
  }
  if (area && pathScope(scope) && !q.directory) {
    q.directory = area.path.toLowerCase();
    q.shallow = area.shallow;
  }
  return { q, engine, p };
}
export function commands() {
  return commandRegistry
    .listForPalette({ route: '/launcher', isDesktopRuntime: true, developerModeEnabled: false })
    .filter(
      ({ command, availability }) =>
        availability.enabled &&
        command.id !== 'launcher.openOverlay' &&
        !command.id.startsWith('api.search') &&
        command.category !== 'developer',
    )
    .map(({ command }) => command);
}
const row = (kind: Kind, name: string, target: string, detail = ''): Entry => ({
  kind,
  name,
  target,
  detail,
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
interface Context {
  q: Query;
  c: Config;
  signal: AbortSignal;
  saved?: Entry[];
  engine?: Engine;
}
export interface SearchProvider {
  id: string;
  supports: (ctx: Context) => boolean;
  run: (ctx: Context) => Promise<Hit[]>;
}
const registry = new Map<string, SearchProvider>();
export function registerProvider(provider: SearchProvider) {
  registry.set(provider.id, provider);
  return () => registry.delete(provider.id);
}
export function providers() {
  return [...registry.values()];
}
registerProvider({
  id: 'paths',
  supports: ({ q }) => pathScope(q.scope),
  run: ({ q, signal }) => match(q, signal),
});
registerProvider({
  id: 'saved',
  supports: ({ q, c, saved }) =>
    !c.incognito && !!saved?.length && (!q.scope || q.scope === 'folder' || q.scope === 'file'),
  run: ({ q, signal, saved }) => match(q, signal, saved),
});
registerProvider({
  id: 'tools',
  supports: ({ q }) =>
    !q.directory && (!q.scope || ['command', 'custom', 'setting'].includes(q.scope)),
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
    supports: ({ q, c }) => {
      if (c.incognito || (kind === 'windows' ? !c.windowsSearch : !(c.everything > 0)))
        return false;
      if (kind === 'windows' && !q.scope && q.ext) return !c.disabled.includes('file');
      return (
        (q.scope === 'file' || q.scope === 'folder') &&
        !c.disabled.includes(q.scope) &&
        !!(q.text || (kind === 'windows' && q.ext))
      );
    },
    run: async ({ q, signal }) => {
      // Coalesce typing before invoking either optional service.
      await new Promise<void>((resolve) => setTimeout(resolve, 120));
      if (signal.aborted) return [];
      const term = kind === 'windows' ? [q.text, q.ext].filter(Boolean).join(' ') : q.text;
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
export function resetProviders() {
  cached.clear();
}
for (const source of ['process', 'api', 'frp', 'clip'] as const) {
  registerProvider({
    id: source,
    supports: ({ q, c }) =>
      !q.directory &&
      (source === 'clip'
        ? q.scope === 'clip' && c.clipboard && !c.disabled.includes('clip')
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
  supports: ({ q, c }) =>
    !q.directory &&
    !c.disabled.includes('calc') &&
    (q.scope === 'calc' || (!q.scope && /^[\d.(].*[+*/^-]/.test(q.text))),
  run: async ({ q }) => {
    const result = calculate(q.text);
    return result ? [{ entry: row('calc', result, 'calc:' + result, q.text), score: 999 }] : [];
  },
});
registerProvider({
  id: 'web',
  supports: ({ q, c }) =>
    !c.disabled.includes('web') &&
    !!q.text &&
    (!q.scope || q.scope === 'web') &&
    !q.ext &&
    !q.directory &&
    !q.category &&
    !q.min &&
    !q.max &&
    !q.before &&
    !q.after,
  run: async ({ q, c, engine }) =>
    (engine ? [engine] : c.engines.slice(0, q.scope ? 20 : 1)).map((e, i) => ({
      entry: row(
        'web',
        e.name + ' · ' + q.text,
        e.url.replaceAll('{q}', encodeURIComponent(q.text)),
        new URL(e.url).hostname,
      ),
      score: -100 - i,
    })),
});
// Source preference breaks close matches without overriding a stronger match tier.
function relevance(hit: Hit, c: Config) {
  return hit.score - 2 * c.priority.indexOf(hit.entry.kind);
}

export function groups(hits: Hit[], c: Config) {
  const grouped = new Map<Kind, Hit[]>();
  const seen = new Set<string>();
  for (const h of [...hits].sort(
    (a, b) =>
      b.score - a.score ||
      Number(!!fileSource(a.entry)) - Number(!!fileSource(b.entry)) ||
      a.entry.name.length - b.entry.name.length ||
      a.entry.name.localeCompare(b.entry.name) ||
      a.entry.target.localeCompare(b.entry.target),
  )) {
    const e = h.entry;
    const key = ['app', 'file', 'folder'].includes(e.kind) ? e.target.toLowerCase() : e.target;
    const appKey = e.kind === 'app' ? 'app:' + e.name.toLowerCase() : '';
    if (seen.has(key) || (appKey && seen.has(appKey)) || c.disabled.includes(e.kind)) continue;
    seen.add(key);
    if (appKey) seen.add(appKey);
    const group = grouped.get(e.kind) || [];
    group.push(h);
    grouped.set(e.kind, group);
  }
  return [...grouped].sort((a, b) => relevance(b[1][0]!, c) - relevance(a[1][0]!, c));
}

// Interleave strong matches only when more than one category competes for
// the first screen. Keep the remaining results under their own headings.
export function bestMatches(sorted: [Kind, Hit[]][], c: Config): Entry[] {
  const names = new Set<string>();
  const top = sorted
    .flatMap(([kind, hits]) => hits.slice(0, c.limits?.[kind] || c.limit))
    .filter(({ entry, score }) => {
      // A substring inside a running process (e.g. "port" in "reporter")
      // or several PIDs of the same binary should not fill the top slots.
      if (score < (entry.kind === 'process' ? 500 : 400)) return false;
      const key = entry.kind + ':' + entry.name.toLowerCase();
      if (names.has(key)) return false;
      names.add(key);
      return true;
    })
    .sort((a, b) => relevance(b, c) - relevance(a, c))
    .slice(0, 4);
  return new Set(top.map((hit) => hit.entry.kind)).size > 1 ? top.map(({ entry }) => entry) : [];
}
