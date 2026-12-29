import type { Kind, Marks, Query } from '@/shared/ipc/launcher';

export interface ParserEngine {
  name: string;
  key: string;
  url: string;
}

export interface SearchArea {
  path: string;
  shallow: boolean;
  scan: boolean;
  excludeDirs?: string[];
  nameOnly?: boolean;
}

export type QueryIssueCode =
  | 'unclosedQuote'
  | 'multipleIn'
  | 'invalidIn'
  | 'excludeWithoutIn'
  | 'excludeOutOfBounds'
  | 'invalidExt'
  | 'invalidDepth'
  | 'depthWithoutIn'
  | 'invalidName'
  | 'invalidType'
  | 'invalidSize'
  | 'emptySizeRange'
  | 'invalidDate'
  | 'emptyDateRange';

export interface QueryIssue {
  code: QueryIssueCode;
  fragment: string;
  start: number;
  end: number;
  choices?: string[];
}

export type ConditionOp =
  'in:' | '-in:' | 'depth:' | 'ext:' | 'name:' | 'type:' | 'size>' | 'size<' | 'after:' | 'before:';

export interface ParsedCondition {
  id: string;
  op: ConditionOp;
  value: string;
  raw: string;
  start: number;
  end: number;
  fromText: boolean;
}

export interface RawToken {
  raw: string;
  start: number;
  end: number;
  quoted: boolean;
  unclosed: boolean;
  value: string;
}

export interface ParseResult {
  q: Query;
  engine?: ParserEngine;
  p: string;
  issues: QueryIssue[];
  conditions: ParsedCondition[];
  hasFileFilters: boolean;
}

export const PREFIXES = [
  'app:',
  'file:',
  'folder:',
  'ext:',
  'port:',
  'pid:',
  'process:',
  'api:',
  'frp:',
  'clip:',
  'setting:',
  'web:',
  'custom:',
  '>',
  '=',
];

export const VALID_FILE_CATEGORIES = new Set([
  'doc',
  'image',
  'video',
  'audio',
  'archive',
  'exe',
  'code',
  'config',
  'other',
]);

export function prefixOf(k: Kind): string {
  return k === 'calc' ? '=' : k === 'command' ? '>' : k + ':';
}

export function pathScope(scope: string): boolean {
  return !scope || scope === 'app' || scope === 'file' || scope === 'folder';
}

export function localFolder(input: string): string {
  let path = input
    .trim()
    .replace(/^"([^"]+)"$/, '$1')
    .replaceAll('/', '\\');
  if (/^[a-z]:$/i.test(path)) path += '\\';
  if (
    !/^[a-z]:\\/i.test(path) ||
    /[:<>"|?*]/.test(path.slice(2)) ||
    /[\p{Cc}]/u.test(path) ||
    path.split('\\').some((p) => /[. ]$/.test(p))
  ) {
    return '';
  }
  return path[0]!.toUpperCase() + ':\\' + path.slice(3).split('\\').filter(Boolean).join('\\');
}

export function isSubdirectoryOf(child: string, root: string): boolean {
  const c = localFolder(child).toLowerCase();
  const r = localFolder(root).toLowerCase();
  if (!c || !r || c === r) return false;
  const prefix = r.endsWith('\\') ? r : r + '\\';
  return c.startsWith(prefix);
}

export function formatPathArg(path: string): string {
  return /\s/.test(path) ? `"${path}"` : path;
}

export function parseSizeBytes(raw: string): number | null {
  const m = /^(\d+(?:\.\d+)?)([kmgt]?)(i?)b?$/i.exec(raw.trim());
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num < 0) return null;
  const unit = (m[2] ?? '').toLowerCase();
  const base = m[3] ? 1024 : 1000;
  const exp = unit ? 'kmgt'.indexOf(unit) + 1 : 0;
  const bytes = Math.round(num * base ** exp);
  return Number.isSafeInteger(bytes) ? bytes : null;
}

export function parseUtcDateSeconds(raw: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(ms / 1000);
}

export function parseExtensionList(raw: string): string[] | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(',');
  const out: string[] = [];
  for (const part of parts) {
    const clean = part.trim().replace(/^\./, '').toLowerCase();
    if (!clean || clean.length > 38 || !/^[\p{L}\p{N}_+-]+(?:\.[\p{L}\p{N}_+-]+)*$/u.test(clean)) {
      return null;
    }
    const dotted = '.' + clean;
    if (!out.includes(dotted)) out.push(dotted);
  }
  return out.length > 0 ? out : null;
}

