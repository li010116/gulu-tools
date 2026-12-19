import { describe, expect, it } from 'vitest';
import { readCurl, readImport, writeCurl } from '@/modules/api-debugger/interchange';
import { formatJsonText } from '@/modules/api-debugger/jsonText';
import {
  newField,
  newRequest,
  requestAddress,
  updateAddress,
} from '@/modules/api-debugger/requestModel';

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
