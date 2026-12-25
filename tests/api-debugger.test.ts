import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyBulk, bulkText, pasteCells } from '@/modules/api-debugger/fieldRows';
import { useApiWorkspace } from '@/modules/api-debugger/useApiWorkspace';
import { runReport } from '@/modules/api-debugger/runReport';
import { timingRows } from '@/modules/api-debugger/timingRows';
import {
  inspectVariables,
  variableBindings,
  variableCompletion,
} from '@/modules/api-debugger/requestVariables';
import { apiDebugger, type ApiExecution, type ApiResponse } from '@/shared/ipc/apiDebugger';
import { readCurl, readImport, writeCurl } from '@/modules/api-debugger/interchange';
import { formatJsonText } from '@/modules/api-debugger/jsonText';
import {
  CHUNK,
  comparisonHeaders,
  decodePage,
  readCompleteText,
  searchResponse,
  textBody,
} from '@/modules/api-debugger/responseText';
import {
  newField,
  newCollection,
  emptyWorkspace,
  apiSearchTargets,
  moveSavedRequests,
  updateSavedRequest,
  newRequest,
  requestAddress,
  protocolOf,
  requestLabel,
  switchProtocol,
  updateAddress,
} from '@/modules/api-debugger/requestModel';

describe('API timing waterfall', () => {
  const base = { url: 'https://localhost/', headersMs: 65, downloadMs: 35, totalMs: 100 };
  const setup = { offsetMs: 1, durationMs: 24 };
  it('keeps actual offsets, with the exchange starting at connection readiness', () => {
    const dns = { offsetMs: 2, durationMs: 1 };
    const tcp = { offsetMs: 4, durationMs: 8 };
    const tls = { offsetMs: 12, durationMs: 13 };
    const rows = timingRows({ ...base, connection: { kind: 'fresh', setup, dns, tcp, tls } });
    expect(rows.map((row) => row.phase)).toEqual([
      setup,
      dns,
      tcp,
      tls,
      { offsetMs: 25, durationMs: 40 },
      { offsetMs: 65, durationMs: 35 },
      { offsetMs: 0, durationMs: 100 },
    ]);
  });
  it('distinguishes bypassed DNS and TLS from missing data', () => {
    const rows = timingRows({
      ...base,
      url: 'http://[::1]:4400/',
      connection: { kind: 'fresh', setup, dns: null, tcp: null, tls: null },
    });
    expect(rows.filter((row) => row.skipped).map((row) => row.name)).toEqual(['dns', 'tls']);
    expect(rows.find((row) => row.name === 'tcp')?.phase).toBeNull();
  });
  it('avoids attributing connection work to pooled, redirected, or proxied requests', () => {
    for (const kind of ['reused', 'redirected', 'unavailable'] as const) {
      const rows = timingRows({ ...base, connection: { kind } });
      expect(rows.map((row) => row.name)).toEqual(['responseHeaders', 'downloadTime', 'total']);
    }
    const proxy = timingRows({ ...base, connection: { kind: 'proxy', setup } });
    expect(proxy.map((row) => row.name)).toEqual(['setup', 'exchange', 'downloadTime', 'total']);
  });
});

describe('API runner reporting', () => {
  it('separates unfinished steps from failures, counts only measured durations and omits assertion values', () => {
    const step = {
      id: 'one',
      name: 'users',
      method: 'GET',
      elapsedMs: 0,
      passed: true,
      status: 200,
      errorKey: null,
      checks: [],
    };
    const report = runReport({
      status: 'cancelled',
      total: 5,
      steps: [
        step,
        {
          ...step,
          id: 'two',
          elapsedMs: 12.5,
          passed: false,
          checks: [
            {
              index: 0,
              kind: 'status',
              passed: false,
              expected: 'private-expected',
              actual: 'private-actual',
            },
          ],
        },
        {
          ...step,
          id: 'three',
          elapsedMs: null,
          passed: false,
          status: null,
          errorKey: 'api:errors.dns',
        },
      ],
    });
    expect(report.summary).toEqual({
      completed: 3,
      remaining: 2,
      passed: 1,
      failed: 2,
      checks: 1,
      checksPassed: 0,
      measured: 2,
      averageMs: 6.25,
      slowestMs: 12.5,
    });
    expect(JSON.stringify(report)).not.toContain('private');
    expect(report.steps[1]?.checks).toEqual([{ index: 0, kind: 'status', passed: false }]);
    expect(runReport({ status: 'running', total: 1, steps: [] }).summary).toMatchObject({
      averageMs: null,
      slowestMs: null,
    });
  });
});