/**
 * Quote-aware tokenizer that preserves literal Windows backslashes and exact spans.
 * Quotes inside a token (e.g. `in:"D:\My Projects"`) keep spaces together without treating `\` as an escape.
 */
export function tokenize(input: string, baseOffset = 0): RawToken[] {
  const tokens: RawToken[] = [];
  const len = input.length;
  let i = 0;

  while (i < len) {
    while (i < len && /\s/.test(input[i]!)) i++;
    if (i >= len) break;

    const start = i;
    let inQuote = false;
    const fullyQuotedStart = input[i] === '"';
    let value = '';

    while (i < len) {
      const ch = input[i]!;
      if (ch === '"') {
        inQuote = !inQuote;
        i++;
        continue;
      }
      if (!inQuote && /\s/.test(ch)) {
        break;
      }
      value += ch;
      i++;
    }

    const end = i;
    const raw = input.slice(start, end);
    const quoted = fullyQuotedStart && raw.length >= 2 && raw.endsWith('"') && !inQuote;
    tokens.push({
      raw,
      start: baseOffset + start,
      end: baseOffset + end,
      quoted,
      unclosed: inQuote,
      value,
    });
  }

  return tokens;
}

interface FilterSplit {
  op: ConditionOp;
  value: string;
  valueQuoted: boolean;
}

const FILTER_OPS: readonly ConditionOp[] = [
  '-in:',
  'in:',
  'depth:',
  'ext:',
  'name:',
  'type:',
  'size>',
  'size<',
  'after:',
  'before:',
];

function matchFilterToken(token: RawToken): FilterSplit | null {
  // Quoted tokens like `"in:C:\Work"` or `"ext:pdf"` are literal text, never filter ops.
  if (token.quoted || token.raw.startsWith('"')) return null;
  const lower = token.raw.toLowerCase();
  for (const op of FILTER_OPS) {
    if (lower.startsWith(op)) {
      const restRaw = token.raw.slice(op.length);
      const valueQuoted = restRaw.startsWith('"') && restRaw.endsWith('"') && restRaw.length >= 2;
      const value = token.value.slice(op.length);
      return { op, value, valueQuoted };
    }
  }
  return null;
}

function detectLeadingScope(
  raw: string,
  engines: readonly ParserEngine[],
): { scope: Kind | ''; p: string; engine?: ParserEngine; bodyOffset: number } {
  const leadSpaces = raw.length - raw.trimStart().length;
  const trimmed = raw.slice(leadSpaces);
  const lower = trimmed.toLowerCase();

  const engine = engines.find((e) => lower.startsWith(e.key.toLowerCase() + ':'));
  if (engine) {
    const p = engine.key + ':';
    return { scope: 'web', p, engine, bodyOffset: leadSpaces + p.length };
  }

  const p = PREFIXES.find((x) => lower.startsWith(x) && x !== 'ext:') || '';
  if (!p) {
    return { scope: '', p: '', bodyOffset: leadSpaces };
  }

  const scope: Kind | '' =
    p === '>'
      ? 'command'
      : p === '='
        ? 'calc'
        : p === 'pid:'
          ? 'process'
          : (p.slice(0, -1) as Kind | '');
  return { scope, p, bodyOffset: leadSpaces + p.length };
}

