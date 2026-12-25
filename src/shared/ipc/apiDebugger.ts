import { invokeIpc } from './client';

export interface ApiField {
  key: string;
  value: string;
  description: string;
  enabled: boolean;
  sensitive: boolean;
}

export type AuthKind = 'inherit' | 'none' | 'bearer' | 'basic' | 'header' | 'query' | 'oauth';
export interface ApiOAuthConfig {
  authorizationUrl: string;
  tokenUrl: string;
  clientId: string;
  scope: string;
  expiresAt: number | null;
}
export interface ApiAuth {
  kind: AuthKind;
  key: string;
  reference: string;
  oauth: ApiOAuthConfig;
}

export type BodyKind =
  | 'none'
  | 'json'
  | 'xml'
  | 'text'
  | 'html'
  | 'javascript'
  | 'form'
  | 'multipart'
  | 'binary'
  | 'graphql';

export interface ApiAttachment {
  id: string;
  name: string;
  field: string;
}

export interface ApiNetworkOptions {
  proxy: 'system' | 'direct' | 'custom';
  proxyUrl: string;
  proxyUser: string;
  proxySecret: string;
  connectTimeoutMs: number;
  ca: ApiAttachment | null;
  identity: ApiAttachment | null;
  identitySecret: string;
}

export interface ApiRequest {
  name: string;
  method: string;
  url: string;
  query: ApiField[];
  headers: ApiField[];
  variables: ApiField[];
  auth: ApiAuth;
  body: {
    kind: BodyKind;
    text: string;
    fields: ApiField[];
    files: ApiAttachment[];
    variables: string;
    operation: string;
  };
  collectionId: string;
  folderId: string;
  timeoutMs: number;
  redirects: number;
  eventStream: boolean;
  network: ApiNetworkOptions;
  websocket: boolean;
  grpc: boolean;
  grpcSchema: ApiAttachment | null;
  grpcMethod: string;
  assertions: ApiAssertion[];
  extractions: ApiExtraction[];
}

export type ApiCheck =
  | 'status'
  | 'maxTime'
  | 'header'
  | 'jsonExists'
  | 'jsonEquals'
  | 'jsonType'
  | 'contains'
  | 'matches'
  | 'maxBytes';
export interface ApiAssertion {
  kind: ApiCheck;
  key: string;
  expected: string;
  enabled: boolean;
}
export interface ApiExtraction {
  name: string;
  pointer: string;
}
export interface ApiCheckResult {
  index: number;
  kind: ApiCheck;
  passed: boolean;
  expected: string;
  actual: string | null;
}

export interface ApiFolder {
  id: string;
  name: string;
  parentId: string;
}

export interface ApiCollection {
  id: string;
  name: string;
  description: string;
  variables: ApiField[];
  headers: ApiField[];
  auth: ApiAuth;
  folders: ApiFolder[];
}

export interface ApiEnvironment {
  id: string;
  name: string;
  variables: ApiField[];
}

export interface ApiTab {
  id: string;
  request: ApiRequest;
  savedId: string;
  pinned: boolean;
}

export interface ApiSavedRequest {
  id: string;
  request: ApiRequest;
  favorite: boolean;
  usedAt: number;
}

export interface ApiWorkspace {
  tabs: ApiTab[];
  closed: ApiTab[];
  activeId: string;
  saved: ApiSavedRequest[];
  collections: ApiCollection[];
  environments: ApiEnvironment[];
  environmentId: string;
  global: ApiField[];
  variables: ApiField[];
  sidebarSize: number;
  requestSize: number;
  requestWidth: number;
  sideBySide: boolean;
}

export interface ApiPreferences {
  privateHistory: boolean;
  historyDays: number;
  historyLimit: number;
  historyMegabytes: number;
  historyBody: boolean;
  historyBodyKib: number;
}

export interface ApiExecution {
  request: ApiRequest;
  collection?: ApiCollection;
  global: ApiField[];
  workspace: ApiField[];
  environment: ApiField[];
  temporary: ApiField[];
  environmentName: string;
}

export interface ApiHeader {
  name: string;
  value: string;
  generated: boolean;
  masked: boolean;
}

export interface ApiTimingPhase {
  offsetMs: number;
  durationMs: number;
}