describe('OpenAPI document examples', () => {
  it('imports local references, overrides path parameters and keeps falsy examples', () => {
    const input = {
      openapi: '3.1.0',
      servers: [{ url: 'https://user:private@example.org/v1?token=private' }],
      components: {
        parameters: { page: { in: 'query', name: 'page', example: 2 } },
        requestBodies: {
          order: {
            content: {
              'application/vnd.order+json': {
                schema: { $ref: '#/components/schemas/Order~1Item' },
              },
            },
          },
        },
        schemas: {
          'Order/Item': {
            allOf: [
              { properties: { flag: { default: false }, id: { readOnly: true, example: 10 } } },
            ],
            properties: {
              items: {
                type: 'array',
                items: { properties: { qty: { example: 0 }, password: { example: 'private' } } },
              },
              cycle: { $ref: '#/components/schemas/Order~1Item' },
            },
          },
        },
      },
      paths: {
        '/items': {
          parameters: [{ $ref: '#/components/parameters/page' }],
          post: {
            parameters: [{ in: 'query', name: 'page', example: 0 }],
            requestBody: { $ref: '#/components/requestBodies/order' },
          },
        },
      },
    };
    const bundle = readImport(JSON.stringify(input));
    const request = bundle.requests[0]!;
    expect(request.query).toEqual([newField('page', '0')]);
    expect(request.headers).toContainEqual(newField('Content-Type', 'application/vnd.order+json'));
    expect(JSON.parse(request.body.text)).toEqual({
      flag: false,
      items: [{ qty: 0, password: null }],
    });
    expect(JSON.stringify(bundle)).not.toContain('private');
  });
  it('handles named examples and skips remote or cyclic references without inventing parameters', () => {
    const result = readImport(
      JSON.stringify({
        openapi: '3.0.3',
        components: {
          examples: { sample: { value: { quantity: 4 } } },
          parameters: { cycle: { $ref: '#/components/parameters/cycle' } },
        },
        paths: {
          '/test': {
            put: {
              parameters: [
                { $ref: 'https://example.org/params.json' },
                { $ref: '#/components/parameters/cycle' },
              ],
              requestBody: {
                content: {
                  'application/json': {
                    examples: { first: { $ref: '#/components/examples/sample' } },
                  },
                },
              },
            },
          },
        },
      }),
    );
    expect(result.requests[0]?.query).toEqual([]);
    expect(JSON.parse(result.requests[0]!.body.text)).toEqual({ quantity: 4 });
    expect(result.warnings).toBe(true);
  });
});

