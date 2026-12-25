import type {
  ApiAuth,
  ApiCollection,
  ApiField,
  ApiPreferences,
  ApiRequest,
  ApiTab,
  ApiWorkspace,
} from '@/shared/ipc/apiDebugger';
import { redactJsonText } from './jsonText';

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export const PROTOCOLS = ['HTTP', 'WebSocket', 'SSE', 'GraphQL', 'gRPC'] as const;
export type Protocol = (typeof PROTOCOLS)[number];

export function protocolOf(request: ApiRequest): Protocol {
  if (request.grpc) return 'gRPC';
  if (request.websocket || /^wss?:\/\//i.test(request.url)) return 'WebSocket';
  if (request.eventStream) return 'SSE';
  return request.body.kind === 'graphql' ? 'GraphQL' : 'HTTP';
}

export function switchProtocol(request: ApiRequest, protocol: Protocol): ApiRequest {
  const websocket = protocol === 'WebSocket';
  const grpc = protocol === 'gRPC';
  const graphql = protocol === 'GraphQL';
  const url = websocket
    ? request.url.replace(/^http(s?):\/\//i, 'ws$1://')
    : request.url.replace(/^ws(s?):\/\//i, 'http$1://');
  const kind = graphql
    ? 'graphql'
    : grpc
      ? 'json'
      : request.body.kind === 'graphql'
        ? 'none'
        : request.body.kind;
  return {
    ...request,
    url,
    websocket,
    grpc,
    eventStream: protocol === 'SSE',
    method: graphql ? 'POST' : request.method,
    body: { ...request.body, kind },
  };
}

export function requestLabel(request: ApiRequest) {
  const protocol = protocolOf(request);
  return protocol === 'HTTP' ? request.method : protocol === 'WebSocket' ? 'WS' : protocol;
}

export const defaultPreferences: ApiPreferences = {
  privateHistory: false,
  historyDays: 30,
  historyLimit: 2000,
  historyMegabytes: 8,
  historyBody: false,
  historyBodyKib: 128,
};

export const newField = (key = '', value = ''): ApiField => ({
  key,
  value,
  enabled: true,
  description: '',
  sensitive: false,
});
export const newAuth = (): ApiAuth => ({
  kind: 'inherit',
  key: '',
  reference: '',
  oauth: { authorizationUrl: '', tokenUrl: '', clientId: '', scope: '', expiresAt: null },
});
export function newCollection(name = ''): ApiCollection {
  return {
    id: crypto.randomUUID(),
    name,
    description: '',
    variables: [],
    headers: [],
    folders: [],
    auth: newAuth(),
  };
}

export const newRequest = (): ApiRequest => ({
  method: 'GET',
  url: '',
  name: '',
  query: [],
  headers: [],
  variables: [],
  body: { kind: 'none', text: '', fields: [], files: [], variables: '', operation: '' },
  auth: newAuth(),
  collectionId: '',
  folderId: '',
  timeoutMs: 30_000,
  redirects: 0,
  eventStream: false,
  network: {
    proxy: 'system',
    proxyUrl: '',
    proxyUser: '',
    proxySecret: '',
    connectTimeoutMs: 15_000,
    ca: null,
    identity: null,
    identitySecret: '',
  },
  websocket: false,
  grpc: false,
  grpcSchema: null,
  grpcMethod: '',
  assertions: [],
  extractions: [],
});
export const emptyWorkspace: ApiWorkspace = {
  tabs: [],
  closed: [],
  activeId: '',
  saved: [],
  collections: [],
  environments: [],
  environmentId: '',
  global: [],
  variables: [],
  sidebarSize: 26,
  requestSize: 49,
  requestWidth: 50,
  sideBySide: false,
};

export function sensitiveKey(key: string): boolean {
  return /token|secret|password|api[-_]?key|^(key|authorization|proxy-authorization|cookie|set-cookie|signature)$/i.test(
    key,
  );
}

export function apiSearchTargets(data: ApiWorkspace) {
  // Never fall back to the URL, request contents, descriptions or credential fields.
  const targets: { id: string; title: string; descriptionKey: string }[] = [];
  function add(kind: 'request' | 'collection', id: string, name: string) {
    const title = name.trim();
    if (
      !title ||
      !/^[a-zA-Z0-9_-]{1,96}$/.test(id) ||
      sensitiveKey(title) ||
      /:\/\/|[?&=\r\n]|\{\{|\b(?:bearer|basic|authorization|cookie)\b|[A-Za-z0-9_-]{32,}/i.test(
        title,
      )
    )
      return;
    targets.push({
      id: kind + ':' + id,
      title,
      descriptionKey: kind === 'collection' ? 'api:collection' : 'api:request',
    });
  }
  for (const collection of data.collections) add('collection', collection.id, collection.name);
  for (const item of data.saved) add('request', item.id, item.request.name);
  return targets;
}

export function requestAddress(request: ApiRequest): string {
  const query = request.query
    .filter((row) => row.enabled && row.key)
    .map((row) => `${encodeTemplate(row.key)}=${encodeTemplate(row.value)}`)
    .join('&');
  return query ? `${request.url.split('#')[0]}?${query}` : request.url;
}

function encodeTemplate(value: string): string {
  return value
    .split(/(\{\{[^{}]+\}\})/g)
    .map((part) => (part.startsWith('{{') && part.endsWith('}}') ? part : encodeURIComponent(part)))
    .join('');
}

export function updateAddress(request: ApiRequest, address: string): ApiRequest {
  const [withoutHash] = address.split('#', 1);
  const queryAt = (withoutHash ?? address).indexOf('?');
  const url = queryAt < 0 ? address : address.slice(0, queryAt);
  const parsed = queryAt < 0 ? [] : [...new URLSearchParams(withoutHash?.slice(queryAt + 1))];
  const remaining = [...request.query];
  const query = parsed.map(([key, value]) => {
    const index = remaining.findIndex((row) => row.enabled && row.key === key);
    if (index < 0) return newField(key, value);
    const existing = remaining.splice(index, 1)[0]!;
    return { ...existing, value };
  });
  return { ...request, url, query: [...query, ...remaining.filter((row) => !row.enabled)] };
}

export function moveSavedRequests(
  data: ApiWorkspace,
  ids: ReadonlySet<string>,
  collectionId: string,
  folderId: string,
) {
  const collection = data.collections.find((item) => item.id === collectionId);
  if (
    (collectionId && !collection) ||
    (folderId && !collection?.folders.some((item) => item.id === folderId))
  )
    return data;
  const move = (request: ApiRequest) => ({ ...request, collectionId, folderId });
  const update = (tab: ApiTab) =>
    tab.savedId && ids.has(tab.savedId) ? { ...tab, request: move(tab.request) } : tab;
  return {
    ...data,
    saved: data.saved.map((item) =>
      ids.has(item.id) ? { ...item, request: move(item.request) } : item,
    ),
    tabs: data.tabs.map(update),
    closed: data.closed.map(update),
  };
}

export function updateSavedRequest(
  data: ApiWorkspace,
  id: string,
  patch: Partial<Pick<ApiRequest, 'name' | 'collectionId' | 'folderId'>>,
  targetId?: string,
) {
  const index = data.saved.findIndex((item) => item.id === id);
  if (index === -1) return data;
  const saved = [...data.saved];
  const item = saved[index]!;
  saved[index] = { ...item, request: { ...item.request, ...patch } };
  const updateTab = (tab: ApiTab) =>
    tab.savedId === id ? { ...tab, request: { ...tab.request, ...patch } } : tab;
  return {
    ...data,
    saved: targetId
      ? moveItem(
          saved,
          index,
          saved.findIndex((row) => row.id === targetId),
        )
      : saved,
    tabs: data.tabs.map(updateTab),
    closed: data.closed.map(updateTab),
  };
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  next.splice(to, 0, next.splice(from, 1)[0]!);
  return next;
}

/** Remove credential references and avoid exporting private upload handles. */
export function portableFields(fields: ApiField[], variables = false): ApiField[] {
  return fields.map((row) => ({
    ...row,
    value:
      (variables && row.sensitive) ||
      ((row.sensitive || sensitiveKey(row.key)) && !/^\{\{[^{}]+\}\}$/.test(row.value))
        ? ''
        : row.value,
  }));
}

export function portableRequest(request: ApiRequest): ApiRequest {
  return {
    ...request,
    url: request.url.replace(/(\/\/)[^/?#]*@/, '$1'),
    query: portableFields(request.query),
    headers: portableFields(request.headers),
    variables: portableFields(request.variables, true),
    auth: {
      ...request.auth,
      reference: /^\{\{[^{}]+\}\}$/.test(request.auth.reference) ? request.auth.reference : '',
      oauth: {
        ...request.auth.oauth,
        authorizationUrl: request.auth.oauth.authorizationUrl.split('?')[0] ?? '',
        tokenUrl: request.auth.oauth.tokenUrl.split('?')[0] ?? '',
        expiresAt: null,
      },
    },
    body: {
      ...request.body,
      text:
        request.body.kind === 'json'
          ? redactJsonText(request.body.text, sensitiveKey)
          : request.body.text,
      variables: redactJsonText(request.body.variables, sensitiveKey),
      fields: portableFields(request.body.fields),
      files: [],
    },
    assertions: request.assertions.map((item) => ({
      ...item,
      expected: item.key.split('/').some(sensitiveKey) ? '' : item.expected,
    })),
    grpcSchema: null,
    network: {
      ...request.network,
      proxyUrl: request.network.proxyUrl.replace(/(\/\/)[^/?#]*@/, '$1'),
      proxySecret: '',
      identitySecret: '',
      ca: null,
      identity: null,
    },
  };
}
