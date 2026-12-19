import { applyEdits, createScanner, format, parseTree, type ParseError } from 'jsonc-parser';

/** Format JSON tokens without rounding numbers or dropping duplicate keys. */
export function formatJsonText(text: string, compact = false): string {
  const errors: ParseError[] = [];
  const node = parseTree(text, errors, { disallowComments: true });
  if (!node || errors.length) throw new SyntaxError();
  if (!compact)
    return applyEdits(text, format(text, undefined, { tabSize: 2, insertSpaces: true }));
  const scanner = createScanner(text, true);
  let result = '';
  scanner.scan();
  while (scanner.getTokenLength() > 0) {
    const start = scanner.getTokenOffset();
    result += text.slice(start, start + scanner.getTokenLength());
    scanner.scan();
  }
  return result;
}

export function redactJsonText(text: string, secretKey: (key: string) => boolean): string {
  const errors: ParseError[] = [];
  const root = parseTree(text, errors, { disallowComments: true });
  if (!root || errors.length) return text;
  const edits: { offset: number; length: number; content: string }[] = [];
  const pending = [root];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.type === 'property') {
      const [key, value] = node.children ?? [];
      if (
        key &&
        value &&
        secretKey(String(key.value)) &&
        !(typeof value.value === 'string' && /^\{\{[^{}]+\}\}$/.test(value.value))
      ) {
        edits.push({ offset: value.offset, length: value.length, content: 'null' });
        continue;
      }
    }
    for (const child of node.children ?? []) pending.push(child);
  }
  return applyEdits(text, edits);
}
