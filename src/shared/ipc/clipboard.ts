import { invokeIpc } from './client';
import type { IpcInvokeOptions } from './types';

export type MonitorState = 'disabled' | 'monitoring' | 'paused' | 'reading' | 'excluded' | 'error';

export type ContentKind =
  | 'text'
  | 'longText'
  | 'url'
  | 'email'
  | 'phone'
  | 'filePath'
  | 'ipv4'
  | 'ipv6'
  | 'json'
  | 'xml'
  | 'yaml'
  | 'toml'
  | 'sql'
  | 'html'
  | 'css'
  | 'javascript'
  | 'typescript'
  | 'python'
  | 'java'
  | 'shell'
  | 'markdown'
  | 'color'
  | 'uuid'
  | 'base64'
  | 'timestamp'
  | 'number'
  | 'image'
  | 'files'
  | 'richText';

export type SensitiveKind =
  | 'password'
  | 'apiKey'
  | 'jwtOrBearer'
  | 'privateKey'
  | 'bankCard'
  | 'idCard'
  | 'otpCode'
  | 'connectionString'
  | 'urlCredential';

export type SensitivePolicy = 'skip' | 'sessionOnly' | 'encrypt' | 'autoExpire' | 'maskPreview';

export type DedupePolicy = 'none' | 'consecutive' | 'all';

export type QuickPastePositionMode =
  'cursorMonitorCenter' | 'nearCursor' | 'mainWindowMonitor' | 'primaryCenter' | 'savedPosition';

export type PasteActionMode = 'pasteToTarget' | 'copyOnly' | 'pastePlainText';

export type PasteOutcomeKind =
  | 'pastedToTarget'
  | 'copiedFallbackManualPaste'
  | 'targetUnavailableCopiedOnly'
  | 'permissionOrUipiBlockedCopiedOnly';

export interface ClipboardSettingsDto {
  readonly consentAccepted: boolean;
  readonly historyEnabled: boolean;
  readonly monitorInTray: boolean;
  readonly maxItems: number;
  readonly maxTotalMb: number;
  readonly retentionDays: number;
  readonly autoCleanupEnabled: boolean;
  readonly dedupePolicy: DedupePolicy;
  readonly sensitiveDetectionEnabled: boolean;
  readonly sensitivePolicy: SensitivePolicy;
  readonly sensitiveExpireSeconds: number;
  readonly honorWindowsPrivacyMarkers: boolean;
  readonly recordSourceApp: boolean;
  readonly excludedApps: readonly string[];
  readonly quickPastePosition: QuickPastePositionMode;
  readonly quickPasteDefaultAction: PasteActionMode;
  readonly restoreClipboardAfterPaste: boolean;
  readonly autoHideQuickPaste: boolean;
  readonly trashRetentionDays: number;
  readonly maxTextBytes: number;
  readonly maxImageMb: number;
}

export interface ClipboardStatusDto {
  readonly monitorState: MonitorState;
  readonly consentAccepted: boolean;
  readonly historyEnabled: boolean;
  readonly privacyModeUntilMs: number | null;
  readonly totalItems: number;
  readonly activeItems: number;
  readonly favoriteItems: number;
  readonly pinnedItems: number;
  readonly trashItems: number;
  readonly snippetCount: number;
  readonly lastSequenceNumber: number;
  readonly lastCapturedAtMs: number | null;
  readonly lastExcludedReason: string | null;
  readonly lastError: string | null;
  readonly queueCount: number;
  readonly hasPreviousClipboard: boolean;
  readonly targetProcessName?: string | null;
}

export interface ClipboardFormatMetaDto {
  readonly formatName: string;
  readonly byteLen: number;
}

