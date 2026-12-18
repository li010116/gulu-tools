import type {
  ClipboardItemSummaryDto,
  ClipboardScope,
  ContentKind,
  SensitiveKind,
} from '@/shared/ipc';

export type ClipboardViewMode = 'list' | 'grid';

export type ClipboardWorkspaceSection = ClipboardScope | 'snippets' | 'stats';

export type ClipboardInspectorTab = 'preview' | 'edit' | 'diff' | 'formats' | 'meta';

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