describe('API inline variables', () => {
  it('indexes names without URLs, request bodies, descriptions or credential-like entries', () => {
    const saved = [
      'Order list',
      'Bearer private',
      'https://example.org/private',
      'Password reset',
      '',
    ].map((name, i) => ({
      id: 'r' + i,
      request: { ...newRequest(), name, url: 'https://private.example.org' },
      favorite: false,
      usedAt: 0,
    }));
    const collection = { ...newCollection('Shop'), description: 'private' };
    const hits = apiSearchTargets({ ...emptyWorkspace, saved, collections: [collection] });
    expect(hits.map((h) => h.title)).toEqual(['Shop', 'Order list']);
    expect(JSON.stringify(hits)).not.toContain('private');
  });
  it('preserves the rest of the address and positions the caret after the inserted reference', () => {
    const prefix = '{{host}}/items/{{us';
    const match = variableCompletion(prefix + '?flag=1&key={{other}}', prefix.length, [
      'currentUser',
      'userId',
      'token',
    ]);
    expect(match?.options).toEqual(['userId', 'currentUser']);
    expect(match?.insert('userId')).toEqual({
      text: '{{host}}/items/{{userId}}?flag=1&key={{other}}',
      caret: '{{host}}/items/{{userId}}'.length,
    });
  });
  it('replaces the whole reference when editing its middle and ignores unrelated braces', () => {
    expect(variableCompletion('Bearer {{usr}}!', 11, ['user'])?.insert('user').text).toEqual(
      'Bearer {{user}}!',
    );
    expect(variableCompletion('{{user}}', 8, ['user'])).toBeUndefined();
    expect(variableCompletion('{"id":1}', 4, ['id'])).toBeUndefined();
    expect(variableCompletion('abc?x={{a&y=', 12, ['a'])).toBeUndefined();
  });
  it('moves a selection while preserving draft edits and leaving unrelated requests alone', () => {
    const collection = newCollection();
    const saved = ['a', 'b', 'c'].map((id) => ({
      id,
      request: newRequest(),
      favorite: false,
      usedAt: 0,
    }));
    const tab = {
      id: 'draft',
      savedId: 'a',
      request: { ...newRequest(), method: 'PUT' },
      pinned: true,
    };
    const data = {
      ...emptyWorkspace,
      collections: [collection],
      saved,
      tabs: [tab],
      closed: [{ ...tab, savedId: 'b' }],
    };
    const ids = new Set(['a', 'b']);
    const moved = moveSavedRequests(data, ids, collection.id, '');
    expect(moved.saved.map((s) => s.request.collectionId)).toEqual([
      collection.id,
      collection.id,
      '',
    ]);
    expect(moved.saved[2]).toBe(saved[2]);
    for (const item of [...moved.tabs, ...moved.closed])
      expect(item.request).toMatchObject({ method: 'PUT', collectionId: collection.id });
    expect(moveSavedRequests(data, ids, collection.id, 'missing')).toBe(data);
  });
});

describe('API request preview', () => {
  function example(): ApiExecution {
    return {
      request: {
        ...newRequest(),
        url: '{{base}}/users/{{id}}',
        variables: [newField('id', 'request')],
      },
      collection: { ...newCollection(), variables: [newField('id', 'collection')] },
      global: [newField('base', 'https://example.com'), newField('id', 'global')],
      workspace: [newField('id', 'workspace')],
      environment: [newField('id', 'environment')],
      temporary: [newField('id', 'temporary'), { ...newField('id', 'ignored'), enabled: false }],
      environmentName: 'Local',
    };
  }
  it('reports active scopes and hidden layers in the native resolver order', () => {
    const execution = example();
    expect(variableBindings(execution).get('id')).toMatchObject({
      scope: 'temporary',
      index: 0,
      row: { value: 'temporary' },
      overrides: ['global', 'workspace', 'collection', 'environment', 'request'],
    });
    execution.temporary = [];
    expect(inspectVariables(execution).get('id')?.binding?.scope).toBe('request');
  });
  it('finds nested cycles, empty and missing variables without parsing disabled fields', () => {
    const execution = example();
    execution.environment.push(
      newField('base', '{{host}}'),
      newField('host', '{{base}}'),
      newField('blank', ''),
    );
    execution.request.query = [
      newField('q', '{{blank}}'),
      { ...newField('debug', '{{ignored}}'), enabled: false },
    ];
    execution.request.body = {
      ...execution.request.body,
      kind: 'graphql',
      text: 'query { users { id }}',
      variables: '{"id":"{{ unknown }}"}',
    };
    const vars = inspectVariables(execution);
    expect(vars.get('host')?.issue).toBe('cycle');
    expect(vars.get('base')?.issue).toBe('cycle');
    expect(vars.get('blank')?.issue).toBe('empty');
    expect(vars.get('unknown')?.issue).toBe('missing');
    expect(vars.has('ignored')).toBe(false);
    expect(vars.size).toBe(5);
  });
  it('masks nested references from credential fields even when an alias was visited first', () => {
    const execution = example();
    execution.request.variables.push(
      newField('alias', '{{token}}:{{nested}}'),
      newField('token', 'private-prefix'),
      newField('nested', 'private'),
    );
    execution.request.query = [newField('q', '{{alias}}')];
    execution.request.headers = [newField('Authorization', 'Bearer {{alias}}')];
    const vars = inspectVariables(execution);
    expect(vars.get('alias')?.masked).toBe(true);
    expect(vars.get('nested')?.masked).toBe(true);
    expect(vars.get('base')?.masked).toBe(false);
  });
  it('only checks active collection authentication and active body fields', () => {
    const execution = example();
    execution.request.auth.kind = 'inherit';
    execution.collection!.auth = {
      ...execution.request.auth,
      kind: 'bearer',
      reference: '{{session}}',
    };
    execution.request.body.text = '{{staleBody}}';
    const vars = inspectVariables(execution);
    expect(vars.get('session')).toMatchObject({ issue: 'missing', masked: true });
    expect(vars.has('staleBody')).toBe(false);
    execution.request.auth.kind = 'none';
    expect(inspectVariables(execution).has('session')).toBe(false);
  });
});

