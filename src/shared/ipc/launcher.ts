import { emit } from '@tauri-apps/api/event';
import { invokeIpc, isTauriRuntime } from './client';

export type Kind =
  | 'app'
  | 'file'
  | 'folder'
  | 'command'
  | 'setting'
  | 'port'
  | 'process'
  | 'api'
  | 'frp'
  | 'clip'
  | 'calc'
  | 'web'
  | 'custom';

export type MatchReason =
  | 'exactAlias'
  | 'exactName'
  | 'exactExe'
  | 'exactPort'
  | 'exactPid'
  | 'fileStem'
  | 'fullPinyin'
  | 'fullInitials'
  | 'synonym'
  | 'aliasWord'
  | 'namePrefix'
  | 'aliasPrefix'
  | 'nameWord'
  | 'pinyinPrefix'
  | 'initialsPrefix'
  | 'phrase'
  | 'nameContains'
  | 'aliasContains'
  | 'pinyinContains'
  | 'initialsContains'
  | 'detailMatch'
  | 'pathMatch'
  | 'fuzzy'
  | 'calc'
  | 'webFallback'
  | 'home';

export interface Entry {
  id?: string;
  section?: string;
  kind: Kind;
  target: string;
  name: string;
  detail: string;
  subtitle?: string;
  sources?: string[];
  size?: number;
  modified?: number;
}

export interface Hit {
  id?: string;
  entry: Entry;
  score: number;
  tier?: number;
  relevance?: number;
  reason?: MatchReason;
  prefBoost?: number;
  source?: string;
  sources?: string[];
}

export interface Mark {
  reference?: string;
  last?: number;
  count?: number;
  fav?: boolean;
  pin?: boolean;
  hotkey?: string;
  hidden?: boolean;
  alias?: string;
  order?: number;
}

export type Marks = Record<string, Mark>;

export interface Status {
  busy: boolean;
  revision: number;
  paused: boolean;
  errors: number;
  count: number;
  bytes: number;
  capped: boolean;
}

export interface Preview {
  created?: number;
  modified?: number;
  size: number;
  text?: string;
  image?: string;
  dimensions?: string;
  truncated?: boolean;
}

export interface Query {
  text: string;
  scope: Kind | '';
  ext: string;
  exts?: string[];
  category: string;
  directory: string;
  excludeDirs?: string[];
  shallow?: boolean;
  nameOnly?: boolean;
  min: number;
  max: number;
  maxExclusive?: number;
  after: number;
  before: number;
  exact: boolean;
  pidOnly: boolean;
  appsOnly?: boolean;
  namesOnly?: boolean;
  id: number;
  marks: Marks;
  limit: number;
}

export interface LauncherRouteRequest {
  requestId: string;
  target: string;
  kind?: Kind;
}

export type LauncherLocateFailureReason = 'notFound' | 'exited' | 'revoked' | 'invalid' | 'timeout';

export interface LauncherRouteAck {
  requestId: string;
  ok: boolean;
  reason?: LauncherLocateFailureReason;
}

export const LAUNCHER_ROUTE_EVENT = 'app:launcher-route';
export const LAUNCHER_ROUTE_ACK_EVENT = 'app:launcher-route-ack';
export const LAUNCHER_MAIN_PING_EVENT = 'app:launcher-main-ping';
export const LAUNCHER_MAIN_READY_EVENT = 'app:launcher-main-ready';
export const LAUNCHER_LOCAL_ROUTE_EVENT = 'dt:launcher-route';
export const LAUNCHER_LOCAL_ACK_EVENT = 'dt:launcher-route-ack';

const fallbackEventTarget = new EventTarget();

export function launcherEventTarget(): EventTarget {
  return typeof window !== 'undefined' ? window : fallbackEventTarget;
}

export function emitLauncherRouteAck(ack: LauncherRouteAck): void {
  launcherEventTarget().dispatchEvent(
    new CustomEvent<LauncherRouteAck>(LAUNCHER_LOCAL_ACK_EVENT, { detail: ack }),
  );
  if (isTauriRuntime()) {
    void emit(LAUNCHER_ROUTE_ACK_EVENT, ack).catch(() => {});
  }
}

export function reportLauncherLocateResult(
  requestId: string | null | undefined,
  ok: boolean,
  reason?: LauncherLocateFailureReason,
): void {
  if (!requestId) return;
  emitLauncherRouteAck(ok ? { requestId, ok: true } : { requestId, ok: false, reason });
}

export const control = (
  action:
    | 'main'
    | 'hide'
    | 'toggle'
    | 'clear'
    | 'refresh'
    | 'status'
    | 'resetPlacement'
    | 'stopArea'
    | 'clearArea',
) => invokeIpc<Status, { action: string }>('control', { action });

export const openLauncher = async () => {
  await control('toggle');
};

export const operation = <T = void>(action: string, target: string) =>
  invokeIpc<T, { action: string; target: string }>(
    'operation',
    { action, target },
    { timeoutMs: 60000 },
  );

export const catalog = (kind: string, q: string, signal: AbortSignal) =>
  invokeIpc<Entry[], { kind: string; q: string }>(
    'catalog',
    { kind, q },
    { signal, timeoutMs: 4000 },
  );

export const match = (query: Query, signal: AbortSignal, rows?: Entry[]) =>
  invokeIpc<Hit[], { query: Query }>(
    'search',
    { query: { ...query, ...(rows ? { rows } : {}) } },
    { signal, timeoutMs: 5000, requestId: String(query.id) },
  );