export interface ClipboardItemSummaryDto {
  readonly id: string;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly lastUsedAtMs: number;
  readonly copyCount: number;
  readonly pasteCount: number;
  readonly contentKind: ContentKind;
  readonly previewText: string;
  readonly searchHint: string | null;
  readonly byteLen: number;
  readonly charCount: number;
  readonly lineCount: number;
  readonly hasPlainText: boolean;
  readonly hasHtml: boolean;
  readonly hasRtf: boolean;
  readonly hasImage: boolean;
  readonly hasFiles: boolean;
  readonly imageWidth: number | null;
  readonly imageHeight: number | null;
  readonly thumbnailDataUrl: string | null;
  readonly fileCount: number;
  readonly fileNamesPreview: readonly string[];
  readonly sourceAppName: string | null;
  readonly sourceAppIconDataUrl: string | null;
  readonly isFavorite: boolean;
  readonly isPinned: boolean;
  readonly isDeleted: boolean;
  readonly deletedAtMs: number | null;
  readonly isSensitive: boolean;
  readonly sensitiveKind: SensitiveKind | null;
  readonly isEncrypted: boolean;
  readonly isSessionOnly: boolean;
  readonly expiresAtMs: number | null;
  readonly collectionId: string | null;
  readonly tags: readonly string[];
  readonly contentHash: string;
}

export interface FileEntryStateDto {
  readonly path: string;
  readonly name: string;
  readonly exists: boolean;
  readonly isDir: boolean;
  readonly sizeBytes: number | null;
}

export interface ClipboardItemDetailDto {
  readonly summary: ClipboardItemSummaryDto;
  readonly plainText: string | null;
  readonly htmlFragment: string | null;
  readonly htmlRaw: string | null;
  readonly htmlSourceUrl: string | null;
  readonly rtfRaw: string | null;
  readonly rtfPlainText: string | null;
  readonly imageDataUrl: string | null;
  readonly imagePath: string | null;
  readonly files: readonly FileEntryStateDto[];
  readonly formats: readonly ClipboardFormatMetaDto[];
  readonly notes: string | null;
  readonly extraMetadata: Record<string, unknown>;
}

export type ClipboardScope =
  'all' | 'favorites' | 'pinned' | 'images' | 'files' | 'trash' | 'collection';

export interface ClipboardListQuery {
  readonly scope?: ClipboardScope;
  readonly collectionId?: string;
  readonly search?: string;
  readonly contentKind?: ContentKind;
  readonly sourceApp?: string;
  readonly tag?: string;
  readonly dateRange?: 'today' | 'week' | 'month' | 'all';
  readonly limit?: number;
  readonly offset?: number;
  readonly pinnedFirst?: boolean;
}

export interface ClipboardListResponse {
  readonly items: readonly ClipboardItemSummaryDto[];
  readonly totalMatched: number;
  readonly hasMore: boolean;
}

export interface PasteDeliveryOutcome {
  readonly outcome: PasteOutcomeKind;
  readonly clipboardWritten: boolean;
  readonly targetRestored: boolean;
  readonly pasteKeysSent: boolean;
  readonly restoredPreviousClipboard: boolean;
  readonly targetProcessName: string | null;
  readonly fallbackReason?: string;
}

export interface CollectionDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly color: string | null;
  readonly icon: string | null;
  readonly itemCount: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface SaveCollectionRequest {
  readonly id?: string;
  readonly name: string;
  readonly description?: string;
  readonly color?: string;
  readonly icon?: string;
}

export interface TagDto {
  readonly name: string;
  readonly itemCount: number;
}

