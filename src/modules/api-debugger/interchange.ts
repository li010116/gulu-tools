import { AppError } from '@/shared/errors';
import type { ApiCollection, ApiEnvironment, ApiRequest } from '@/shared/ipc/apiDebugger';
import {
  newAuth,
  newField,
  newRequest,
  portableFields,
  portableRequest,
  sensitiveKey,
  updateAddress,
} from './requestModel';

function invalid() {
  return new AppError({ code: 'INVALID_ARGUMENT', messageKey: 'api:errors.import' });
}

function curlWords(text: string): string[] {
  const words: string[] = [];
  let word = '';
  let quote = '';
  let started = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '\\' && quote !== "'") {
      const next = text[++i];
      if (next === undefined) throw invalid();
      if (next === '\r' && text[i + 1] === '\n') i++;
      else if (next !== '\n') {
        word += next;
        started = true;
      }
    } else if (quote) {
      if (char === quote) quote = '';
      else word += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) words.push(word);
      word = '';
      started = false;
    } else {
      if (';|&<>'.includes(char)) throw invalid();
      word += char;
      started = true;
    }
  }
  if (quote) throw invalid();
  if (started) words.push(word);
  return words;
}

interface ImportBundle {
  collections: ApiCollection[];
  requests: ApiRequest[];
  environments: ApiEnvironment[];
  warnings: boolean;
}

