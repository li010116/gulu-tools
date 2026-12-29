import { emit, listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from '@/shared/ipc';
import {
  launcherEventTarget,
  LAUNCHER_LOCAL_ACK_EVENT,
  LAUNCHER_LOCAL_ROUTE_EVENT,
  LAUNCHER_MAIN_PING_EVENT,
  LAUNCHER_MAIN_READY_EVENT,
  LAUNCHER_ROUTE_ACK_EVENT,
  LAUNCHER_ROUTE_EVENT,
  control,
  operation,
  type Entry,
  type Kind,
  type LauncherLocateFailureReason,
  type LauncherRouteAck,
  type LauncherRouteRequest,
} from '@/shared/ipc/launcher';
import { commands, type Config } from './providers';

export const ALLOWED_LAUNCHER_ROUTE_RE =
  /^\/(?:settings|monitor|process|frp|api|clipboard|launcher)(?:\?[a-zA-Z0-9_=&.%:+-]+)?$/;

export class LauncherLocateError extends Error {
  readonly code: string;
  readonly reason: LauncherLocateFailureReason;

  constructor(reason: LauncherLocateFailureReason) {
    super(`Launcher locate failed: ${reason}`);
    this.name = 'LauncherLocateError';
    this.reason = reason;
    this.code =
      reason === 'revoked'
        ? 'PERMISSION_DENIED'
        : reason === 'timeout'
          ? 'TIMEOUT'
          : reason === 'invalid'
            ? 'INVALID_ARGUMENT'
            : 'NOT_FOUND';
  }
}

export const disk = (e: Entry) =>
  ['app', 'folder', 'file'].includes(e.kind) && !e.target.startsWith('shell:');

export function isAllowedLauncherRoute(target: string): boolean {
  return ALLOWED_LAUNCHER_ROUTE_RE.test(target) && !target.includes('..');
}

async function waitForMainReady(timeoutMs = 1500): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    if (getCurrentWindow().label === 'main') return;
  } catch {
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    let unlisten: UnlistenFn | undefined;
    let retryTimer: ReturnType<typeof setInterval> | undefined;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (retryTimer) clearInterval(retryTimer);
      unlisten?.();
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    void listen(LAUNCHER_MAIN_READY_EVENT, () => finish())
      .then((fn) => {
        if (settled) {
          fn();
        } else {
          unlisten = fn;
          void emit(LAUNCHER_MAIN_PING_EVENT, null).catch(() => {});
          retryTimer = setInterval(() => {
            void emit(LAUNCHER_MAIN_PING_EVENT, null).catch(() => {});
          }, 180);
        }
      })
      .catch(finish);
  });
}

export async function dispatchLauncherRoute(
  target: string,
  options: { kind?: Kind; timeoutMs?: number; requireAck?: boolean } = {},
): Promise<void> {
  if (!isAllowedLauncherRoute(target)) {
    throw new LauncherLocateError('invalid');
  }
  const requestId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const payload: LauncherRouteRequest = { requestId, target, kind: options.kind };
  const requireAck = options.requireAck ?? true;
  const timeoutMs = options.timeoutMs ?? 4000;

  let sameWindow = !isTauriRuntime();
  if (!sameWindow) {
    try {
      sameWindow = getCurrentWindow().label === 'main';
    } catch {
      sameWindow = true;
    }
  }

  if (!sameWindow) {
    await control('main');
    await waitForMainReady();
  }
  const send = async () => {
    if (sameWindow) {
      launcherEventTarget().dispatchEvent(
        new CustomEvent<LauncherRouteRequest>(LAUNCHER_LOCAL_ROUTE_EVENT, { detail: payload }),
      );
    } else {
      await emit(LAUNCHER_ROUTE_EVENT, payload);
    }
  };
  if (!requireAck) return send();

  // Subscribe before dispatch so a fast navigation cannot outrun the listener.
  let receive!: (ack: LauncherRouteAck) => void;
  const response = new Promise<LauncherRouteAck>((resolve) => {
    receive = (ack) => {
      if (ack?.requestId === requestId) resolve(ack);
    };
  });
  const onLocalAck = (event: Event) => receive((event as CustomEvent<LauncherRouteAck>).detail);
  const off = sameWindow
    ? undefined
    : await listen<LauncherRouteAck>(LAUNCHER_ROUTE_ACK_EVENT, (event) => receive(event.payload));
  if (sameWindow) launcherEventTarget().addEventListener(LAUNCHER_LOCAL_ACK_EVENT, onLocalAck);
  const timer = setTimeout(() => receive({ requestId, ok: false, reason: 'timeout' }), timeoutMs);
  try {
    await send();
    const ack = await response;
    if (!ack.ok) throw new LauncherLocateError(ack.reason ?? 'notFound');
  } finally {
    clearTimeout(timer);
    if (sameWindow) launcherEventTarget().removeEventListener(LAUNCHER_LOCAL_ACK_EVENT, onLocalAck);
    off?.();
  }
}

export async function main(target: string, kind?: Kind) {
  if (target.startsWith('cmd:')) {
    const id = target.slice(4);
    if (!commands().some((c) => c.id === id)) throw new LauncherLocateError('invalid');
    if (!id.endsWith('.openOverlay')) {
      await control('main');
      await waitForMainReady();
    }
    await emit('app:command-triggered', id);
    return;
  }
  await dispatchLauncherRoute(target, { kind, requireAck: true });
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
    if (!a) throw new LauncherLocateError('invalid');
    if (a.type === 'command') return main('cmd:' + a.target, 'command');
    return operation(a.type === 'path' ? 'open' : a.type, a.target);
  }
  if (e.kind === 'web') return operation('web', x);
  if (e.kind === 'setting' && x.startsWith('sys:')) return operation('system', x.slice(4));
  if (disk(e) || e.kind === 'app') return operation(op, x);
  return main(x, e.kind);
}
