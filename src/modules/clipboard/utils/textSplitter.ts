export type SplitMode = 'smart' | 'lines' | 'delimiter' | 'tokens' | 'regex';

export type JoinerPreset = 'none' | 'space' | 'newline' | 'comma' | 'custom';

export interface SplitToken {
  readonly id: number;
  readonly text: string;
  readonly isWordLike: boolean;
  readonly isPunctuation: boolean;
  readonly isWhitespace: boolean;
}

export interface SplitOptions {
  readonly mode: SplitMode;
  readonly delimiter?: string;
  readonly regexPattern?: string;
  readonly locale?: string;
  readonly ignoreWhitespace?: boolean;
  readonly ignorePunctuation?: boolean;
  readonly maxTokens?: number;
}

export interface SplitResult {
  readonly tokens: readonly SplitToken[];
  readonly truncated: boolean;
  readonly invalidRegex: boolean;
}

export const DEFAULT_MAX_SPLIT_TOKENS = 2000;

const PUNCTUATION_ONLY_RE = /^[\p{P}\p{S}]+$/u;
const WHITESPACE_ONLY_RE = /^\s+$/;
const TOKEN_EXTRACT_RE = /[\p{L}\p{N}_-]+/gu;

interface IntlSegmentEntry {
  readonly segment: string;
  readonly isWordLike?: boolean;
}

interface IntlSegmenterLike {
  segment(input: string): Iterable<IntlSegmentEntry>;
}

interface IntlWithSegmenter {
  Segmenter?: new (
    locales?: string | readonly string[],
    options?: { granularity?: 'grapheme' | 'word' | 'sentence' },
  ) => IntlSegmenterLike;
}

function classifySegment(text: string, isWordLikeHint?: boolean): SplitToken & { id: number } {
  const isWhitespace = WHITESPACE_ONLY_RE.test(text);
  const isPunctuation = !isWhitespace && PUNCTUATION_ONLY_RE.test(text);
  const isWordLike =
    typeof isWordLikeHint === 'boolean' ? isWordLikeHint : !isWhitespace && !isPunctuation;
  return { id: 0, text, isWordLike, isPunctuation, isWhitespace };
}

function segmentWithIntl(input: string, locale?: string): readonly SplitToken[] {
  const intlAny = Intl as unknown as IntlWithSegmenter;
  if (typeof intlAny.Segmenter === 'function') {
    const segmenter = new intlAny.Segmenter(locale || undefined, { granularity: 'word' });
    const out: SplitToken[] = [];
    let idx = 0;
    for (const part of segmenter.segment(input)) {
      if (!part.segment) {
        continue;
      }
      const meta = classifySegment(part.segment, part.isWordLike);
      out.push({ ...meta, id: idx++ });
    }
    return out;
  }

  // Fallback for runtimes without Intl.Segmenter: split CJK/Latin words, numbers, whitespace, and punctuation.
  const fallbackRe = /[\p{Script=Han}]+|[A-Za-z0-9_.-]+|\s+|./gu;
  const out: SplitToken[] = [];
  let idx = 0;
  for (const match of input.matchAll(fallbackRe)) {
    const seg = match[0];
    if (!seg) {
      continue;
    }
    const meta = classifySegment(seg);
    out.push({ ...meta, id: idx++ });
  }
  return out;
}

export function splitTextToTokens(input: string, options: SplitOptions): SplitResult {
  if (!input) {
    return { tokens: [], truncated: false, invalidRegex: false };
  }

  const maxTokens = options.maxTokens ?? DEFAULT_MAX_SPLIT_TOKENS;
  const ignoreWhitespace = options.ignoreWhitespace ?? true;
  const ignorePunctuation = options.ignorePunctuation ?? true;

  let rawSegments: readonly SplitToken[];

  if (options.mode === 'smart') {
    rawSegments = segmentWithIntl(input, options.locale);
  } else if (options.mode === 'lines') {
    const parts = input.split(/\r\n|\r|\n/);
    rawSegments = parts.map((line, idx) => ({
      ...classifySegment(line, line.trim().length > 0),
      id: idx,
    }));
  } else if (options.mode === 'delimiter') {
    const delim = options.delimiter ?? ',';
    const parts = delim ? input.split(delim) : [input];
    rawSegments = parts.map((part, idx) => {
      const trimmed = ignoreWhitespace ? part.trim() : part;
      return {
        ...classifySegment(trimmed, trimmed.length > 0),
        id: idx,
      };
    });
  } else if (options.mode === 'tokens') {
    const matches = Array.from(input.matchAll(TOKEN_EXTRACT_RE));
    rawSegments = matches.map((m, idx) => ({
      id: idx,
      text: m[0],
      isWordLike: true,
      isPunctuation: false,
      isWhitespace: false,
    }));
  } else {
    const pattern = options.regexPattern ?? '';
    if (!pattern) {
      return { tokens: [], truncated: false, invalidRegex: false };
    }
    try {
      const re = new RegExp(pattern, 'gu');
      const parts = input.split(re);
      rawSegments = parts.map((part, idx) => {
        const trimmed = ignoreWhitespace ? part.trim() : part;
        return {
          ...classifySegment(trimmed, trimmed.length > 0),
          id: idx,
        };
      });
    } catch {
      return { tokens: [], truncated: false, invalidRegex: true };
    }
  }

  const filtered: SplitToken[] = [];
  let truncated = false;
  for (const token of rawSegments) {
    if (!token.text) {
      continue;
    }
    if (ignoreWhitespace && token.isWhitespace) {
      continue;
    }
    if (ignorePunctuation && token.isPunctuation) {
      continue;
    }
    if (filtered.length >= maxTokens) {
      truncated = true;
      break;
    }
    filtered.push({ ...token, id: filtered.length });
  }

  return { tokens: filtered, truncated, invalidRegex: false };
}

export function resolveJoinerString(preset: JoinerPreset, customJoiner: string): string {
  switch (preset) {
    case 'none':
      return '';
    case 'space':
      return ' ';
    case 'newline':
      return '\n';
    case 'comma':
      return ', ';
    case 'custom':
      return customJoiner;
  }
}

export function joinSelectedTokens(
  tokens: readonly SplitToken[],
  selectedIds: ReadonlySet<number>,
  joiner: string,
): string {
  return tokens
    .filter((token) => selectedIds.has(token.id))
    .map((token) => token.text)
    .join(joiner);
}
