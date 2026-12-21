import {
  invokeClipboardAdvancePasteQueue,
  invokeClipboardClearAllHistory,
  invokeClipboardClearPasteQueue,
  invokeClipboardCommitImport,
  invokeClipboardConvertImage,
  invokeClipboardCopyResizedImage,
  invokeClipboardCreateManualItem,
  invokeClipboardDeleteCollection,
  invokeClipboardDeleteSnippet,
  invokeClipboardEmptyTrash,
  invokeClipboardEditItemText,
  invokeClipboardExecuteTransform,
  invokeClipboardExportWithDialog,
  invokeClipboardGetItemDetail,
  invokeClipboardGetSettings,
  invokeClipboardGetStats,
  invokeClipboardGetStatus,
  invokeClipboardListCollections,
  invokeClipboardListItems,
  invokeClipboardListPasteQueue,
  invokeClipboardListSnippets,
  invokeClipboardListTags,
  invokeClipboardListTransforms,
  invokeClipboardMergeAndPaste,
  invokeClipboardOpenDataDir,
  invokeClipboardOpenFileLocation,
  invokeClipboardPasteItem,
  invokeClipboardPasteRawText,
  invokeClipboardPermanentDeleteItems,
  invokeClipboardPickAndPreviewImport,
  invokeClipboardPreviewImport,
  invokeClipboardRenderAndPasteSnippet,
  invokeClipboardRestoreItems,
  invokeClipboardSaveCollection,
  invokeClipboardSaveImageWithDialog,
  invokeClipboardSaveSnippet,
  invokeClipboardSetPaused,
  invokeClipboardSetPasteQueue,
  invokeClipboardSetPasteQueueTexts,
  invokeClipboardSoftDeleteItems,
  invokeClipboardUpdateFlags,
  invokeClipboardUpdateSettings,
  invokeClipboardUpdateTagsAndNotes,
  isTauriRuntime,
  type ClipboardItemDetailDto,
  type ClipboardItemSummaryDto,
  type ClipboardListQuery,
  type ClipboardListResponse,
  type ClipboardSettingsDto,
  type ClipboardStatsDto,
  type ClipboardStatusDto,
  type CollectionDto,
  type ExportClipboardRequest,
  type ImportCommitRequest,
  type ImportCommitResponse,
  type ImportPreviewResponse,
  type PasteActionMode,
  type PasteDeliveryOutcome,
  type PasteQueueEntryDto,
  type SaveCollectionRequest,
  type SaveSnippetRequest,
  type SnippetDto,
  type TagDto,
  type TransformExecuteRequest,
  type TransformExecuteResponse,
  type TransformSpecDto,
} from '@/shared/ipc';

export const DEFAULT_CLIPBOARD_SETTINGS: ClipboardSettingsDto = {
  consentAccepted: false,
  historyEnabled: false,
  monitorInTray: true,
  maxItems: 2000,
  maxTotalMb: 512,
  retentionDays: 30,
  autoCleanupEnabled: true,
  dedupePolicy: 'consecutive',
  sensitiveDetectionEnabled: true,
  sensitivePolicy: 'maskPreview',
  sensitiveExpireSeconds: 120,
  honorWindowsPrivacyMarkers: true,
  recordSourceApp: true,
  excludedApps: ['1Password.exe', 'Bitwarden.exe', 'KeePass.exe', 'KeePassXC.exe'],
  quickPastePosition: 'cursorMonitorCenter',
  quickPasteDefaultAction: 'pasteToTarget',
  restoreClipboardAfterPaste: false,
  autoHideQuickPaste: true,
  trashRetentionDays: 7,
  maxTextBytes: 2 * 1024 * 1024,
  maxImageMb: 15,
};

export const DEFAULT_CLIPBOARD_STATUS: ClipboardStatusDto = {
  monitorState: 'disabled',
  consentAccepted: false,
  historyEnabled: false,
  privacyModeUntilMs: null,
  totalItems: 0,
  activeItems: 0,
  favoriteItems: 0,
  pinnedItems: 0,
  trashItems: 0,
  snippetCount: 0,
  lastSequenceNumber: 0,
  lastCapturedAtMs: null,
  lastExcludedReason: null,
  lastError: null,
  queueCount: 0,
  hasPreviousClipboard: false,
  targetProcessName: null,
};

