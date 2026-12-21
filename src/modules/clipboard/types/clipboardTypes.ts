import type {
  ClipboardItemSummaryDto,
  ClipboardScope,
  ContentKind,
  SensitiveKind,
} from '@/shared/ipc';

export type ClipboardViewMode = 'list' | 'grid';

export type ClipboardWorkspaceSection = ClipboardScope | 'snippets' | 'stats';

export type ClipboardInspectorTab = 'preview' | 'edit' | 'diff' | 'split' | 'formats' | 'meta';

export const CONTENT_KIND_LIST: readonly ContentKind[] = [
  'text',
  'longText',
  'url',
  'email',
  'phone',
  'filePath',
  'ipv4',
  'ipv6',
  'json',
  'xml',
  'yaml',
  'toml',
  'sql',
  'html',
  'css',
  'javascript',
  'typescript',
  'python',
  'java',
  'shell',
  'markdown',
  'color',
  'uuid',
  'base64',
  'timestamp',
  'number',
  'image',
  'files',
  'richText',
];

export function mapContentKindToMonacoLanguage(
  kind: ContentKind,
): 'toml' | 'yaml' | 'json' | 'ini' | 'plaintext' {
  switch (kind) {
    case 'json':
      return 'json';
    case 'yaml':
      return 'yaml';
    case 'toml':
      return 'toml';
    default:
      return 'plaintext';
  }
}

export type SensitiveKindTranslationKey = `sensitive.kinds.${SensitiveKind}`;

export function getSensitiveKindLabelKey(kind: SensitiveKind | null): SensitiveKindTranslationKey {
  if (!kind) {
    return 'sensitive.kinds.password';
  }
  return `sensitive.kinds.${kind}`;
}

export function isEditableTextItem(summary: ClipboardItemSummaryDto): boolean {
  return (
    summary.hasPlainText ||
    summary.hasHtml ||
    summary.hasRtf ||
    (!summary.hasImage && !summary.hasFiles)
  );
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const COLOR_TOKEN_RE = /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla)\(\s*[\d.%\s,/]+\))$/;

export function extractSafeColorValue(raw: string): string | null {
  const trimmed = raw.trim();
  return COLOR_TOKEN_RE.test(trimmed) ? trimmed : null;
}

export function sanitizeHtmlForStaticPreview(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/<meta[\s\S]*?>/gi, '')
    .replace(/<link[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[\s\S]*?"|'[\s\S]*?'|[^\s>]+)/gi, '')
    .replace(
      /\s(src|href|srcset|formaction|action)\s*=\s*(?:"\s*(?:https?:|javascript:|data:|vbscript:)[^"]*"|'\s*(?:https?:|javascript:|data:|vbscript:)[^']*'|(?:https?:|javascript:|data:|vbscript:)[^\s>]+)/gi,
      '',
    );
}

export type ClipboardTimeGroupKey = 'pinned' | 'today' | 'yesterday' | 'earlier';

export function getClipboardTimeGroup(
  updatedAtMs: number,
  isPinned: boolean,
  nowMs: number,
): ClipboardTimeGroupKey {
  if (isPinned) {
    return 'pinned';
  }
  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  if (updatedAtMs >= startOfToday) {
    return 'today';
  }
  if (updatedAtMs >= startOfYesterday) {
    return 'yesterday';
  }
  return 'earlier';
}

export function getContentKindDotColor(
  item: Pick<
    ClipboardItemSummaryDto,
    'contentKind' | 'hasImage' | 'hasFiles' | 'isSensitive' | 'previewText'
  >,
): string {
  if (item.isSensitive) {
    return '#f87171';
  }
  if (item.hasImage || item.contentKind === 'image') {
    return '#34d399';
  }
  if (item.hasFiles || item.contentKind === 'files') {
    return '#fbbf24';
  }
  switch (item.contentKind) {
    case 'color':
      return extractSafeColorValue(item.previewText) ?? '#f472b6';
    case 'url':
    case 'email':
    case 'ipv4':
    case 'ipv6':
      return '#2dd4bf';
    case 'json':
    case 'xml':
    case 'yaml':
    case 'toml':
      return '#a78bfa';
    case 'javascript':
    case 'typescript':
    case 'python':
    case 'java':
    case 'sql':
    case 'html':
    case 'css':
    case 'shell':
    case 'markdown':
      return '#60a5fa';
    case 'uuid':
    case 'base64':
    case 'timestamp':
    case 'number':
      return '#fb923c';
    default:
      return '#8e9299';
  }
}