describe('API response pages', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('reassembles arbitrary UTF-8 page boundaries without loss or replacement characters', () => {
    const input = 'abc甲乙🙂é\r\n🧪\ufeffend';
    const data = new TextEncoder().encode(input);
    for (let boundary = 3; boundary < data.length; boundary++) {
      const left = decodePage(data.subarray(0, boundary), 0, false);
      const right = decodePage(data.subarray(boundary - 3), 3, true);
      expect(left + right).toBe(input);
    }
  });
  it('uses the native continuation offset and caps the result list', async () => {
    const scan = vi
      .spyOn(apiDebugger, 'searchResponse')
      .mockResolvedValueOnce([[11], 4194306])
      .mockResolvedValueOnce([Array.from({ length: 1000 }, (_, i) => 4194306 + i), 8388610]);
    const result = await searchResponse('job', '.', () => false);
    expect(scan).toHaveBeenCalledTimes(2);
    expect(scan).toHaveBeenLastCalledWith('job', 4194306, '.');
    expect(result.truncated).toBe(true);
    expect(result.hits).toHaveLength(1000);
    expect(result.hits[1]).toBe(4194306);
  });
  it('stops scanning after the current block when a search is replaced', async () => {
    const scan = vi.spyOn(apiDebugger, 'searchResponse').mockResolvedValueOnce([[], 100]);
    await searchResponse('job', 'a', () => scan.mock.calls.length > 0);
    expect(scan).toHaveBeenCalledTimes(1);
  });
});

