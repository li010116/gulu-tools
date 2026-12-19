import type {
  ApiAuth,
  ApiField,
  ApiPreferences,
  ApiRequest,
  ApiWorkspace,
} from '@/shared/ipc/apiDebugger';
import { redactJsonText } from './jsonText';

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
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
};

export function sensitiveKey(key: string): boolean {
  return /token|secret|password|api[-_]?key|^(key|authorization|proxy-authorization|cookie|set-cookie|signature)$/i.test(
    key,
  );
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
