import type { Entry, Mark, Marks } from '@/shared/ipc/launcher';
import { operation } from '@/shared/ipc/launcher';
import { fileSource, type Config } from './providers';

const key = 'dt.launcher.activity.v1';

export function clean(marks: Marks, days: number, now = Date.now()) {
  const rows: Marks = {};
  let count = 0;
  for (const [id, m] of Object.entries(marks).sort(
    (a, b) => (b[1]?.last || 0) - (a[1]?.last || 0),
  )) {
    if (!m || typeof m !== 'object' || id === '__proto__') continue;
    const { last = 0, ...rest } = m;
    if (last > now - days * 86400000 && count++ < 400) rows[id] = { ...m };
    else if (m.hotkey || m.pin || m.fav || m.hidden || m.alias) rows[id] = { ...rest, count: 0 };
  }
  return rows;
}

export function readMarks(days: number): Marks {
  try {
    const raw = localStorage.getItem(key) || '{}';
    const next = clean(JSON.parse(raw), days);
    const saved = JSON.stringify(next);
    if (saved !== raw) localStorage.setItem(key, saved);
    return next;
  } catch {
    return {};
  }
}

export function saveMarks(days: number, id?: string, change: Mark = {}, clear = false) {
  const m = readMarks(days);
  if (id) m[id] = { ...m[id], ...change };
  return storeMarks(m, clear ? 0 : days);
}

function storeMarks(input: Marks, days: number) {
  const m = clean(input, days);
  localStorage.setItem(key, JSON.stringify(m));
  window.dispatchEvent(new Event('launcher-history'));
  return m;
}

export function findAliasConflict(
  aliasRaw: string,
  target: string,
  marks: Marks,
  custom: Config['custom'],
): { owner: string; target: string } | undefined {
  const needle = aliasRaw.trim().toLowerCase();
  if (!needle) return undefined;
  for (const [id, m] of Object.entries(marks)) {
    if (id === target || m.hidden) continue;
    if (m.alias?.trim().toLowerCase() === needle) {
      return { owner: id.split(/[\\/]/).pop() || id, target: id };
    }
  }
  for (const cmd of custom) {
    if (!cmd.enabled || 'user:' + cmd.id === target) continue;
    if (cmd.alias.trim().toLowerCase() === needle) {
      return { owner: cmd.name, target: cmd.target };
    }
  }
  return undefined;
}

export function favoritesInOrder(marks: Marks) {
  return Object.entries(marks)
    .filter(([, m]) => m.fav && !m.hidden)
    .sort(([a, x], [b, y]) => (y.order || 0) - (x.order || 0) || a.localeCompare(b));
}

export function reorder(marks: Marks, id: string, step: 1 | -1) {
  const list = favoritesInOrder(marks);
  const index = list.findIndex(([k]) => k === id);
  if (index < 0 || !list[index + step]) return marks;
  const updated = { ...marks };
  const [item] = list.splice(index, 1);
  list.splice(index + step, 0, item!);
  list.forEach(([k, m], i) => {
    updated[k] = { ...m, order: list.length - i };
  });
  return updated;
}

export function moveFavorite(days: number, id: string, step: 1 | -1) {
  return storeMarks(reorder(readMarks(days), id, step), days);
}

export function removeMark(days: number, id: string) {
  const next = readMarks(days);
  delete next[id];
  return storeMarks(next, days);
}

export function frequent(entries: Entry[], marks: Marks) {
  return entries
    .filter((e) => (e.kind === 'app' || e.kind === 'folder') && (marks[e.target]?.count || 0) >= 3)
    .sort((a, b) => (marks[b.target]?.count || 0) - (marks[a.target]?.count || 0))
    .slice(0, 4);
}

// References stay in local history and never travel with normal rank requests.
export function splitMarks(marks: Marks, incognito: boolean) {
  const ranking: Marks = {};
  const saved: [string, string][] = [];
  for (const [id, { reference, ...m }] of Object.entries(marks)) {
    ranking[id] = incognito ? { ...m, last: 0, count: 0 } : m;
    if (!incognito && !m.hidden && typeof reference === 'string' && reference.length <= 2048)
      saved.push([id, reference]);
  }
  return { ranking, saved: JSON.stringify(saved) };
}

export async function updateMark(c: Config, e: Entry, change: Mark) {
  const needsReference =
    (fileSource(e) || e.detail === 'area') &&
    (change.last || change.pin || change.fav || change.alias || change.hotkey);
  const patch = needsReference
    ? { ...change, reference: await operation<string>('remember', e.target) }
    : change;
  return saveMarks(c.days, e.target, patch);
}

export async function record(c: Config, e: Entry) {
  if (
    c.incognito ||
    c.skip.includes(e.kind) ||
    ['web', 'calc', 'clip', 'process', 'port'].includes(e.kind)
  )
    return;
  await updateMark(c, e, {
    last: Date.now(),
    count: (readMarks(c.days)[e.target]?.count || 0) + 1,
  });
}
