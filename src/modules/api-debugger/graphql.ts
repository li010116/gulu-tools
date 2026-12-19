import type { IntrospectionQuery } from 'graphql';
import { AppError } from '@/shared/errors';
import { apiDebugger, type ApiExecution } from '@/shared/ipc/apiDebugger';

export async function fetchSchema(execution: ApiExecution): Promise<string[]> {
  const {
    getIntrospectionQuery,
    buildClientSchema,
    isObjectType,
    isInputObjectType,
    isInterfaceType,
    isEnumType,
  } = await import('graphql');
  const id = crypto.randomUUID();
  const result = await apiDebugger.send(
    id,
    {
      ...execution,
      request: {
        ...execution.request,
        method: 'POST',
        eventStream: false,
        websocket: false,
        body: {
          ...execution.request.body,
          kind: 'graphql',
          text: getIntrospectionQuery(),
          variables: '',
          operation: '',
        },
      },
    },
    false,
  );
  const invalid = () => new AppError({ code: 'NETWORK_ERROR', messageKey: 'api:errors.schema' });
  if (result.status >= 400 || result.bytes > 4 * 1024 * 1024) throw invalid();
  let raw = '';
  const decoder = new TextDecoder();
  for (let offset = 0; offset < result.bytes; offset += 256 * 1024) {
    const data = await apiDebugger.read(id, offset, 256 * 1024);
    raw += decoder.decode(
      Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
      { stream: true },
    );
  }
  try {
    const reply = JSON.parse(raw + decoder.decode()) as { data: IntrospectionQuery };
    const schema = buildClientSchema(reply.data);
    const words = new Set(['query', 'mutation', 'fragment']);
    for (const [name, type] of Object.entries(schema.getTypeMap())) {
      if (name.startsWith('__')) continue;
      words.add(name);
      if (isObjectType(type) || isInterfaceType(type) || isInputObjectType(type)) {
        for (const [key, field] of Object.entries(type.getFields())) {
          words.add(key);
          if ('args' in field) for (const argument of field.args) words.add(argument.name);
        }
      }
      if (isEnumType(type)) for (const item of type.getValues()) words.add(item.name);
    }
    return [...words].sort().slice(0, 4000);
  } catch {
    throw invalid();
  }
}

export async function formatGraphql(source: string): Promise<string> {
  const { parse, print } = await import('graphql');
  try {
    return print(parse(source));
  } catch {
    throw new AppError({ code: 'INVALID_ARGUMENT', messageKey: 'api:errors.graphql' });
  }
}
