import { describe, expect, it } from 'vitest';
import { readCurl, readImport, writeCurl } from '@/modules/api-debugger/interchange';
import { formatJsonText } from '@/modules/api-debugger/jsonText';
import {
  newField,
  newRequest,
  requestAddress,
  protocolOf,
  requestLabel,
  switchProtocol,
  updateAddress,
} from '@/modules/api-debugger/requestModel';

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
