import type { ApiExecution, ApiField } from '@/shared/ipc/apiDebugger';
import { sensitiveKey } from './requestModel';

// Replace just the reference at the caret. Keep query delimiters and adjacent references.
export function variableCompletion(text: string, caret: number, keys: readonly string[]) {
  const start = text.lastIndexOf('{{', caret - 2);
  if (start < 0 || start + 2 > caret) return;
  const prefix = text.slice(start + 2, caret);
  if (/[{}":\r\n/?&#=]/.test(prefix)) return;
  const fragment = prefix.trim().toLowerCase();
  const suffix = text.slice(caret).match(/^[^{}":\r\n/?&#=]*\}\}/)?.[0] ?? '';
  const end = caret + suffix.length;
  const options = keys
    .filter((key) => key.toLowerCase().includes(fragment))
    .sort(
      (a, b) =>
        Number(b.toLowerCase().startsWith(fragment)) - Number(a.toLowerCase().startsWith(fragment)),
    );
  if (!options.length) return;
  return {
    options,
    insert(key: string) {
      const head = text.slice(0, start) + '{{' + key + '}}';
      return { text: head + text.slice(end), caret: head.length };
    },
  };
}

type Scope = 'global' | 'workspace' | 'collection' | 'environment' | 'request' | 'temporary';
interface Binding {
  row: ApiField;
  scope: Scope;
  index: number;
  overrides: Scope[];
}

export function variableBindings(exec: ApiExecution | undefined) {
  const bindings = new Map<string, Binding>();
  if (!exec) return bindings;
  const layers: [Scope, ApiField[]][] = [
    ['global', exec.global],
    ['workspace', exec.workspace],
    ['collection', exec.collection?.variables ?? []],
    ['environment', exec.environment],
    ['request', exec.request.variables],
    ['temporary', exec.temporary],
  ];
  for (const [scope, rows] of layers) {
    rows.forEach((row, index) => {
      if (!row.enabled || !row.key) return;
      const old = bindings.get(row.key);
      const overrides = old ? [...new Set([...old.overrides, old.scope])] : [];
      bindings.set(row.key, { row, scope, index, overrides });
    });
  }
  return bindings;
}

// Inspect references only. Rust resolves values and builds the outgoing URL and headers.
function* requestInputs({ request, collection }: ApiExecution): Generator<[string, boolean]> {
  const auth = request.auth.kind === 'inherit' ? collection?.auth : request.auth;
  if (auth && auth.kind !== 'none' && auth.kind !== 'inherit') {
    yield [auth.reference, true];
    yield [auth.key, false];
  }
  yield [request.url, false];
  const { body } = request;
  for (const rows of [
    request.query,
    collection?.headers ?? [],
    request.headers,
    body.kind === 'form' || body.kind === 'multipart' ? body.fields : [],
  ]) {
    for (const row of rows)
      if (row.enabled && row.key) {
        yield [row.key, false];
        yield [row.value, row.sensitive || sensitiveKey(row.key)];
      }
  }
  if (body.kind === 'multipart') for (const file of body.files) yield [file.field, false];
  if (!['none', 'form', 'multipart', 'binary'].includes(body.kind)) yield [body.text, false];
  if (body.kind === 'graphql') {
    yield [body.variables, false];
    yield [body.operation, false];
  }
}

export interface ReferenceInfo {
  binding?: Binding;
  issue?: 'missing' | 'cycle' | 'empty' | 'limit';
  masked: boolean;
}

export function inspectVariables(exec: ApiExecution) {
  const bindings = variableBindings(exec);
  const used = new Map<string, ReferenceInfo>();
  const protectedKeys = new Set<string>();
  const stack: string[] = [];
  const visit = (input: string, protect: boolean) => {
    let masked = false;
    for (const match of input.matchAll(/\{\{([^{}":\n\r]+)\}\}/g)) {
      const key = match[1]!.trim();
      if (!key) continue;
      const previous = used.get(key);
      if (previous) {
        const cycle = stack.indexOf(key);
        if (cycle >= 0) for (const name of stack.slice(cycle)) used.get(name)!.issue = 'cycle';
        // A masked child can already hide this alias, while its siblings still need protection.
        if (protect && !protectedKeys.has(key)) {
          protectedKeys.add(key);
          previous.masked = true;
          if (previous.binding && !previous.binding.row.sensitive && !previous.issue)
            visit(previous.binding.row.value, true);
        }
        masked ||= previous.masked;
        continue;
      }
      const binding = bindings.get(key);
      const info: ReferenceInfo = {
        binding,
        masked: protect || !!binding?.row.sensitive || sensitiveKey(key),
      };
      if (info.masked) protectedKeys.add(key);
      used.set(key, info);
      if (used.size >= 1024 || stack.length > 32) {
        info.issue = 'limit';
        return true;
      }
      if (!binding) info.issue = 'missing';
      else if (!binding.row.value) info.issue = 'empty';
      else if (!binding.row.sensitive) {
        stack.push(key);
        const nested = visit(binding.row.value, info.masked);
        info.masked ||= nested;
        stack.pop();
      }
      masked ||= info.masked;
    }
    return masked;
  };
  for (const [input, protect] of requestInputs(exec)) {
    visit(input, protect);
    if (used.size >= 1024) break;
  }
  return used;
}
