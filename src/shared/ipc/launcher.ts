import { invokeIpc } from './client';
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
export interface Entry {
  section?: string;
  kind: Kind;
  target: string;
  name: string;
  detail: string;
  size?: number;
  modified?: number;
}
export interface Hit {
  entry: Entry;
  score: number;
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
  category: string;
  directory: string;
  shallow?: boolean;
  min: number;
  max: number;
  after: number;
  before: number;
  exact: boolean;
  pidOnly: boolean;
  id: number;
  marks: Marks;
  limit: number;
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
