import { parseTree, type Node, type ParseError } from 'jsonc-parser';
import { formatJsonText } from './jsonText';

type Match = { key: string; path: string; node: Node };
type JsonNode = {
  key: string;
  path: string;
  depth: number;
  type: string;
  summary: string;
  value: string;
  hasChildren: boolean;
};
type Query = {
  raw: string;
  tree: boolean;
  expanded: string[];
  expandAll: boolean;
  search: string;
  path: string;
};

const LIMIT = 25_000;
let source = '';
let root: Node | undefined;
let pretty = '';

function children(match: Match): Match[] {
  const { node, path } = match;
  if (node.type === 'array') {
    return (node.children ?? []).map((child, index) => ({
      key: String(index),
      node: child,
      path: path + '[' + index + ']',
    }));
  }
  if (node.type === 'object') {
    return (node.children ?? []).flatMap((child) => {
      const [key, value] = child.children ?? [];
      if (!key || !value) return [];
      return [
        { key: String(key.value), node: value, path: path + '[' + JSON.stringify(key.value) + ']' },
      ];
    });
  }
  return [];
}

function queryPath(initial: Match, expression: string): Match[] {
  const tokens = /(?:\.([A-Za-z_$][\w$-]*|\*)|\[(\d+|\*|"(?:\\.|[^"\\])*")\])/gy;
  if (!expression.startsWith('$')) throw new Error();
  let matches = [initial];
  let offset = 1;
  while (offset < expression.length) {
    tokens.lastIndex = offset;
    const match = tokens.exec(expression);
    if (!match) throw new Error();
    offset = tokens.lastIndex;
    const token = match[1] ?? match[2] ?? '';
    const key = token.startsWith('"') ? String(JSON.parse(token)) : token;
    matches = matches
      .flatMap((item) => {
        const descendants = children(item);
        return token === '*' ? descendants : descendants.filter((child) => child.key === key);
      })
      .slice(0, LIMIT);
  }
  return matches;
}

function text(node: Node): string {
  return source.slice(node.offset, node.offset + node.length);
}

function rows(matches: Match[], query: Query): JsonNode[] {
  const result: JsonNode[] = [];
  const expanded = new Set(query.expanded);
  const search = query.search.trim().toLowerCase();
  const visit = (match: Match, depth: number) => {
    if (result.length >= LIMIT || depth > 128) return;
    const { node, key, path } = match;
    const group = node.type === 'object' || node.type === 'array';
    const count = node.children?.length ?? 0;
    const raw = group ? '' : text(node);
    const summary = group ? (node.type === 'array' ? '[' + count + ']' : '{' + count + '}') : raw;
    if (!search || key.toLowerCase().includes(search) || raw.toLowerCase().includes(search)) {
      result.push({
        key,
        path,
        depth,
        type: node.type,
        summary: summary.slice(0, 512),
        value: raw,
        hasChildren: count > 0,
      });
    }
    if (group && (search || query.expandAll || expanded.has(path))) {
      for (const child of children(match)) {
        visit(child, depth + 1);
        if (result.length >= LIMIT) break;
      }
    }
  };
  for (const match of matches) visit(match, 0);
  return result;
}

self.onmessage = (event: MessageEvent<Query & { id: number; copyPath?: string }>) => {
  const { id, copyPath, ...query } = event.data;
  if (source !== query.raw) {
    source = query.raw;
    const errors: ParseError[] = [];
    root = parseTree(source, errors, { disallowComments: true });
    if (errors.length) root = undefined;
    pretty = root ? formatJsonText(source) : source;
  }
  try {
    const initial = root ? { node: root, key: '$', path: '$' } : undefined;
    if (copyPath !== undefined && initial) {
      const hits = queryPath(initial, copyPath);
      const copy =
        hits.length === 1
          ? text(hits[0]!.node)
          : '[' + hits.map((match) => text(match.node)).join(',') + ']';
      self.postMessage({ id, copy: formatJsonText(copy) });
    } else {
      const matches = initial && query.tree ? queryPath(initial, query.path.trim() || '$') : [];
      self.postMessage({ id, hasJson: Boolean(root), pretty, rows: rows(matches, query) });
    }
  } catch {
    self.postMessage({ id, hasJson: Boolean(root), pretty, rows: [], invalidPath: true });
  }
};