export type ApiConnectionTiming =
  | {
      kind: 'fresh';
      setup: ApiTimingPhase;
      dns: ApiTimingPhase | null;
      tcp: ApiTimingPhase | null;
      tls: ApiTimingPhase | null;
    }
  | { kind: 'proxy'; setup: ApiTimingPhase }
  | { kind: 'reused' | 'redirected' | 'unavailable' };

export interface ApiResponse {
  id: string;
  status: number;
  reason: string;
  protocol: string;
  url: string;
  remoteAddress: string | null;
  certificateSha256: string | null;
  receivedAt: number;
  connection: ApiConnectionTiming;
  headersMs: number;
  downloadMs: number;
  totalMs: number;
  headers: ApiHeader[];
  requestHeaders: ApiHeader[];
  contentType: string;
  bytes: number;
  checks: ApiCheckResult[];
  extracted: [string, string][];
}

export interface ApiHistoryItem {
  id: string;
  method: string;
  url: string;
  environment: string;
  status: number | null;
  totalMs: number;
  receivedAt: number;
  favorite: boolean;
  hasBody: boolean;
}

export interface ApiHistoryQuery {
  favoritesOnly?: boolean;
  failuresOnly?: boolean;
  url: string;
  method: string;
  status: string;
  environment: string;
  offset: number;
}

export interface ApiCookieKey {
  originHost: string;
  name: string;
  domain: string;
  path: string;
}

export interface ApiCookie extends ApiCookieKey {
  hostOnly: boolean;
  secure: boolean;
  httpOnly: boolean;
  sameSite: string;
  expiresAt: number | null;
}

export interface ApiWsMessage {
  sequence: number;
  receivedAt: number;
  outgoing: boolean;
  kind: 'text' | 'binary' | 'ping' | 'pong' | 'close';
  data: string;
}

export interface ApiWsSnapshot {
  status: 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'disconnected';
  messages: ApiWsMessage[];
}

export interface ApiGrpcResult {
  code: number;
  status: string;
  description: string;
  elapsedMs: number;
  message: string;
  metadata: ApiHeader[];
}

export interface ApiRunnerOptions {
  executions: ApiExecution[];
  loops: number;
  intervalMs: number;
  stopOnFailure: boolean;
  title: string;
}

export interface ApiRunStep {
  id: string;
  name: string;
  method: string;
  status: number | null;
  elapsedMs: number | null;
  passed: boolean;
  errorKey: string | null;
  checks: ApiCheckResult[];
}

export interface ApiRunSnapshot {
  status: 'running' | 'paused' | 'cancelling' | 'cancelled' | 'completed' | 'failed';
  total: number;
  steps: ApiRunStep[];
}