describe('API response comparison', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('compares header names case-insensitively without exposing masked values or dropping repeats', () => {
    const header = { name: 'X-Item', value: 'first', masked: false, generated: false };
    const headers = [
      header,
      { ...header, name: 'Set-Cookie', masked: true, value: 'private' },
      { ...header, name: 'x-item', value: 'second' },
    ];
    expect(comparisonHeaders(headers, '***')).toBe(
      'set-cookie: ***\nx-item: first\nx-item: second',
    );
    expect(headers[0]).toBe(header);
  });
  it('allows text, JSON suffix types and empty bodies, and skips binary downloads', () => {
    const accepts = (contentType: string, bytes = 2) => textBody({ contentType, bytes });
    expect(accepts('application/problem+json; charset=utf-8')).toBe(true);
    expect(accepts('Text/Plain')).toBe(true);
    expect(accepts('application/octet-stream', 0)).toBe(true);
    expect(accepts('application/octet-stream')).toBe(false);
    expect(accepts('image/jpeg')).toBe(false);
  });
  it('decodes UTF-8 across native reads and stops reading after cancellation', async () => {
    const info = { id: 'response', bytes: CHUNK + 2 };
    const read = vi
      .spyOn(apiDebugger, 'read')
      .mockResolvedValueOnce(btoa('a'.repeat(CHUNK - 1) + '\xe4'))
      .mockResolvedValueOnce(btoa('\xb8\xad'));
    expect(await readCompleteText(info, undefined, true)).toBe('a'.repeat(CHUNK - 1) + '中');
    expect(read).toHaveBeenLastCalledWith(info.id, CHUNK, CHUNK);
    read.mockResolvedValueOnce(btoa('\xff'));
    await expect(readCompleteText({ ...info, bytes: 1 }, undefined, true)).rejects.toThrow();
    await readCompleteText(info, () => true);
    expect(read).toHaveBeenCalledTimes(3);
  });
});

