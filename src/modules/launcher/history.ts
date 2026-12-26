import type { Entry, Marks, Mark } from '@/shared/ipc/launcher';
import type { Config } from './providers';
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
  let m = readMarks(days);
  if (id) m[id] = { ...m[id], ...change };
  m = clean(m, clear ? 0 : days);
  localStorage.setItem(key, JSON.stringify(m));
  window.dispatchEvent(new Event('launcher-history'));
  return m;
}
export function record(c: Config, e: Entry) {
  if (
    c.incognito ||
    c.skip.includes(e.kind) ||
    ['web', 'calc', 'clip', 'process', 'port'].includes(e.kind)
  )
    return;
  saveMarks(c.days, e.target, {
    last: Date.now(),
    count: (readMarks(c.days)[e.target]?.count || 0) + 1,
  });
}