export const clipboardService = {
  isDesktopRuntime(): boolean {
    return isTauriRuntime();
  },

  async getStatus(): Promise<ClipboardStatusDto> {
    if (!isTauriRuntime()) {
      return DEFAULT_CLIPBOARD_STATUS;
    }
    return invokeClipboardGetStatus();
  },

  async getSettings(): Promise<ClipboardSettingsDto> {
    if (!isTauriRuntime()) {
      return DEFAULT_CLIPBOARD_SETTINGS;
    }
    return invokeClipboardGetSettings();
  },

  async updateSettings(settings: ClipboardSettingsDto): Promise<ClipboardSettingsDto> {
    if (!isTauriRuntime()) {
      return settings;
    }
    return invokeClipboardUpdateSettings(settings);
  },

  async setPaused(paused: boolean, privacyMinutes?: number): Promise<ClipboardStatusDto> {
    if (!isTauriRuntime()) {
      return {
        ...DEFAULT_CLIPBOARD_STATUS,
        monitorState: paused ? 'paused' : 'disabled',
      };
    }
    return invokeClipboardSetPaused(paused, privacyMinutes);
  },

  async listItems(query: ClipboardListQuery): Promise<ClipboardListResponse> {
    if (!isTauriRuntime()) {
      return { items: [], totalMatched: 0, hasMore: false };
    }
    return invokeClipboardListItems(query);
  },

  async getItemDetail(id: string, revealSensitive = false): Promise<ClipboardItemDetailDto | null> {
    if (!isTauriRuntime()) {
      return null;
    }
    return invokeClipboardGetItemDetail(id, revealSensitive);
  },

  createManualItem(text: string): Promise<ClipboardItemSummaryDto> {
    return invokeClipboardCreateManualItem(text);
  },

  async pasteItem(
    id: string,
    actionMode: PasteActionMode,
    restorePreviousOverride?: boolean,
  ): Promise<PasteDeliveryOutcome> {
    return invokeClipboardPasteItem(id, actionMode, restorePreviousOverride);
  },

  async pasteRawText(text: string, actionMode: PasteActionMode): Promise<PasteDeliveryOutcome> {
    return invokeClipboardPasteRawText(text, actionMode);
  },

  async mergeAndPaste(
    ids: readonly string[],
    separator: string,
    actionMode: PasteActionMode,
  ): Promise<PasteDeliveryOutcome> {
    return invokeClipboardMergeAndPaste(ids, separator, actionMode);
  },

  updateFlags(payload: {
    ids: readonly string[];
    isFavorite?: boolean;
    isPinned?: boolean;
    updateCollection?: boolean;
    collectionId?: string | null;
  }): Promise<void> {
    return invokeClipboardUpdateFlags(payload);
  },

  updateTagsAndNotes(
    id: string,
    tags?: readonly string[],
    notes?: string,
  ): Promise<ClipboardItemDetailDto> {
    return invokeClipboardUpdateTagsAndNotes(id, tags, notes);
  },

  editItemText(
    id: string | null,
    newText: string,
    saveAsNew: boolean,
  ): Promise<ClipboardItemSummaryDto> {
    return invokeClipboardEditItemText(id, newText, saveAsNew);
  },

  softDeleteItems(ids: readonly string[]): Promise<void> {
    return invokeClipboardSoftDeleteItems(ids);
  },

  restoreItems(ids: readonly string[]): Promise<void> {
    return invokeClipboardRestoreItems(ids);
  },

  permanentDeleteItems(ids: readonly string[]): Promise<void> {
    return invokeClipboardPermanentDeleteItems(ids);
  },

  emptyTrash(): Promise<number> {
    return invokeClipboardEmptyTrash();
  },

  clearAllHistory(keepFavoritesAndCollections: boolean): Promise<number> {
    return invokeClipboardClearAllHistory(keepFavoritesAndCollections);
  },

  async listCollections(): Promise<readonly CollectionDto[]> {
    if (!isTauriRuntime()) {
      return [];
    }
    return invokeClipboardListCollections();
  },

  saveCollection(request: SaveCollectionRequest): Promise<CollectionDto> {
    return invokeClipboardSaveCollection(request);
  },

  deleteCollection(id: string, deleteItems: boolean): Promise<void> {
    return invokeClipboardDeleteCollection(id, deleteItems);
  },

  async listTags(): Promise<readonly TagDto[]> {
    if (!isTauriRuntime()) {
      return [];
    }
    return invokeClipboardListTags();
  },

  async listSnippets(): Promise<readonly SnippetDto[]> {
    if (!isTauriRuntime()) {
      return [];
    }
    return invokeClipboardListSnippets();
  },

  saveSnippet(request: SaveSnippetRequest): Promise<SnippetDto> {
    return invokeClipboardSaveSnippet(request);
  },

  deleteSnippet(id: string): Promise<void> {
    return invokeClipboardDeleteSnippet(id);
  },

  renderAndPasteSnippet(
    snippetId: string,
    vars: Record<string, string>,
    actionMode: PasteActionMode,
  ): Promise<PasteDeliveryOutcome> {
    return invokeClipboardRenderAndPasteSnippet(snippetId, vars, actionMode);
  },

  async listTransforms(): Promise<readonly TransformSpecDto[]> {
    if (!isTauriRuntime()) {
      return [];
    }
    return invokeClipboardListTransforms();
  },

  executeTransform(request: TransformExecuteRequest): Promise<TransformExecuteResponse> {
    return invokeClipboardExecuteTransform(request);
  },

  convertImage(
    id: string,
    format: 'png' | 'dataUrl' | 'base64',
    maxWidth?: number,
  ): Promise<string> {
    return invokeClipboardConvertImage(id, format, maxWidth);
  },

  copyResizedImage(id: string, maxWidth: number): Promise<void> {
    return invokeClipboardCopyResizedImage(id, maxWidth);
  },

  saveImageWithDialog(id: string, title?: string): Promise<string | null> {
    return invokeClipboardSaveImageWithDialog(id, title);
  },

  openFileLocation(path: string): Promise<void> {
    return invokeClipboardOpenFileLocation(path);
  },

  async listPasteQueue(): Promise<readonly PasteQueueEntryDto[]> {
    if (!isTauriRuntime()) {
      return [];
    }
    return invokeClipboardListPasteQueue();
  },

  setPasteQueue(ids: readonly string[]): Promise<readonly PasteQueueEntryDto[]> {
    return invokeClipboardSetPasteQueue(ids);
  },

  setPasteQueueTexts(texts: readonly string[]): Promise<readonly PasteQueueEntryDto[]> {
    return invokeClipboardSetPasteQueueTexts(texts);
  },

  advancePasteQueue(actionMode: PasteActionMode): Promise<PasteDeliveryOutcome | null> {
    return invokeClipboardAdvancePasteQueue(actionMode);
  },

  clearPasteQueue(): Promise<void> {
    return invokeClipboardClearPasteQueue();
  },

  async getStats(): Promise<ClipboardStatsDto | null> {
    if (!isTauriRuntime()) {
      return null;
    }
    return invokeClipboardGetStats();
  },

  exportWithDialog(request: ExportClipboardRequest, title?: string): Promise<number | null> {
    return invokeClipboardExportWithDialog(request, title);
  },

  pickAndPreviewImport(
    passphrase?: string,
    title?: string,
  ): Promise<[string, ImportPreviewResponse] | null> {
    return invokeClipboardPickAndPreviewImport(passphrase, title);
  },

  previewImport(path: string, passphrase?: string): Promise<ImportPreviewResponse> {
    return invokeClipboardPreviewImport(path, passphrase);
  },

  commitImport(request: ImportCommitRequest): Promise<ImportCommitResponse> {
    return invokeClipboardCommitImport(request);
  },

  openDataDir(): Promise<void> {
    return invokeClipboardOpenDataDir();
  },
};