describe('API field editing', () => {
  it('keeps descriptions, duplicate keys and private rows intact', () => {
    const privateRow = { ...newField('client', 'credential-id'), sensitive: true };
    const fields = [
      { ...newField('q', 'one'), description: 'first' },
      privateRow,
      { ...newField('q', 'two'), description: 'second' },
      newField('Authorization', 'private'),
    ];
    expect(bulkText(fields)).toBe('q: one\nq: two');
    expect(applyBulk(fields, 'q: edited\r\n# q: http://localhost:80')).toEqual([
      { ...fields[0], value: 'edited' },
      privateRow,
      { ...fields[2], value: 'http://localhost:80', enabled: false },
      fields[3],
    ]);
    expect(applyBulk(fields, 'client: replacement')).toBe('protectedRows');
    expect(applyBulk(fields, 'q: 1\ninvalid')).toBe('invalidRows');
    expect(applyBulk(fields, 'k: 1\n'.repeat(127))).toBe('fieldLimit');
  });
  it('handles spreadsheet columns and header blocks atomically', () => {
    expect(pasteCells([], 0, 'key', 'a\t1\tfirst\r\na\t2\r\n')).toEqual([
      { ...newField('a', '1'), description: 'first' },
      newField('a', '2'),
    ]);
    expect(pasteCells([], 0, 'key', 'Accept: text/plain\nX-Host: foo:80')).toEqual([
      newField('Accept', 'text/plain'),
      newField('X-Host', 'foo:80'),
    ]);
    const original = [newField('a', 'original'), newField('token', 'secret')];
    expect(pasteCells(original, 0, 'value', 'changed\nnew')).toBe('protectedRows');
    expect(original[0]?.value).toBe('original');
    expect(pasteCells(original, 0, 'value', '1\t2\t3')).toBe('invalidRows');
    expect(pasteCells([], 0, 'key', 'k\n'.repeat(129))).toBe('fieldLimit');
  });
});
describe('API workspace behavior', () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    useApiWorkspace.setState(useApiWorkspace.getInitialState(), true);
  });
  it('keeps per-protocol drafts and unsent messages out of persisted workspace', () => {
    vi.useFakeTimers();
    useApiWorkspace.setState({ data: emptyWorkspace });
    const store = useApiWorkspace.getState();
    const original = { ...newRequest(), url: 'https://localhost/users', method: 'GET' };
    store.add(original);
    const id = useApiWorkspace.getState().data!.activeId;
    const active = () => useApiWorkspace.getState().data!.tabs[0]!.request;
    store.selectProtocol(id, 'GraphQL');
    expect(active().method).toBe('POST');
    store.edit(id, { ...active(), body: { ...active().body, text: 'query { users }' } });
    store.updateSession(id, { ws: { body: 'message draft', kind: 'json' } });
    store.selectProtocol(id, 'HTTP');
    expect(active()).toEqual(original);
    expect(JSON.stringify(useApiWorkspace.getState().data)).not.toMatch(/message draft|query \{/);
    store.close(id);
    store.restore();
    store.selectProtocol(id, 'GraphQL');
    expect(active().body.text).toBe('query { users }');
    expect(useApiWorkspace.getState().sessions[id]?.ws?.body).toBe('message draft');
  });
  it('refreshes history for transport failures but not cancelled or invalid requests', async () => {
    vi.useFakeTimers();
    useApiWorkspace.setState({ data: emptyWorkspace });
    const store = useApiWorkspace.getState();
    store.add(newRequest());
    const id = useApiWorkspace.getState().data!.activeId;
    const send = vi.spyOn(apiDebugger, 'send');
    for (const code of ['CANCELLED', 'INVALID_ARGUMENT', 'TIMEOUT', 'NETWORK_ERROR']) {
      send.mockRejectedValueOnce({ code, messageKey: 'api:errors.connection' });
      await store.send(id);
    }
    expect(useApiWorkspace.getState().historyVersion).toBe(2);
  });
  it('keeps the previous response clearly flagged on retry and replaces it after success', async () => {
    vi.useFakeTimers();
    useApiWorkspace.setState({ data: emptyWorkspace });
    const store = useApiWorkspace.getState();
    store.add(newRequest());
    const id = useApiWorkspace.getState().data!.activeId;
    const op = () => useApiWorkspace.getState().operations[id]!;
    const old: ApiResponse = {
      id: 'first',
      status: 200,
      reason: 'OK',
      protocol: 'HTTP/1.1',
      url: 'http://localhost/',
      remoteAddress: null,
      certificateSha256: null,
      receivedAt: 0,
      connection: { kind: 'unavailable' },
      headersMs: 0,
      downloadMs: 0,
      totalMs: 0,
      headers: [],
      requestHeaders: [],
      contentType: 'text/plain',
      bytes: 0,
      checks: [],
      extracted: [],
    };
    const next = { ...old, id: 'second' };
    const latest = { ...old, id: 'third', status: 404 };
    vi.spyOn(apiDebugger, 'send')
      .mockResolvedValueOnce(old)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(next)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(latest);
    await store.send(id);
    expect(op().baseline).toBeUndefined();
    const pending = store.send(id);
    expect(op()).toMatchObject({ pending: true, previous: true, response: old });
    await pending;
    expect(op()).toMatchObject({ pending: false, previous: true, response: old });
    expect(op().error).toBeDefined();
    await store.send(id);
    expect(op().response).toEqual(next);
    expect(op().previous).toBeFalsy();
    expect(op().baseline?.id).toBe(old.id);
    expect(op().baseline).not.toHaveProperty('extracted');
    expect(op().baseline).not.toHaveProperty('requestHeaders');
    const retry = store.send(id);
    expect(op().baseline?.id).toBe(old.id);
    await retry;
    expect(op()).toMatchObject({ previous: true, baseline: { id: old.id }, response: next });
    await store.send(id);
    expect(op()).toMatchObject({ baseline: { id: next.id }, response: latest });
    expect(JSON.stringify(useApiWorkspace.getState().data)).not.toContain('baseline');
  });
  it('moves or renames requests without overwriting unsaved edits in open or closed tabs', () => {
    const saved = ['a', 'b'].map((id) => ({
      id,
      request: newRequest(),
      favorite: false,
      usedAt: 0,
    }));
    const tab = {
      id: 'tab',
      savedId: 'a',
      request: { ...newRequest(), method: 'PATCH' },
      pinned: false,
    };
    const result = updateSavedRequest(
      { ...emptyWorkspace, saved, tabs: [tab], closed: [tab] },
      'a',
      { name: 'new', folderId: 'folder' },
      'b',
    );
    expect(result.saved.map((item) => item.id)).toEqual(['b', 'a']);
    for (const item of [...result.tabs, ...result.closed])
      expect(item.request).toMatchObject({ method: 'PATCH', name: 'new', folderId: 'folder' });
  });
});

