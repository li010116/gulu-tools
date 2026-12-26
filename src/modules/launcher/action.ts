import { emit } from '@tauri-apps/api/event';
import { operation, control, type Entry } from '@/shared/ipc/launcher';
import { commands, type Config } from './providers';
export const disk = (e: Entry) =>
  ['app', 'folder', 'file'].includes(e.kind) && !e.target.startsWith('shell:');
export async function main(target: string) {
  if (target.startsWith('cmd:')) {
    const id = target.slice(4);
    if (!commands().some((c) => c.id === id)) throw Error();
    if (!id.endsWith('.openOverlay')) await control('main');
    await emit('app:command-triggered', id);
  } else {
    await control('main');
    await emit('app:launcher-route', target);
  }
}
export async function execute(e: Entry, c: Config, op: string) {
  const x = e.target;
  if (op === 'copy' || op === 'copyName' || e.kind === 'calc')
    return operation(
      'copy',
      op === 'copyName' || e.kind === 'calc' || e.kind === 'clip'
        ? e.name
        : disk(e) || e.kind === 'web'
          ? x
          : e.name,
    );
  if (e.kind === 'custom') {
    const a = c.custom.find((a) => 'user:' + a.id === x && a.enabled);
    if (!a) throw Error();
    if (a.type === 'command') return main('cmd:' + a.target);
    return operation(a.type === 'path' ? 'open' : a.type, a.target);
  }
  if (e.kind === 'web') return operation('web', x);
  if (e.kind === 'setting' && x.startsWith('sys:')) return operation('system', x.slice(4));
  if (disk(e) || e.kind === 'app') return operation(op, x);
  return main(x);
}
