import { normalizeAccelerator, validateShortcutBinding } from '@/shared/shortcuts';
import type { Marks } from '@/shared/ipc/launcher';
export const systems =
  'display sound bluetooth network-wifi network network-proxy powersleep startupapps appsfeatures windowsupdate defaultapps mousetouchpad easeofaccess-keyboard personalization taskmgr control'.split(
    ' ',
  );
export interface Custom {
  name: string;
  type: 'path' | 'web' | 'command' | 'system';
  target: string;
  alias: string;
  keywords: string;
  icon: string;
  description: string;
  group: string;
  hotkey: string;
  enabled: boolean;
  id: string;
}
export function validUrl(url: string) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && !u.username && !u.password;
  } catch {
    return false;
  }
}

export const blank: Custom = {
  name: '',
  type: 'path',
  target: '',
  alias: '',
  description: '',
  keywords: '',
  group: '',
  icon: '',
  hotkey: '',
  id: '',
  enabled: true,
};
const fields = [
  'name',
  'target',
  'alias',
  'description',
  'keywords',
  'group',
  'icon',
  'hotkey',
] as const;
function readItem(input: unknown): Custom | undefined {
  if (!input || typeof input !== 'object') return;
  const data = input as Record<string, unknown>;
  if (!['web', 'command', 'system', 'path'].includes(data.type as string)) return;
  const item = { ...blank, type: data.type as Custom['type'], enabled: false };
  for (const key of fields) {
    const value = data[key] ?? '';
    if (
      typeof value !== 'string' ||
      value.length > (key === 'target' ? 32767 : key === 'icon' ? 4 : 150) ||
      /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(value)
    )
      return;
    item[key] = value.trim();
  }
  if (!item.name || !item.target) return;
  return item;
}
export function validTarget(a: Custom, ids: ReadonlySet<string>) {
  if (a.type === 'command') return ids.has(a.target);
  if (a.type === 'system') return systems.includes(a.target);
  if (a.type === 'web') return validUrl(a.target);
  return (
    /^[a-z]:[\\/]/i.test(a.target) &&
    !/[<>:"|?*]/.test(a.target.slice(2)) &&
    !a.target.split(/[\\/]/).includes('..')
  );
}
export function storedCommands(input: unknown) {
  const seen = new Set<string>(),
    items: Custom[] = [];
  if (!Array.isArray(input)) return items;
  for (const data of input) {
    const a = readItem(data);
    if (!a || typeof data.id !== 'string' || !data.id || seen.has(data.id)) continue;
    seen.add(data.id);
    items.push({ ...a, id: data.id, enabled: data.enabled === true });
  }
  return items;
}
export type Conflict = { key: 'badShortcut' | 'shortcutUsed'; owner?: string; titleKey?: string };
export function checkShortcut(
  raw: string,
  commands: Custom[],
  marks: Marks,
  bindings: ReadonlyArray<{
    enabled: boolean;
    accelerator?: string;
    descriptor: { titleKey: string };
  }>,
  except: { command?: string; mark?: string } = {},
): Conflict | undefined {
  if (!raw) return;
  const { valid, normalized } = validateShortcutBinding(raw, 'context');
  if (!valid || !normalized || normalized === 'Escape' || /^Alt\+[1-9]$/.test(normalized))
    return { key: 'badShortcut' };
  const matches = (s?: string) => s && normalizeAccelerator(s) === normalized;
  const used = bindings.find((b) => b.enabled && matches(b.accelerator));
  if (used) return { key: 'shortcutUsed', titleKey: used.descriptor.titleKey };
  const existing = commands.find((c) => c.id !== except.command && c.enabled && matches(c.hotkey));
  if (existing) return { key: 'shortcutUsed', owner: existing.name };
  const file = Object.entries(marks).find(
    ([id, m]) => id !== except.mark && !m.hidden && matches(m.hotkey),
  );
  if (file) return { key: 'shortcutUsed', owner: file[1].alias || file[0] };
}
export function prepareImport(input: unknown, existing: Custom[], ids: ReadonlySet<string>) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 200) throw Error();
  const signature = (a: Custom) =>
    JSON.stringify([
      a.type,
      a.name.toLowerCase(),
      a.type === 'path' ? a.target.toLowerCase().replaceAll('/', '\\') : a.target,
    ]);
  const known = new Set(existing.map(signature));
  let invalid = 0,
    duplicates = 0;
  const items: Custom[] = [];
  for (const raw of input) {
    const a = readItem(raw);
    if (!a || !validTarget(a, ids)) {
      invalid++;
      continue;
    }
    const key = signature(a);
    if (known.has(key)) {
      duplicates++;
      continue;
    }
    known.add(key);
    items.push({ ...a, id: crypto.randomUUID(), enabled: false });
  }
  return { items, invalid, duplicates };
}
export function cleanCommand(a: Custom, ids: ReadonlySet<string>) {
  const item = readItem(a);
  if (!item || !validTarget(item, ids)) return;
  return {
    ...item,
    id: a.id || crypto.randomUUID(),
    enabled: a.enabled,
    hotkey: normalizeAccelerator(item.hotkey) ?? item.hotkey,
  };
}