describe('API protocol selector', () => {
  it('changes the scheme without losing query data or confusing explicit protocol flags', () => {
    const original = updateAddress(newRequest(), 'https://localhost/events?a=1&a=2');
    const ws = switchProtocol(original, 'WebSocket');
    expect(requestLabel(ws)).toBe('WS');
    expect(requestAddress(ws)).toBe('wss://localhost/events?a=1&a=2');
    const stream = switchProtocol(ws, 'SSE');
    expect(stream.websocket).toBe(false);
    expect(protocolOf(stream)).toBe('SSE');
    expect(requestAddress(stream)).toBe(requestAddress(original));
    expect(switchProtocol(stream, 'HTTP')).toEqual(original);
    expect(protocolOf({ ...original, url: 'ws://localhost/' })).toBe('WebSocket');
  });
  it('selects GraphQL and gRPC editors without overwriting the draft text', () => {
    const request = newRequest();
    request.body.text = 'query { users { id } }';
    const graphql = switchProtocol(request, 'GraphQL');
    expect(graphql.method).toBe('POST');
    expect(graphql.body.kind).toBe('graphql');
    expect(protocolOf(switchProtocol(graphql, 'HTTP'))).toBe('HTTP');
    const grpc = switchProtocol(graphql, 'gRPC');
    expect(protocolOf(grpc)).toBe('gRPC');
    expect(grpc.body.kind).toBe('json');
    expect(grpc.body.text).toBe(request.body.text);
    expect(grpc.websocket || grpc.eventStream).toBe(false);
  });
});

describe('API request interchange', () => {
  it('formats JSON without rounding numeric literals or dropping duplicate properties', () => {
    const text = '{ "big" : 9223372036854775807, "big": 1.2500 }';
    expect(formatJsonText(text, true)).toBe('{"big":9223372036854775807,"big":1.2500}');
    expect(formatJsonText(text)).toContain('9223372036854775807');
  });
  it('preserves duplicate query order, variable tokens and disabled rows', () => {
    const request = updateAddress(
      {
        ...newRequest(),
        query: [{ ...newField('old', 'draft'), enabled: false }],
      },
      '{{baseUrl}}/users?q=a+value&q={{id}}',
    );
    expect(request.query.map(({ key, value }) => [key, value])).toEqual([
      ['q', 'a value'],
      ['q', '{{id}}'],
      ['old', 'draft'],
    ]);
    expect(requestAddress(request)).toBe('{{baseUrl}}/users?q=a%20value&q={{id}}');
  });

  it('treats cURL as data and removes credential literals', () => {
    const request = readCurl(
      "curl -H 'Authorization: Bearer secret' --data-raw 'shell $(echo hi)' 'http://localhost:7654?q=1&q=2'",
    );
    expect(request.method).toBe('POST');
    expect(request.headers[0]?.value).toBe('');
    expect(request.body.text).toBe('shell $(echo hi)');
    expect(writeCurl(request)).not.toContain('Bearer secret');
    expect(() => readCurl("curl 'http://localhost' --data-binary @private.txt")).toThrow();
    expect(() => readCurl("curl 'http://localhost' ; echo command")).toThrow();
  });

  it('does not import Postman scripts or secret values', () => {
    const bundle = readImport(
      JSON.stringify({
        info: { name: 'Collection' },
        event: [{ listen: 'prerequest', script: { exec: ['throw 123'] } }],
        variable: [{ key: 'password', type: 'secret', value: 'private' }],
        item: [{ name: 'Read', request: { method: 'GET', url: { raw: '{{baseUrl}}/people' } } }],
      }),
    );
    expect(bundle.collections[0]?.variables[0]?.value).toBe('');
    expect(bundle.requests[0]?.url).toBe('{{baseUrl}}/people');
    expect(JSON.stringify(bundle)).not.toContain('throw 123');
  });
});