export const apiDebugger = {
  workspace: () => invokeIpc<ApiWorkspace>('api_workspace'),
  save: (workspace: ApiWorkspace) =>
    invokeIpc<void, { workspace: ApiWorkspace }>('api_save_workspace', { workspace }),
  send: (id: string, execution: ApiExecution, recordHistory = true) =>
    invokeIpc<ApiResponse, { id: string; execution: ApiExecution; recordHistory: boolean }>(
      'api_send',
      { id, execution, recordHistory },
      { timeoutMs: Math.max(100, execution.request.timeoutMs) + 20_000, requestId: id },
    ),
  cancel: (id: string) => invokeIpc<void, { id: string }>('api_cancel', { id }),
  progress: (id: string) => invokeIpc<ApiResponse | null, { id: string }>('api_progress', { id }),
  preview: (execution: ApiExecution) =>
    invokeIpc<{ address: string | null; headers: ApiHeader[] }, { execution: ApiExecution }>(
      'api_preview_request',
      { execution },
    ),
  read: (id: string, offset: number, count: number) =>
    invokeIpc<string, { id: string; offset: number; count: number }>('api_read_response', {
      id,
      offset,
      count,
    }),
  searchResponse: (id: string, offset: number, query: string) =>
    invokeIpc<[number[], number | null], { id: string; offset: number; query: string }>(
      'api_search_response',
      { id, offset, query },
    ),
  download: (id: string, title: string) =>
    invokeIpc<boolean, { id: string; title: string }>(
      'api_save_response',
      { id, title },
      { timeoutMs: 3_600_000 },
    ),
  secret: (id: string, value: string | null) =>
    invokeIpc<void, { id: string; value: string | null }>('api_update_secret', { id, value }),
  upload: (id: string, title: string) =>
    invokeIpc<ApiAttachment | null, { id: string; title: string }>(
      'api_pick_upload',
      { id, title },
      { timeoutMs: 3_600_000 },
    ),
  droppedUploads: (limit: number) =>
    invokeIpc<ApiAttachment[], { limit: number }>('api_dropped_uploads', { limit }),
  droppedImport: () => invokeIpc<string | null>('api_dropped_import'),
  openApiYaml: (source: string) =>
    invokeIpc<string, { source: string }>('api_yaml_to_json', { source }),
  clipboard: (value: string | null) =>
    invokeIpc<string | null, { value: string | null }>('api_clipboard', { value }),
  file: (title: string, contents: string | null) =>
    invokeIpc<string | null, { title: string; contents: string | null }>(
      'api_file_text',
      { title, contents },
      { timeoutMs: 3_600_000 },
    ),
  history: (query: ApiHistoryQuery) =>
    invokeIpc<{ items: ApiHistoryItem[]; hasMore: boolean }, { query: ApiHistoryQuery }>(
      'api_history',
      { query },
    ),
  restoreHistory: (id: string) =>
    invokeIpc<ApiRequest | null, { id: string }>('api_history_restore', { id }),
  historyBody: (id: string, offset: number) =>
    invokeIpc<
      { contentType: string; base64: string; total: number } | null,
      { id: string; offset: number }
    >('api_history_body', { id, offset }),
  changeHistory: (ids: string[], favorite: boolean | null, clear = false) =>
    invokeIpc<void, { ids: string[]; favorite: boolean | null; clear: boolean }>(
      'api_change_history',
      { ids, favorite, clear },
    ),
  cookies: () => invokeIpc<ApiCookie[]>('api_cookies'),
  editCookie: (url: string, raw: string) =>
    invokeIpc<void, { url: string; raw: string }>('api_cookie_edit', { url, raw }),
  removeCookie: (key: ApiCookieKey | null) =>
    invokeIpc<void, { key: ApiCookieKey | null }>('api_cookie_remove', { key }),
  connectWs: (id: string, execution: ApiExecution, reconnects: number) =>
    invokeIpc<void, { id: string; execution: ApiExecution; reconnects: number }>('api_ws_connect', {
      id,
      execution,
      reconnects,
    }),
  wsSnapshot: (id: string, after: number) =>
    invokeIpc<ApiWsSnapshot, { id: string; after: number }>('api_ws_snapshot', { id, after }),
  wsAction: (id: string, kind: string, text = '') =>
    invokeIpc<void, { id: string; kind: string; text: string }>('api_ws_action', {
      id,
      kind,
      text,
    }),
  oauth: (config: ApiOAuthConfig, id: string, refresh: boolean, completionMessage: string) =>
    invokeIpc<
      { expiresAt: number | null; refreshable: boolean },
      { config: ApiOAuthConfig; id: string; refresh: boolean; completionMessage: string }
    >('api_oauth_exchange', { config, id, refresh, completionMessage }, { timeoutMs: 185_000 }),
  cancelOAuth: () => invokeIpc<void>('api_oauth_cancel'),
  grpcMethods: (id: string) => invokeIpc<string[], { id: string }>('api_grpc_methods', { id }),
  grpc: (id: string, execution: ApiExecution) =>
    invokeIpc<ApiGrpcResult, { id: string; execution: ApiExecution }>(
      'api_grpc_send',
      { id, execution },
      {
        timeoutMs: Math.min(600_000, Math.max(100, execution.request.timeoutMs)) + 15_000,
        requestId: id,
      },
    ),
  startRunner: (options: ApiRunnerOptions) =>
    invokeIpc<void, { options: ApiRunnerOptions }>('api_runner_start', { options }),
  runner: () => invokeIpc<ApiRunSnapshot | null>('api_runner_status'),
  controlRunner: (action: 'pause' | 'resume' | 'cancel') =>
    invokeIpc<void, { action: string }>('api_runner_control', { action }),
};