export function readCurl(text: string): ApiRequest {
  const words = curlWords(text);
  if (!/^curl(?:\.exe)?$/i.test(words.shift() ?? '')) throw invalid();
  let method = '';
  let url = '';
  let useQuery = false;
  const payloads: string[] = [];
  const headers = [];
  let redirects = 0;
  let timeoutMs = 30_000;
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const equals = word.startsWith('--') ? word.indexOf('=') : -1;
    const flag = equals > 0 ? word.slice(0, equals) : word;
    const arg = () => {
      const value = equals > 0 ? word.slice(equals + 1) : words[++i];
      if (value === undefined) throw invalid();
      return value;
    };
    switch (flag) {
      case '-X':
      case '--request':
        method = arg();
        break;
      case '--url':
        url = arg();
        break;
      case '-H':
      case '--header': {
        const value = arg();
        const colon = value.indexOf(':');
        if (colon < 1) throw invalid();
        const key = value.slice(0, colon);
        const row = newField(key, value.slice(colon + 1).trimStart());
        row.sensitive = sensitiveKey(key);
        if (row.sensitive) row.value = '';
        headers.push(row);
        break;
      }
      case '-d':
      case '--data':
      case '--data-raw':
      case '--data-binary': {
        const value = arg();
        if (flag !== '--data-raw' && value.startsWith('@')) throw invalid();
        payloads.push(value);
        break;
      }
      case '-G':
      case '--get':
        useQuery = true;
        break;
      case '-L':
      case '--location':
        redirects = 5;
        break;
      case '-I':
      case '--head':
        method = 'HEAD';
        break;
      case '-m':
      case '--max-time': {
        const number = Number(arg());
        if (!Number.isFinite(number) || number <= 0) throw invalid();
        timeoutMs = Math.round(Math.min(3600, number) * 1000);
        break;
      }
      case '-s':
      case '-S':
      case '-sS':
      case '--silent':
      case '--show-error':
        break;
      default:
        if (flag.startsWith('-') || url) throw invalid();
        url = flag;
    }
  }
  if (!/^(https?:\/\/|\{\{)/i.test(url) || (method && !/^[!#$%&'*+.^_`|~\w-]+$/.test(method)))
    throw invalid();
  let request = updateAddress(newRequest(), url);
  const contentType = headers.find((row) => row.key.toLowerCase() === 'content-type')?.value;
  if (payloads.length && useQuery) {
    request = {
      ...request,
      query: [
        ...request.query,
        ...[...new URLSearchParams(payloads.join('&'))].map(([key, value]) => newField(key, value)),
      ],
    };
  } else if (payloads.length) {
    request.body = {
      ...request.body,
      kind: contentType?.includes('json') ? 'json' : 'text',
      text: payloads.join('&'),
    };
    if (!contentType) headers.push(newField('Content-Type', 'application/x-www-form-urlencoded'));
  }
  return portableRequest({
    ...request,
    method: method || (payloads.length && !useQuery ? 'POST' : 'GET'),
    headers,
    redirects,
    timeoutMs,
  });
}

export function writeCurl(input: ApiRequest): string {
  const request = portableRequest(input);
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  const address =
    request.url +
    (request.query.some((row) => row.enabled && row.key && row.value)
      ? '?' +
        new URLSearchParams(
          request.query
            .filter((row) => row.enabled && row.key && row.value)
            .map(({ key, value }) => [key, value]),
        ).toString()
      : '');
  const args = [
    'curl',
    '-X',
    quote(request.method),
    '--url',
    quote(address),
    '--max-time',
    String(request.timeoutMs / 1000),
  ];
  for (const row of request.headers) {
    if (row.enabled && row.key && !row.sensitive && !sensitiveKey(row.key))
      args.push('-H', quote(`${row.key}: ${row.value}`));
  }
  const body = request.body;
  if (['json', 'xml', 'html', 'javascript', 'text'].includes(body.kind)) {
    if (
      body.kind === 'json' &&
      !request.headers.some((row) => row.enabled && row.key.toLowerCase() === 'content-type')
    ) {
      args.push('-H', quote('Content-Type: application/json'));
    }
    args.push('--data-raw', quote(body.text));
  }
  if (body.kind === 'form') {
    args.push(
      '--data-raw',
      quote(
        new URLSearchParams(
          body.fields.filter((row) => row.enabled && row.key).map(({ key, value }) => [key, value]),
        ).toString(),
      ),
    );
  }
  if (body.kind === 'graphql') {
    args.push(
      '-H',
      quote('Content-Type: application/json'),
      '--data-raw',
      quote(
        JSON.stringify({
          query: body.text,
          variables: body.variables ? JSON.parse(body.variables) : {},
          operationName: body.operation || undefined,
        }),
      ),
    );
  }
  return args.join(' ');
}

function object(value: unknown): Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
const str = (value: unknown) => (typeof value === 'string' ? value : '');
const array = (value: unknown) => (Array.isArray(value) ? value : []);

// Follow only JSON Pointers in this document. Imported files must not trigger I/O.
function openApiReader(root: Record<string, unknown>) {
  let remaining = 50000;
  let outputBudget = 8_000_000;
  function resolve(input: unknown): Record<string, unknown> {
    let value = object(input);
    const seen = new Set<string>();
    while (typeof value.$ref === 'string') {
      const ref = value.$ref;
      if (!ref.startsWith('#/') || seen.has(ref) || seen.size >= 32) return {};
      seen.add(ref);
      let pointer: string;
      try {
        pointer = decodeURIComponent(ref.slice(2));
      } catch {
        return {};
      }
      let target: unknown = root;
      for (const part of pointer.split('/')) {
        const key = part.replaceAll('~1', '/').replaceAll('~0', '~');
        if (--remaining < 0) throw invalid();
        if (!target || typeof target !== 'object' || !Object.hasOwn(target, key)) return {};
        target = (target as Record<string, unknown>)[key];
      }
      value = object(target);
    }
    return value;
  }
  const active = new Set<object>();
  function sample(raw: unknown, depth = 0): unknown {
    if (--remaining < 0) throw invalid();
    const schema = resolve(raw);
    if (active.has(schema) || depth > 24 || schema.readOnly === true) return undefined;
    for (const example of [
      schema.example,
      array(schema.examples)[0],
      schema.default,
      array(schema.enum)[0],
      schema.const,
    ]) {
      if (example !== undefined) {
        outputBudget -= JSON.stringify(example).length;
        if (outputBudget < 0) throw invalid();
        return example;
      }
    }
    active.add(schema);
    try {
      if (schema.items) {
        const item = sample(schema.items, depth + 1);
        return item === undefined ? [] : [item];
      }
      const fields = new Map<string, unknown>();
      for (const child of array(schema.allOf)) {
        for (const [key, value] of Object.entries(object(sample(child, depth + 1))))
          fields.set(key, value);
      }
      const variant = array(schema.oneOf)[0] ?? array(schema.anyOf)[0];
      if (variant) {
        const value = sample(variant, depth + 1);
        if (!schema.properties && !fields.size) return value;
        for (const [key, item] of Object.entries(object(value))) fields.set(key, item);
      }
      for (const [key, child] of Object.entries(object(schema.properties))) {
        const value = sample(child, depth + 1);
        if (value !== undefined) fields.set(key, value);
      }
      return fields.size || schema.type === 'object' ? Object.fromEntries(fields) : undefined;
    } finally {
      active.delete(schema);
    }
  }
  function example(source: Record<string, unknown>) {
    if (source.example !== undefined) return source.example;
    for (const item of Object.values(object(source.examples))) {
      const value = resolve(item).value;
      if (value !== undefined) return value;
    }
    return sample(source.schema);
  }
  function account(text: string) {
    outputBudget -= text.length;
    if (outputBudget < 0) throw invalid();
    return text;
  }
  return { resolve, example, account };
}

function readFields(value: unknown, importing = false) {
  const rows = array(value)
    .slice(0, 256)
    .map((value) => {
      const row = object(value);
      const key = str(row.key);
      const sensitive = row.sensitive === true || sensitiveKey(key) || row.type === 'secret';
      return {
        ...newField(key, sensitive ? '' : str(row.value)),
        enabled: row.enabled !== false && !row.disabled,
        description: str(row.description),
        sensitive: importing && sensitive,
      };
    });
  return rows;
}

export function readImport(text: string): ImportBundle {
  if (text.length > 8_000_000) throw invalid();
  const result: ImportBundle = { collections: [], requests: [], environments: [], warnings: false };
  if (/^\s*curl(?:\.exe)?\s/i.test(text)) {
    result.requests.push(readCurl(text.trim()));
    result.warnings = /(?:authorization|api-key|cookie)/i.test(text);
    return result;
  }
  let input: Record<string, unknown>;
  try {
    input = object(JSON.parse(text));
  } catch {
    throw invalid();
  }
  const collection = (name: string, description = ''): ApiCollection => ({
    id: crypto.randomUUID(),
    name,
    description,
    variables: [],
    headers: [],
    auth: newAuth(),
    folders: [],
  });
  if (input.format === 'desktop-tools-api' && input.version === 1) {
    const map = new Map<string, ApiCollection>();
    for (const item of array(input.collections).slice(0, 200)) {
      const raw = object(item);
      const next = collection(str(raw.name), str(raw.description));
      next.variables = readFields(raw.variables, true);
      next.headers = readFields(raw.headers);
      const folderMap = new Map<string, string>();
      for (const item of array(raw.folders).slice(0, 400))
        folderMap.set(str(object(item).id), crypto.randomUUID());
      next.folders = array(raw.folders)
        .slice(0, 400)
        .map((item) => {
          const folder = object(item);
          return {
            id: folderMap.get(str(folder.id))!,
            name: str(folder.name),
            parentId: folderMap.get(str(folder.parentId)) ?? '',
          };
        });
      // Imported auth and credentials must be assigned in the receiving workspace.
      map.set(str(raw.id), next);
      result.collections.push(next);
      for (const item of array(input.requests)
        .filter((item) => object(item).collectionId === raw.id)
        .slice(0, 4000)) {
        result.requests.push(readNativeRequest(item, next.id, folderMap));
      }
    }
    for (const item of array(input.requests).slice(0, 4000)) {
      if (!map.has(str(object(item).collectionId)))
        result.requests.push(readNativeRequest(item, '', new Map()));
    }
    result.environments = array(input.environments)
      .slice(0, 200)
      .map((item) => {
        const env = object(item);
        return {
          id: crypto.randomUUID(),
          name: str(env.name),
          variables: readFields(env.variables, true),
        };
      });
    result.warnings = true;
  } else if (Array.isArray(input.values) && typeof input.name === 'string') {
    result.environments.push({
      id: crypto.randomUUID(),
      name: input.name,
      variables: readFields(input.values, true),
    });
    result.warnings = true;
  } else if (Array.isArray(input.item) && typeof object(input.info).name === 'string') {
    const info = object(input.info);
    const next = collection(str(info.name), str(info.description));
    next.variables = readFields(input.variable, true);
    result.collections.push(next);
    const visit = (nodes: unknown[], parentId: string, depth: number) => {
      if (depth > 24) throw invalid();
      for (const node of nodes) {
        if (result.requests.length >= 4000 || next.folders.length >= 400) throw invalid();
        const item = object(node);
        if (Array.isArray(item.item)) {
          const id = crypto.randomUUID();
          next.folders.push({ id, parentId, name: str(item.name) });
          visit(item.item, id, depth + 1);
          continue;
        }
        const raw = object(item.request);
        const request = updateAddress(newRequest(), str(raw.url) || str(object(raw.url).raw));
        const body = object(raw.body);
        request.body.text = str(body.raw);
        const language = str(object(object(body.options).raw).language);
        request.body.kind =
          body.mode === 'urlencoded'
            ? 'form'
            : body.mode === 'formdata'
              ? 'multipart'
              : body.mode === 'raw'
                ? language === 'json'
                  ? 'json'
                  : language === 'xml'
                    ? 'xml'
                    : 'text'
                : 'none';
        request.body.fields = readFields(body.urlencoded ?? body.formdata);
        const query = readFields(object(raw.url).query);
        result.requests.push(
          portableRequest({
            ...request,
            name: str(item.name),
            method: str(raw.method) || 'GET',
            headers: readFields(raw.header),
            query: query.length ? query : request.query,
            collectionId: next.id,
            folderId: parentId,
          }),
        );
      }
    };
    visit(input.item, '', 0);
    result.warnings = true;
  } else if (/^3\./.test(str(input.openapi))) {
    const reader = openApiReader(input);
    const info = object(input.info);
    const next = collection(str(info.title), str(info.description));
    const server = str(object(array(input.servers)[0]).url)
      .replace(/[?#].*$/, '')
      .replace(/(\/\/)[^/?#]*@/, '$1')
      .replace(/\{([^{}]+)\}/g, '{{$1}}');
    if (server) next.variables.push(newField('baseUrl', server));
    result.collections.push(next);
    for (const [path, item] of Object.entries(object(input.paths))) {
      const operations = reader.resolve(item);
      for (const [method, doc] of Object.entries(operations)) {
        if (!/^(get|put|post|delete|options|head|patch|trace)$/.test(method)) continue;
        if (result.requests.length >= 4000) throw invalid();
        const operation = reader.resolve(doc);
        const request = newRequest();
        request.name = str(operation.summary) || str(operation.operationId) || path;
        request.method = method.toUpperCase();
        request.url = '{{baseUrl}}' + path.replace(/\{([^{}]+)\}/g, '{{$1}}');
        request.collectionId = next.id;
        const parameters = new Map<string, Record<string, unknown>>();
        for (const param of [...array(operations.parameters), ...array(operation.parameters)]) {
          const value = reader.resolve(param);
          const name = str(value.name);
          if (!name) continue;
          parameters.set(
            str(value.in) + '/' + (value.in === 'header' ? name.toLowerCase() : name),
            value,
          );
        }
        for (const value of parameters.values()) {
          const sample = reader.example(value);
          const raw =
            sample === undefined
              ? ''
              : typeof sample === 'string'
                ? sample
                : JSON.stringify(sample);
          const row = newField(str(value.name), reader.account(raw));
          if (value.in === 'path' && sensitiveKey(row.key)) {
            row.sensitive = true;
            row.value = '';
          }
          row.description = str(value.description);
          if (value.in === 'query') request.query.push(row);
          if (value.in === 'header') request.headers.push(row);
          if (value.in === 'path') request.variables.push(row);
        }
        const media = object(reader.resolve(operation.requestBody).content);
        const type =
          Object.keys(media).find((key) => key === 'application/json') ??
          Object.keys(media).find((key) => key.endsWith('+json'));
        if (type) {
          request.body.kind = 'json';
          const value = reader.example(object(media[type]));
          request.body.text = reader.account(
            JSON.stringify(value === undefined ? {} : value, null, 2),
          );
          if (
            type !== 'application/json' &&
            !request.headers.some((h) => h.key.toLowerCase() === 'content-type')
          )
            request.headers.push(newField('Content-Type', type));
        }
        result.requests.push(portableRequest(request));
      }
    }
    result.warnings = true;
  } else throw invalid();
  return result;
}

function readNativeRequest(
  input: unknown,
  collectionId: string,
  folders: Map<string, string>,
): ApiRequest {
  const item = object(input);
  const request = updateAddress(newRequest(), str(item.url));
  const body = object(item.body);
  const kind = str(body.kind);
  request.body.kind = [
    'none',
    'json',
    'xml',
    'text',
    'html',
    'javascript',
    'form',
    'multipart',
    'binary',
    'graphql',
  ].includes(kind)
    ? (kind as ApiRequest['body']['kind'])
    : 'none';
  request.body.text = str(body.text);
  request.body.variables = str(body.variables);
  request.body.operation = str(body.operation);
  request.body.fields = readFields(body.fields);
  return portableRequest({
    ...request,
    collectionId,
    folderId: folders.get(str(item.folderId)) ?? '',
    name: str(item.name),
    method: str(item.method) || 'GET',
    query: Array.isArray(item.query) ? readFields(item.query) : request.query,
    headers: readFields(item.headers),
    variables: readFields(item.variables, true),
    eventStream: item.eventStream === true,
    timeoutMs:
      typeof item.timeoutMs === 'number' && Number.isFinite(item.timeoutMs)
        ? Math.round(Math.max(100, Math.min(3_600_000, item.timeoutMs)))
        : request.timeoutMs,
    redirects:
      typeof item.redirects === 'number' && Number.isFinite(item.redirects)
        ? Math.round(Math.max(0, Math.min(10, item.redirects)))
        : request.redirects,
  });
}

export function writeImport(
  collections: ApiCollection[],
  requests: ApiRequest[],
  environments: ApiEnvironment[],
): string {
  return JSON.stringify(
    {
      format: 'desktop-tools-api',
      version: 1,
      collections: collections.map((item) => ({
        ...item,
        variables: portableFields(item.variables, true),
        headers: portableFields(item.headers),
        auth: newAuth(),
      })),
      requests: requests.map(portableRequest),
      environments: environments.map((item) => ({
        ...item,
        variables: portableFields(item.variables, true),
      })),
    },
    null,
    2,
  );
}