export interface SnippetDto {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly groupName: string;
  readonly language: string;
  readonly content: string;
  readonly tags: readonly string[];
  readonly variables: readonly string[];
  readonly useCount: number;
  readonly isPinned: boolean;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface SaveSnippetRequest {
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  readonly groupName: string;
  readonly language: string;
  readonly content: string;
  readonly tags: readonly string[];
  readonly isPinned: boolean;
}

export interface PasteQueueEntryDto {
  readonly id: string;
  readonly itemId: string | null;
  readonly label: string;
  readonly preview: string;
  readonly textContent: string | null;
  readonly position: number;
}

export interface TransformSpecDto {
  readonly id: string;
  readonly category: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly supportsParams: boolean;
}

export interface TransformExecuteRequest {
  readonly transformId: string;
  readonly input: string;
  readonly paramA?: string;
  readonly paramB?: string;
  readonly useRegex?: boolean;
}

export interface TransformExecuteResponse {
  readonly output: string;
  readonly changed: boolean;
  readonly byteLen: number;
}

export interface ClipboardDailyCountDto {
  readonly day: string;
  readonly copies: number;
  readonly pastes: number;
}

export interface ClipboardKindCountDto {
  readonly contentKind: ContentKind;
  readonly count: number;
}

export interface ClipboardAppCountDto {
  readonly appName: string;
  readonly count: number;
}

export interface ClipboardStatsDto {
  readonly totalItems: number;
  readonly activeItems: number;
  readonly favoriteItems: number;
  readonly pinnedItems: number;
  readonly trashItems: number;
  readonly imageCount: number;
  readonly snippetCount: number;
  readonly collectionCount: number;
  readonly dbSizeBytes: number;
  readonly imageStorageBytes: number;
  readonly totalCopiesRecorded: number;
  readonly totalPastesRecorded: number;
  readonly dailyActivity: readonly ClipboardDailyCountDto[];
  readonly byKind: readonly ClipboardKindCountDto[];
  readonly topSourceApps: readonly ClipboardAppCountDto[];
}

export interface ClipboardChangedEventDto {
  readonly reason: string;
  readonly itemId: string | null;
  readonly status: ClipboardStatusDto;
}

export interface ExportClipboardRequest {
  readonly format: 'json' | 'txt' | 'csv' | 'zip' | 'encrypted';
  readonly itemIds?: readonly string[];
  readonly includeSensitive: boolean;
  readonly sanitizeCsvFormulas: boolean;
  readonly passphrase?: string;
  readonly targetPath?: string;
}

export interface ImportPreviewResponse {
  readonly format: string;
  readonly encrypted: boolean;
  readonly itemCount: number;
  readonly collectionCount: number;
  readonly snippetCount: number;
  readonly valid: boolean;
  readonly warnings: readonly string[];
}

export interface ImportCommitRequest {
  readonly path: string;
  readonly passphrase?: string;
  readonly conflictStrategy: 'skip' | 'overwrite' | 'keep_both';
}

export interface ImportCommitResponse {
  readonly importedItems: number;
  readonly skippedItems: number;
  readonly importedCollections: number;
  readonly importedSnippets: number;
}

export function invokeClipboardGetStatus(options?: IpcInvokeOptions) {
  return invokeIpc<ClipboardStatusDto>('clipboard_get_status', undefined, options);
}

export function invokeClipboardGetSettings(options?: IpcInvokeOptions) {
  return invokeIpc<ClipboardSettingsDto>('clipboard_get_settings', undefined, options);
}

export function invokeClipboardUpdateSettings(
  settings: ClipboardSettingsDto,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<ClipboardSettingsDto, { settings: ClipboardSettingsDto }>(
    'clipboard_update_settings',
    { settings },
    options,
  );
}

export function invokeClipboardSetPaused(
  paused: boolean,
  privacyMinutes?: number,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<ClipboardStatusDto, { paused: boolean; privacyMinutes?: number }>(
    'clipboard_set_paused',
    { paused, privacyMinutes },
    options,
  );
}

export function invokeClipboardListItems(query: ClipboardListQuery, options?: IpcInvokeOptions) {
  return invokeIpc<ClipboardListResponse, { query: ClipboardListQuery }>(
    'clipboard_list_items',
    { query },
    options,
  );
}

export function invokeClipboardGetItemDetail(
  id: string,
  revealSensitive?: boolean,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<ClipboardItemDetailDto, { id: string; revealSensitive?: boolean }>(
    'clipboard_get_item_detail',
    { id, revealSensitive },
    options,
  );
}

export function invokeClipboardCreateManualItem(text: string, options?: IpcInvokeOptions) {
  return invokeIpc<ClipboardItemSummaryDto, { text: string }>(
    'clipboard_create_manual_item',
    { text },
    options,
  );
}

export function invokeClipboardPasteItem(
  id: string,
  actionMode: PasteActionMode,
  restorePreviousOverride?: boolean,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<
    PasteDeliveryOutcome,
    { id: string; actionMode: PasteActionMode; restorePreviousOverride?: boolean }
  >('clipboard_paste_item', { id, actionMode, restorePreviousOverride }, options);
}

export function invokeClipboardPasteRawText(
  text: string,
  actionMode: PasteActionMode,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<PasteDeliveryOutcome, { text: string; actionMode: PasteActionMode }>(
    'clipboard_paste_raw_text',
    { text, actionMode },
    options,
  );
}

export function invokeClipboardMergeAndPaste(
  ids: readonly string[],
  separator: string,
  actionMode: PasteActionMode,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<
    PasteDeliveryOutcome,
    { ids: readonly string[]; separator: string; actionMode: PasteActionMode }
  >('clipboard_merge_and_paste', { ids, separator, actionMode }, options);
}

export function invokeClipboardUpdateFlags(
  payload: {
    ids: readonly string[];
    isFavorite?: boolean;
    isPinned?: boolean;
    updateCollection?: boolean;
    collectionId?: string | null;
  },
  options?: IpcInvokeOptions,
) {
  return invokeIpc<void, typeof payload>('clipboard_update_flags', payload, options);
}

export function invokeClipboardUpdateTagsAndNotes(
  id: string,
  tags?: readonly string[],
  notes?: string,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<
    ClipboardItemDetailDto,
    { id: string; tags?: readonly string[]; notes?: string }
  >('clipboard_update_tags_and_notes', { id, tags, notes }, options);
}

export function invokeClipboardEditItemText(
  id: string | null,
  newText: string,
  saveAsNew: boolean,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<
    ClipboardItemSummaryDto,
    { id: string | null; newText: string; saveAsNew: boolean }
  >('clipboard_edit_item_text', { id, newText, saveAsNew }, options);
}

export function invokeClipboardSoftDeleteItems(ids: readonly string[], options?: IpcInvokeOptions) {
  return invokeIpc<void, { ids: readonly string[] }>(
    'clipboard_soft_delete_items',
    { ids },
    options,
  );
}

export function invokeClipboardRestoreItems(ids: readonly string[], options?: IpcInvokeOptions) {
  return invokeIpc<void, { ids: readonly string[] }>('clipboard_restore_items', { ids }, options);
}

export function invokeClipboardPermanentDeleteItems(
  ids: readonly string[],
  options?: IpcInvokeOptions,
) {
  return invokeIpc<void, { ids: readonly string[] }>(
    'clipboard_permanent_delete_items',
    { ids },
    options,
  );
}

export function invokeClipboardEmptyTrash(options?: IpcInvokeOptions) {
  return invokeIpc<number>('clipboard_empty_trash', undefined, options);
}

export function invokeClipboardClearAllHistory(
  keepFavoritesAndCollections: boolean,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<number, { keepFavoritesAndCollections: boolean }>(
    'clipboard_clear_all_history',
    { keepFavoritesAndCollections },
    options,
  );
}

export function invokeClipboardListCollections(options?: IpcInvokeOptions) {
  return invokeIpc<readonly CollectionDto[]>('clipboard_list_collections', undefined, options);
}

export function invokeClipboardSaveCollection(
  request: SaveCollectionRequest,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<CollectionDto, { request: SaveCollectionRequest }>(
    'clipboard_save_collection',
    { request },
    options,
  );
}

export function invokeClipboardDeleteCollection(
  id: string,
  deleteItems: boolean,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<void, { id: string; deleteItems: boolean }>(
    'clipboard_delete_collection',
    { id, deleteItems },
    options,
  );
}

export function invokeClipboardListTags(options?: IpcInvokeOptions) {
  return invokeIpc<readonly TagDto[]>('clipboard_list_tags', undefined, options);
}

export function invokeClipboardListSnippets(options?: IpcInvokeOptions) {
  return invokeIpc<readonly SnippetDto[]>('clipboard_list_snippets', undefined, options);
}

export function invokeClipboardSaveSnippet(
  request: SaveSnippetRequest,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<SnippetDto, { request: SaveSnippetRequest }>(
    'clipboard_save_snippet',
    { request },
    options,
  );
}

export function invokeClipboardDeleteSnippet(id: string, options?: IpcInvokeOptions) {
  return invokeIpc<void, { id: string }>('clipboard_delete_snippet', { id }, options);
}

export function invokeClipboardRenderAndPasteSnippet(
  snippetId: string,
  vars: Record<string, string>,
  actionMode: PasteActionMode,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<
    PasteDeliveryOutcome,
    { snippetId: string; vars: Record<string, string>; actionMode: PasteActionMode }
  >('clipboard_render_and_paste_snippet', { snippetId, vars, actionMode }, options);
}

export function invokeClipboardListTransforms(options?: IpcInvokeOptions) {
  return invokeIpc<readonly TransformSpecDto[]>('clipboard_list_transforms', undefined, options);
}

export function invokeClipboardExecuteTransform(
  request: TransformExecuteRequest,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<TransformExecuteResponse, { request: TransformExecuteRequest }>(
    'clipboard_execute_transform',
    { request },
    options,
  );
}

export function invokeClipboardConvertImage(
  id: string,
  format: 'png' | 'dataUrl' | 'base64',
  maxWidth?: number,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<string, { id: string; format: string; maxWidth?: number }>(
    'clipboard_convert_image',
    { id, format, maxWidth },
    options,
  );
}

export function invokeClipboardCopyResizedImage(
  id: string,
  maxWidth: number,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<void, { id: string; maxWidth: number }>(
    'clipboard_copy_resized_image',
    { id, maxWidth },
    options,
  );
}

export function invokeClipboardSaveImageWithDialog(
  id: string,
  title?: string,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<string | null, { id: string; title?: string }>(
    'clipboard_save_image_with_dialog',
    { id, title },
    options,
  );
}

export function invokeClipboardOpenFileLocation(path: string, options?: IpcInvokeOptions) {
  return invokeIpc<void, { path: string }>('clipboard_open_file_location', { path }, options);
}

export function invokeClipboardListPasteQueue(options?: IpcInvokeOptions) {
  return invokeIpc<readonly PasteQueueEntryDto[]>('clipboard_list_paste_queue', undefined, options);
}

export function invokeClipboardSetPasteQueue(ids: readonly string[], options?: IpcInvokeOptions) {
  return invokeIpc<readonly PasteQueueEntryDto[], { ids: readonly string[] }>(
    'clipboard_set_paste_queue',
    { ids },
    options,
  );
}

export function invokeClipboardSetPasteQueueTexts(
  texts: readonly string[],
  options?: IpcInvokeOptions,
) {
  return invokeIpc<readonly PasteQueueEntryDto[], { texts: readonly string[] }>(
    'clipboard_set_paste_queue_texts',
    { texts },
    options,
  );
}

export function invokeClipboardAdvancePasteQueue(
  actionMode: PasteActionMode,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<PasteDeliveryOutcome | null, { actionMode: PasteActionMode }>(
    'clipboard_advance_paste_queue',
    { actionMode },
    options,
  );
}

export function invokeClipboardClearPasteQueue(options?: IpcInvokeOptions) {
  return invokeIpc<void>('clipboard_clear_paste_queue', undefined, options);
}

export function invokeClipboardGetStats(options?: IpcInvokeOptions) {
  return invokeIpc<ClipboardStatsDto>('clipboard_get_stats', undefined, options);
}

export function invokeClipboardExportWithDialog(
  request: ExportClipboardRequest,
  title?: string,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<number | null, { request: ExportClipboardRequest; title?: string }>(
    'clipboard_export_with_dialog',
    { request, title },
    options,
  );
}

export function invokeClipboardPickAndPreviewImport(
  passphrase?: string,
  title?: string,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<[string, ImportPreviewResponse] | null, { passphrase?: string; title?: string }>(
    'clipboard_pick_and_preview_import',
    { passphrase, title },
    options,
  );
}

export function invokeClipboardPreviewImport(
  path: string,
  passphrase?: string,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<ImportPreviewResponse, { path: string; passphrase?: string }>(
    'clipboard_preview_import',
    { path, passphrase },
    options,
  );
}

export function invokeClipboardCommitImport(
  request: ImportCommitRequest,
  options?: IpcInvokeOptions,
) {
  return invokeIpc<ImportCommitResponse, { request: ImportCommitRequest }>(
    'clipboard_commit_import',
    { request },
    options,
  );
}

export function invokeClipboardOpenDataDir(options?: IpcInvokeOptions) {
  return invokeIpc<void>('clipboard_open_data_dir', undefined, options);
}