export function parseQuery(
  raw: string,
  engines: readonly ParserEngine[],
  marks: Marks,
  id: number,
  area?: SearchArea,
  filters = '',
): ParseResult {
  const { scope, p, engine, bodyOffset } = detectLeadingScope(raw, engines);
  const body = raw.slice(bodyOffset).trimEnd();
  const trimmedStartDiff = body.length - body.trimStart().length;
  const bodyStart = bodyOffset + trimmedStartDiff;
  const bodyText = body.slice(trimmedStartDiff);

  const q: Query = {
    text: bodyText,
    scope,
    id,
    ext: '',
    exts: [],
    category: '',
    directory: '',
    excludeDirs: [],
    shallow: false,
    nameOnly: false,
    min: 0,
    max: 0,
    maxExclusive: 0,
    after: 0,
    before: 0,
    exact: false,
    pidOnly: p === 'pid:',
    limit: 90,
    marks,
  };

  const issues: QueryIssue[] = [];
  const conditions: ParsedCondition[] = [];

  if (!pathScope(scope)) {
    return { q, engine, p, issues, conditions, hasFileFilters: false };
  }

  const textTokens = tokenize(bodyText, bodyStart);
  const panelTokens = filters.trim() ? tokenize(filters.trim(), 0) : [];

  const inDirs: { raw: string; normalized: string; display: string; start: number; end: number }[] =
    [];
  const pendingExcludes: {
    raw: string;
    value: string;
    start: number;
    end: number;
    fromText: boolean;
  }[] = [];
  const state = {
    explicitDepthToken: null as RawToken | null,
    hasSizeMin: false,
    hasSizeMax: false,
    hasAfter: false,
    hasBefore: false,
    minBytes: 0,
    maxExclusiveBytes: 0,
    afterSec: 0,
    beforeSec: 0,
  };
  const exts: string[] = [];
  const freeTerms: { value: string; quoted: boolean }[] = [];

  const processTokens = (tokens: RawToken[], fromText: boolean) => {
    for (const token of tokens) {
      if (token.unclosed) {
        issues.push({
          code: 'unclosedQuote',
          fragment: token.raw,
          start: token.start,
          end: token.end,
        });
        continue;
      }

      const split = matchFilterToken(token);
      if (!split) {
        if (fromText) {
          freeTerms.push({ value: token.value, quoted: token.quoted });
        }
        continue;
      }

      const { op, value, valueQuoted } = split;
      switch (op) {
        case 'in:': {
          const norm = localFolder(value);
          if (!norm) {
            issues.push({
              code: 'invalidIn',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          const lower = norm.toLowerCase();
          if (!inDirs.some((d) => d.normalized === lower)) {
            inDirs.push({
              raw: token.raw,
              normalized: lower,
              display: norm,
              start: token.start,
              end: token.end,
            });
          }
          conditions.push({
            id: `${op}${lower}:${token.start}`,
            op,
            value: norm,
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case '-in:': {
          pendingExcludes.push({
            raw: token.raw,
            value,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case 'depth:': {
          if (value.trim() !== '1') {
            issues.push({
              code: 'invalidDepth',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          q.shallow = true;
          if (fromText) state.explicitDepthToken = token;
          conditions.push({
            id: `depth:1:${token.start}`,
            op,
            value: '1',
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case 'ext:': {
          const parsedExts = parseExtensionList(value);
          if (!parsedExts) {
            issues.push({
              code: 'invalidExt',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          for (const e of parsedExts) {
            if (!exts.includes(e)) exts.push(e);
          }
          conditions.push({
            id: `ext:${parsedExts.join(',')}:${token.start}`,
            op,
            value: parsedExts.map((x) => x.slice(1)).join(','),
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case 'name:': {
          const clean = value.trim();
          if (!clean) {
            issues.push({
              code: 'invalidName',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          q.nameOnly = true;
          if (fromText) {
            freeTerms.push({ value: clean, quoted: valueQuoted });
          }
          conditions.push({
            id: `name:${clean}:${token.start}`,
            op,
            value: clean,
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case 'type:': {
          const cat = value.trim().toLowerCase();
          if (!VALID_FILE_CATEGORIES.has(cat)) {
            issues.push({
              code: 'invalidType',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          q.category = cat;
          conditions.push({
            id: `type:${cat}:${token.start}`,
            op,
            value: cat,
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case 'size>': {
          const bytes = parseSizeBytes(value);
          if (bytes === null) {
            issues.push({
              code: 'invalidSize',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          const lowerBound = bytes + 1;
          state.minBytes = state.hasSizeMin ? Math.max(state.minBytes, lowerBound) : lowerBound;
          state.hasSizeMin = true;
          conditions.push({
            id: `size>:${value}:${token.start}`,
            op,
            value,
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case 'size<': {
          const bytes = parseSizeBytes(value);
          if (bytes === null) {
            issues.push({
              code: 'invalidSize',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          if (bytes === 0) {
            issues.push({
              code: 'emptySizeRange',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          state.maxExclusiveBytes = state.hasSizeMax
            ? Math.min(state.maxExclusiveBytes, bytes)
            : bytes;
          state.hasSizeMax = true;
          conditions.push({
            id: `size<:${value}:${token.start}`,
            op,
            value,
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case 'after:': {
          const sec = parseUtcDateSeconds(value);
          if (sec === null) {
            issues.push({
              code: 'invalidDate',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          state.afterSec = state.hasAfter ? Math.max(state.afterSec, sec) : sec;
          state.hasAfter = true;
          conditions.push({
            id: `after:${value}:${token.start}`,
            op,
            value,
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
        case 'before:': {
          const sec = parseUtcDateSeconds(value);
          if (sec === null || sec === 0) {
            issues.push({
              code: 'invalidDate',
              fragment: token.raw,
              start: token.start,
              end: token.end,
            });
            break;
          }
          state.beforeSec = state.hasBefore ? Math.min(state.beforeSec, sec) : sec;
          state.hasBefore = true;
          conditions.push({
            id: `before:${value}:${token.start}`,
            op,
            value,
            raw: token.raw,
            start: token.start,
            end: token.end,
            fromText,
          });
          break;
        }
      }
    }
  };

  // Process panel filters first, then text tokens so text overrides / appends cleanly.
  processTokens(panelTokens, false);
  processTokens(textTokens, true);

  if (area?.nameOnly) {
    q.nameOnly = true;
  }

  if (inDirs.length > 1) {
    const second = inDirs[1]!;
    issues.push({
      code: 'multipleIn',
      fragment: second.raw,
      start: second.start,
      end: second.end,
      choices: inDirs.map((d) => d.display),
    });
  } else if (inDirs.length === 1) {
    q.directory = inDirs[0]!.normalized;
  } else if (area?.path && !issues.some((x) => x.code === 'invalidIn')) {
    const areaNorm = localFolder(area.path);
    if (areaNorm) {
      q.directory = areaNorm.toLowerCase();
      if (area.shallow) q.shallow = true;
      if (area.excludeDirs?.length) {
        for (const ex of area.excludeDirs) {
          const exNorm = localFolder(ex);
          if (exNorm && isSubdirectoryOf(exNorm, areaNorm)) {
            const lower = exNorm.toLowerCase();
            if (!q.excludeDirs!.includes(lower)) {
              q.excludeDirs!.push(lower);
            }
          }
        }
      }
    }
  }

  // Validate -in: against active directory
  for (const ex of pendingExcludes) {
    if (!q.directory) {
      issues.push({
        code: 'excludeWithoutIn',
        fragment: ex.raw,
        start: ex.start,
        end: ex.end,
      });
      continue;
    }
    const norm = localFolder(ex.value);
    if (!norm || !isSubdirectoryOf(norm, q.directory)) {
      issues.push({
        code: 'excludeOutOfBounds',
        fragment: ex.raw,
        start: ex.start,
        end: ex.end,
      });
      continue;
    }
    const lower = norm.toLowerCase();
    if (!q.excludeDirs!.includes(lower)) {
      q.excludeDirs!.push(lower);
    }
    conditions.push({
      id: `-in:${lower}:${ex.start}`,
      op: '-in:',
      value: norm,
      raw: ex.raw,
      start: ex.start,
      end: ex.end,
      fromText: ex.fromText,
    });
  }

  if (state.explicitDepthToken && !q.directory) {
    const tok = state.explicitDepthToken;
    issues.push({
      code: 'depthWithoutIn',
      fragment: tok.raw,
      start: tok.start,
      end: tok.end,
    });
  }

  if (state.hasSizeMin) q.min = state.minBytes;
  if (state.hasSizeMax) {
    q.maxExclusive = state.maxExclusiveBytes;
    q.max = state.maxExclusiveBytes > 1 ? state.maxExclusiveBytes - 1 : 0;
  }
  if (state.hasSizeMin && state.hasSizeMax && state.minBytes >= state.maxExclusiveBytes) {
    const lastSize = [...conditions].reverse().find((c) => c.op === 'size>' || c.op === 'size<');
    issues.push({
      code: 'emptySizeRange',
      fragment: lastSize?.raw || '',
      start: lastSize?.start ?? bodyStart,
      end: lastSize?.end ?? raw.length,
    });
  }

  if (state.hasAfter) q.after = state.afterSec;
  if (state.hasBefore) q.before = state.beforeSec;
  if (state.hasAfter && state.hasBefore && state.afterSec >= state.beforeSec) {
    const lastDate = [...conditions].reverse().find((c) => c.op === 'after:' || c.op === 'before:');
    issues.push({
      code: 'emptyDateRange',
      fragment: lastDate?.raw || '',
      start: lastDate?.start ?? bodyStart,
      end: lastDate?.end ?? raw.length,
    });
  }

  if (exts.length > 0) {
    q.exts = exts;
    q.ext = exts[0]!;
  }

  if (freeTerms.length === 1 && freeTerms[0]!.quoted) {
    q.text = freeTerms[0]!.value;
    q.exact = true;
  } else {
    q.text = freeTerms.map((t) => t.value).join(' ');
  }

  const hasFileFilters = Boolean(
    q.directory ||
    q.exts?.length ||
    q.excludeDirs?.length ||
    q.shallow ||
    q.nameOnly ||
    q.category ||
    q.min ||
    q.max ||
    q.maxExclusive ||
    q.after ||
    q.before,
  );

  return { q, engine, p, issues, conditions, hasFileFilters };
}

export function removeSpan(
  raw: string,
  start: number,
  end: number,
  cursor?: number,
): { text: string; cursor: number } {
  const before = raw.slice(0, start);
  const after = raw.slice(end);
  const joinSpace = before.endsWith(' ') && after.startsWith(' ');
  const nextBefore = joinSpace ? before.slice(0, -1) : before;
  const trimmedAfter = !nextBefore.trim() ? after.trimStart() : after;
  const next = (nextBefore + trimmedAfter).replace(/\s+$/, '');
  if (cursor === undefined) return { text: next, cursor: next.length };
  let nextCursor = cursor;
  if (cursor > end) {
    nextCursor = cursor - (raw.length - next.length);
  } else if (cursor >= start) {
    nextCursor = nextBefore.length;
  }
  return { text: next, cursor: Math.max(0, Math.min(next.length, nextCursor)) };
}

export function changeScopeText(raw: string, current: string, next: Kind | ''): string {
  const trimmed = raw.trim();
  const body = trimmed.slice(current.length).trim();
  const isLeavingPath =
    !pathScope(next) && (!current || ['file:', 'folder:', 'app:'].includes(current));
  if (!isLeavingPath) {
    return (next ? prefixOf(next) : '') + body;
  }
  const kept = tokenize(body, 0)
    .filter((tok) => {
      const split = matchFilterToken(tok);
      if (!split) return true;
      // Preserve text inside name: when leaving file scope
      return false;
    })
    .map((tok) => tok.raw);
  const nameTerms = tokenize(body, 0)
    .map((tok) => matchFilterToken(tok))
    .filter((s): s is FilterSplit => s !== null && s.op === 'name:' && Boolean(s.value.trim()))
    .map((s) => (s.valueQuoted ? `"${s.value}"` : s.value));
  const combined = [...nameTerms, ...kept].join(' ').trim();
  return (next ? prefixOf(next) : '') + combined;
}

export function changeFileFilterText(raw: string, op: ConditionOp | 'clear', value = ''): string {
  const trimmed = raw.trim();
  const scopeMatch = /^(file:|folder:|app:)/i.exec(trimmed);
  const scope = scopeMatch ? scopeMatch[0] : '';
  const body = trimmed.slice(scope.length).trim();
  const tokens = tokenize(body, 0);

  const kept: string[] = [];
  for (const tok of tokens) {
    const split = matchFilterToken(tok);
    if (!split) {
      kept.push(tok.raw);
      continue;
    }
    if (op === 'clear') {
      if (split.op === 'name:' && split.value.trim()) {
        kept.push(split.valueQuoted ? `"${split.value}"` : split.value);
      }
      continue;
    }
    if (split.op === op) {
      if (op === 'name:' && !value && split.value.trim()) {
        kept.push(split.valueQuoted ? `"${split.value}"` : split.value);
      }
      continue;
    }
    // Removing `in:` also removes dependent `depth:` and `-in:`.
    if (op === 'in:' && !value && (split.op === 'depth:' || split.op === '-in:')) {
      continue;
    }
    kept.push(tok.raw);
  }

  if (op !== 'clear' && value) {
    const formatted = op === 'in:' || op === '-in:' ? op + formatPathArg(value) : op + value;
    kept.push(formatted);
  }

  return scope + kept.filter(Boolean).join(' ');
}

export function resolveMultipleInText(raw: string, chosenPath: string): string {
  return changeFileFilterText(raw, 'in:', chosenPath);
}
