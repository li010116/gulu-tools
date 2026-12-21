import { create } from 'zustand';
import type {
  ClipboardChangedEventDto,
  ClipboardItemDetailDto,
  ClipboardItemSummaryDto,
  ClipboardScope,
  ClipboardSettingsDto,
  ClipboardStatsDto,
  ClipboardStatusDto,
  CollectionDto,
  ContentKind,
  PasteActionMode,
  PasteDeliveryOutcome,
  PasteQueueEntryDto,
  SaveCollectionRequest,
  SaveSnippetRequest,
  SnippetDto,
  TagDto,
  TransformSpecDto,
} from '@/shared/ipc';
import {
  clipboardService,
  DEFAULT_CLIPBOARD_SETTINGS,
  DEFAULT_CLIPBOARD_STATUS,
} from '../services/clipboardService';
import type {
  ClipboardInspectorTab,
  ClipboardViewMode,
  ClipboardWorkspaceSection,
} from '../types/clipboardTypes';

const PAGE_SIZE = 200;

let itemsRequestSeq = 0;
let detailRequestSeq = 0;

interface ClipboardStoreState {
  readonly initialized: boolean;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly detailLoading: boolean;
  readonly busy: boolean;
  readonly errorKey: string | null;

  readonly status: ClipboardStatusDto;
  readonly settings: ClipboardSettingsDto;
  readonly items: readonly ClipboardItemSummaryDto[];
  readonly totalMatched: number;
  readonly hasMore: boolean;
  readonly sourceApps: readonly string[];

  readonly activeSection: ClipboardWorkspaceSection;
  readonly selectedCollectionId: string | null;
  readonly searchQuery: string;
  readonly contentKindFilter: ContentKind | 'all';
  readonly sourceAppFilter: string | 'all';
  readonly tagFilter: string | 'all';
  readonly dateRangeFilter: 'today' | 'week' | 'month' | 'all';
  readonly viewMode: ClipboardViewMode;

  readonly selectedId: string | null;
  readonly selectedIds: readonly string[];
  readonly selectedDetail: ClipboardItemDetailDto | null;
  readonly revealSensitive: boolean;
  readonly inspectorTab: ClipboardInspectorTab;

  readonly collections: readonly CollectionDto[];
  readonly tags: readonly TagDto[];
  readonly snippets: readonly SnippetDto[];
  readonly pasteQueue: readonly PasteQueueEntryDto[];
  readonly transforms: readonly TransformSpecDto[];
  readonly stats: ClipboardStatsDto | null;

  initialize: () => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshItems: (options?: { forceDetailRefresh?: boolean }) => Promise<void>;
  loadMoreItems: () => Promise<void>;
  refreshSidebarMeta: () => Promise<void>;
  refreshStats: () => Promise<void>;
  handleChangedEvent: (event: ClipboardChangedEventDto) => Promise<void>;
  applyExternalStatus: (status: ClipboardStatusDto) => void;

  setActiveSection: (section: ClipboardWorkspaceSection, collectionId?: string | null) => void;
  setSearchQuery: (search: string) => void;
  setContentKindFilter: (kind: ContentKind | 'all') => void;
  setSourceAppFilter: (app: string | 'all') => void;
  setTagFilter: (tag: string | 'all') => void;
  setDateRangeFilter: (range: 'today' | 'week' | 'month' | 'all') => void;
  setViewMode: (mode: ClipboardViewMode) => void;
  setInspectorTab: (tab: ClipboardInspectorTab) => void;

  selectItem: (id: string | null) => Promise<void>;
  toggleRevealSensitive: () => Promise<void>;
  toggleMultiSelect: (id: string) => void;
  selectAllVisible: () => void;
  clearMultiSelection: () => void;

  acceptConsentAndEnable: () => Promise<void>;
  updateSettings: (next: ClipboardSettingsDto) => Promise<ClipboardSettingsDto>;
  setPaused: (paused: boolean, privacyMinutes?: number) => Promise<void>;

  createManualEntry: (text: string) => Promise<void>;
  pasteItem: (
    id: string,
    mode: PasteActionMode,
    restoreOverride?: boolean,
  ) => Promise<PasteDeliveryOutcome>;
  pasteRawText: (text: string, mode: PasteActionMode) => Promise<PasteDeliveryOutcome>;
  mergeAndPasteSelected: (
    separator: string,
    mode: PasteActionMode,
  ) => Promise<PasteDeliveryOutcome>;

  toggleFavorite: (ids: readonly string[], next: boolean) => Promise<void>;
  togglePinned: (ids: readonly string[], next: boolean) => Promise<void>;
  assignCollection: (ids: readonly string[], collectionId: string | null) => Promise<void>;
  updateTagsAndNotes: (id: string, tags?: readonly string[], notes?: string) => Promise<void>;
  editItemText: (id: string | null, newText: string, saveAsNew: boolean) => Promise<void>;

  softDelete: (ids: readonly string[]) => Promise<void>;
  restoreItems: (ids: readonly string[]) => Promise<void>;
  permanentDelete: (ids: readonly string[]) => Promise<void>;
  emptyTrash: () => Promise<number>;
  clearAllHistory: (keepProtected: boolean) => Promise<number>;

  saveCollection: (req: SaveCollectionRequest) => Promise<void>;
  deleteCollection: (id: string, deleteItems: boolean) => Promise<void>;
  saveSnippet: (req: SaveSnippetRequest) => Promise<void>;
  deleteSnippet: (id: string) => Promise<void>;
  renderAndPasteSnippet: (
    snippetId: string,
    vars: Record<string, string>,
    mode: PasteActionMode,
  ) => Promise<PasteDeliveryOutcome>;

  setPasteQueueFromSelection: (ids: readonly string[]) => Promise<void>;
  setPasteQueueFromTexts: (texts: readonly string[]) => Promise<void>;
  advancePasteQueue: (mode: PasteActionMode) => Promise<PasteDeliveryOutcome | null>;
  clearPasteQueue: () => Promise<void>;
}

function resolveScope(section: ClipboardWorkspaceSection): ClipboardScope {
  if (section === 'snippets' || section === 'stats') {
    return 'all';
  }
  return section;
}

function collectSourceApps(
  items: readonly ClipboardItemSummaryDto[],
  existing: readonly string[],
): readonly string[] {
  const seen = new Set<string>(existing);
  for (const item of items) {
    if (item.sourceAppName) {
      seen.add(item.sourceAppName);
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export const useClipboardStore = create<ClipboardStoreState>((set, get) => ({
  initialized: false,
  loading: false,
  loadingMore: false,
  detailLoading: false,
  busy: false,
  errorKey: null,

  status: DEFAULT_CLIPBOARD_STATUS,
  settings: DEFAULT_CLIPBOARD_SETTINGS,
  items: [],
  totalMatched: 0,
  hasMore: false,
  sourceApps: [],

  activeSection: 'all',
  selectedCollectionId: null,
  searchQuery: '',
  contentKindFilter: 'all',
  sourceAppFilter: 'all',
  tagFilter: 'all',
  dateRangeFilter: 'all',
  viewMode: 'list',

  selectedId: null,
  selectedIds: [],
  selectedDetail: null,
  revealSensitive: false,
  inspectorTab: 'preview',

  collections: [],
  tags: [],
  snippets: [],
  pasteQueue: [],
  transforms: [],
  stats: null,

  async initialize() {
    if (get().initialized) {
      await get().refreshAll();
      return;
    }
    set({ loading: true, errorKey: null });
    try {
      const [status, settings, transforms] = await Promise.all([
        clipboardService.getStatus(),
        clipboardService.getSettings(),
        clipboardService.listTransforms(),
      ]);
      set({
        initialized: true,
        status,
        settings,
        transforms,
      });
      await Promise.all([get().refreshItems(), get().refreshSidebarMeta()]);
    } catch {
      set({ errorKey: 'errors:codes.INTERNAL_ERROR' });
    } finally {
      set({ loading: false });
    }
  },

  async refreshAll() {
    const [status, settings] = await Promise.all([
      clipboardService.getStatus(),
      clipboardService.getSettings(),
    ]);
    set({ status, settings });
    await Promise.all([get().refreshItems(), get().refreshSidebarMeta()]);
    if (get().activeSection === 'stats') {
      await get().refreshStats();
    }
  },

  async refreshItems(options) {
    const reqId = ++itemsRequestSeq;
    const state = get();
    set({ loading: true, errorKey: null });
    try {
      const scope = resolveScope(state.activeSection);
      const res = await clipboardService.listItems({
        scope,
        collectionId:
          state.activeSection === 'collection' && state.selectedCollectionId
            ? state.selectedCollectionId
            : undefined,
        search: state.searchQuery.trim() || undefined,
        contentKind: state.contentKindFilter === 'all' ? undefined : state.contentKindFilter,
        sourceApp: state.sourceAppFilter === 'all' ? undefined : state.sourceAppFilter,
        tag: state.tagFilter === 'all' ? undefined : state.tagFilter,
        dateRange: state.dateRangeFilter,
        limit: PAGE_SIZE,
        offset: 0,
        pinnedFirst: true,
      });

      if (reqId !== itemsRequestSeq) {
        return;
      }

      const currentSel = get().selectedId;
      const stillExists = currentSel && res.items.some((i) => i.id === currentSel);
      const nextSelectedId = stillExists ? currentSel : (res.items[0]?.id ?? null);
      const visibleIds = new Set(res.items.map((i) => i.id));
      const prunedMultiSel = get().selectedIds.filter((id) => visibleIds.has(id));
      const prevDetail = get().selectedDetail;
      const shouldFetchDetail =
        Boolean(nextSelectedId) &&
        (options?.forceDetailRefresh || prevDetail?.summary.id !== nextSelectedId || !stillExists);

      set({
        items: res.items,
        totalMatched: res.totalMatched,
        hasMore: res.hasMore,
        sourceApps: collectSourceApps(res.items, get().sourceApps),
        selectedId: nextSelectedId,
        selectedIds: prunedMultiSel,
        ...(nextSelectedId ? {} : { selectedDetail: null }),
      });

      if (nextSelectedId && shouldFetchDetail) {
        const dReqId = ++detailRequestSeq;
        set({ detailLoading: true });
        try {
          const detail = await clipboardService.getItemDetail(
            nextSelectedId,
            get().revealSensitive,
          );
          if (dReqId === detailRequestSeq && get().selectedId === nextSelectedId) {
            set({ selectedDetail: detail });
          }
        } finally {
          if (dReqId === detailRequestSeq) {
            set({ detailLoading: false });
          }
        }
      }
    } catch {
      if (reqId === itemsRequestSeq) {
        set({ errorKey: 'errors:codes.INTERNAL_ERROR' });
      }
    } finally {
      if (reqId === itemsRequestSeq) {
        set({ loading: false });
      }
    }
  },

  async loadMoreItems() {
    const state = get();
    if (state.loading || state.loadingMore || !state.hasMore) {
      return;
    }
    const reqId = itemsRequestSeq;
    set({ loadingMore: true });
    try {
      const scope = resolveScope(state.activeSection);
      const res = await clipboardService.listItems({
        scope,
        collectionId:
          state.activeSection === 'collection' && state.selectedCollectionId
            ? state.selectedCollectionId
            : undefined,
        search: state.searchQuery.trim() || undefined,
        contentKind: state.contentKindFilter === 'all' ? undefined : state.contentKindFilter,
        sourceApp: state.sourceAppFilter === 'all' ? undefined : state.sourceAppFilter,
        tag: state.tagFilter === 'all' ? undefined : state.tagFilter,
        dateRange: state.dateRangeFilter,
        limit: PAGE_SIZE,
        offset: state.items.length,
        pinnedFirst: true,
      });

      if (reqId !== itemsRequestSeq) {
        return;
      }

      const existingIds = new Set(get().items.map((i) => i.id));
      const appended = res.items.filter((i) => !existingIds.has(i.id));
      const merged = [...get().items, ...appended];
      set({
        items: merged,
        totalMatched: res.totalMatched,
        hasMore: res.hasMore,
        sourceApps: collectSourceApps(appended, get().sourceApps),
      });
    } catch {
      set({ errorKey: 'errors:codes.INTERNAL_ERROR' });
    } finally {
      set({ loadingMore: false });
    }
  },

  async refreshSidebarMeta() {
    const [collections, tags, snippets, pasteQueue] = await Promise.all([
      clipboardService.listCollections(),
      clipboardService.listTags(),
      clipboardService.listSnippets(),
      clipboardService.listPasteQueue(),
    ]);
    set({ collections, tags, snippets, pasteQueue });
  },

  async refreshStats() {
    const stats = await clipboardService.getStats();
    set({ stats });
  },

  async handleChangedEvent(event) {
    // Always apply the pushed status snapshot immediately without an extra IPC round-trip.
    set({ status: event.status });

    const { reason, itemId } = event;
    if (
      reason === 'paused' ||
      reason === 'resumed' ||
      reason === 'privacyExpired' ||
      reason === 'status' ||
      reason === 'excluded'
    ) {
      return;
    }

    if (reason === 'settingsUpdated') {
      const settings = await clipboardService.getSettings();
      set({ settings });
      return;
    }

    if (
      reason === 'snippetsUpdated' ||
      reason === 'collectionsUpdated' ||
      reason === 'queueUpdated' ||
      reason === 'queueCleared' ||
      reason === 'queueAdvanced'
    ) {
      await get().refreshSidebarMeta();
      if (reason === 'collectionsUpdated' && get().activeSection === 'collection') {
        await get().refreshItems();
      }
      return;
    }

    const active = get().activeSection;
    const tasks: Promise<void>[] = [];
    if (active === 'stats') {
      tasks.push(get().refreshStats());
    } else if (active !== 'snippets') {
      const forceDetail =
        reason === 'edited' ||
        reason === 'updated' ||
        (Boolean(itemId) && itemId === get().selectedId);
      tasks.push(get().refreshItems({ forceDetailRefresh: forceDetail }));
    }
    if (
      reason === 'updated' ||
      reason === 'deleted' ||
      reason === 'purged' ||
      reason === 'trashEmptied' ||
      reason === 'cleared' ||
      reason === 'imported' ||
      reason === 'restored' ||
      reason === 'maintenance'
    ) {
      tasks.push(get().refreshSidebarMeta());
    }
    await Promise.all(tasks);
  },

  applyExternalStatus(status) {
    set({ status });
  },

  setActiveSection(section, collectionId = null) {
    set({
      activeSection: section,
      selectedCollectionId: collectionId,
      selectedIds: [],
    });
    if (section === 'stats') {
      void get().refreshStats();
    } else if (section !== 'snippets') {
      void get().refreshItems();
    }
  },

  setSearchQuery(search) {
    set({ searchQuery: search });
    void get().refreshItems();
  },

  setContentKindFilter(kind) {
    set({ contentKindFilter: kind });
    void get().refreshItems();
  },

  setSourceAppFilter(app) {
    set({ sourceAppFilter: app });
    void get().refreshItems();
  },

  setTagFilter(tag) {
    set({ tagFilter: tag });
    void get().refreshItems();
  },

  setDateRangeFilter(range) {
    set({ dateRangeFilter: range });
    void get().refreshItems();
  },

  setViewMode(mode) {
    set({ viewMode: mode });
  },

  setInspectorTab(tab) {
    set({ inspectorTab: tab });
  },

  async selectItem(id) {
    const dReqId = ++detailRequestSeq;
    set({ selectedId: id, revealSensitive: false, detailLoading: Boolean(id) });
    if (!id) {
      set({ selectedDetail: null, detailLoading: false });
      return;
    }
    try {
      const detail = await clipboardService.getItemDetail(id, false);
      if (dReqId === detailRequestSeq && get().selectedId === id) {
        set({ selectedDetail: detail });
      }
    } catch {
      if (dReqId === detailRequestSeq) {
        set({ errorKey: 'errors:codes.INTERNAL_ERROR' });
      }
    } finally {
      if (dReqId === detailRequestSeq) {
        set({ detailLoading: false });
      }
    }
  },

  async toggleRevealSensitive() {
    const id = get().selectedId;
    if (!id) {
      return;
    }
    const dReqId = ++detailRequestSeq;
    const nextReveal = !get().revealSensitive;
    set({ revealSensitive: nextReveal, detailLoading: true });
    try {
      const detail = await clipboardService.getItemDetail(id, nextReveal);
      if (dReqId === detailRequestSeq && get().selectedId === id) {
        set({ selectedDetail: detail });
      }
    } finally {
      if (dReqId === detailRequestSeq) {
        set({ detailLoading: false });
      }
    }
  },

  toggleMultiSelect(id) {
    const prev = get().selectedIds;
    if (prev.includes(id)) {
      set({ selectedIds: prev.filter((x) => x !== id) });
    } else {
      set({ selectedIds: [...prev, id] });
    }
  },

  selectAllVisible() {
    set({ selectedIds: get().items.map((i) => i.id) });
  },

  clearMultiSelection() {
    set({ selectedIds: [] });
  },

  async acceptConsentAndEnable() {
    const next: ClipboardSettingsDto = {
      ...get().settings,
      consentAccepted: true,
      historyEnabled: true,
    };
    await get().updateSettings(next);
  },

  async updateSettings(next) {
    set({ busy: true });
    try {
      const saved = await clipboardService.updateSettings(next);
      const status = await clipboardService.getStatus();
      set({ settings: saved, status });
      return saved;
    } finally {
      set({ busy: false });
    }
  },

  async setPaused(paused, privacyMinutes) {
    const status = await clipboardService.setPaused(paused, privacyMinutes);
    set({ status });
  },

  async createManualEntry(text) {
    set({ busy: true });
    try {
      const item = await clipboardService.createManualItem(text);
      set({ selectedId: item.id });
      await get().refreshAll();
    } finally {
      set({ busy: false });
    }
  },

  async pasteItem(id, mode, restoreOverride) {
    const outcome = await clipboardService.pasteItem(id, mode, restoreOverride);
    await get().refreshItems();
    return outcome;
  },

  async pasteRawText(text, mode) {
    return clipboardService.pasteRawText(text, mode);
  },

  async mergeAndPasteSelected(separator, mode) {
    const ids = get().selectedIds;
    return clipboardService.mergeAndPaste(ids, separator, mode);
  },

  async toggleFavorite(ids, next) {
    await clipboardService.updateFlags({ ids, isFavorite: next });
    await get().refreshAll();
  },

  async togglePinned(ids, next) {
    await clipboardService.updateFlags({ ids, isPinned: next });
    await get().refreshAll();
  },

  async assignCollection(ids, collectionId) {
    await clipboardService.updateFlags({
      ids,
      updateCollection: true,
      collectionId,
    });
    await get().refreshAll();
  },

  async updateTagsAndNotes(id, tags, notes) {
    const detail = await clipboardService.updateTagsAndNotes(id, tags, notes);
    set({ selectedDetail: detail });
    await Promise.all([get().refreshItems(), get().refreshSidebarMeta()]);
  },

  async editItemText(id, newText, saveAsNew) {
    set({ busy: true });
    try {
      const updated = await clipboardService.editItemText(id, newText, saveAsNew);
      set({ selectedId: updated.id });
      await get().refreshAll();
    } finally {
      set({ busy: false });
    }
  },

  async softDelete(ids) {
    await clipboardService.softDeleteItems(ids);
    set({ selectedIds: [] });
    await get().refreshAll();
  },

  async restoreItems(ids) {
    await clipboardService.restoreItems(ids);
    set({ selectedIds: [] });
    await get().refreshAll();
  },

  async permanentDelete(ids) {
    await clipboardService.permanentDeleteItems(ids);
    set({ selectedIds: [] });
    await get().refreshAll();
  },

  async emptyTrash() {
    const removed = await clipboardService.emptyTrash();
    await get().refreshAll();
    return removed;
  },

  async clearAllHistory(keepProtected) {
    const removed = await clipboardService.clearAllHistory(keepProtected);
    await get().refreshAll();
    return removed;
  },

  async saveCollection(req) {
    await clipboardService.saveCollection(req);
    await get().refreshSidebarMeta();
  },

  async deleteCollection(id, deleteItems) {
    await clipboardService.deleteCollection(id, deleteItems);
    if (get().selectedCollectionId === id) {
      set({ activeSection: 'all', selectedCollectionId: null });
    }
    await get().refreshAll();
  },

  async saveSnippet(req) {
    await clipboardService.saveSnippet(req);
    await get().refreshSidebarMeta();
  },

  async deleteSnippet(id) {
    await clipboardService.deleteSnippet(id);
    await get().refreshSidebarMeta();
  },

  async renderAndPasteSnippet(snippetId, vars, mode) {
    const out = await clipboardService.renderAndPasteSnippet(snippetId, vars, mode);
    await get().refreshSidebarMeta();
    return out;
  },

  async setPasteQueueFromSelection(ids) {
    const pasteQueue = await clipboardService.setPasteQueue(ids);
    set({ pasteQueue });
  },

  async setPasteQueueFromTexts(texts) {
    const pasteQueue = await clipboardService.setPasteQueueTexts(texts);
    set({ pasteQueue });
  },

  async advancePasteQueue(mode) {
    const out = await clipboardService.advancePasteQueue(mode);
    await get().refreshSidebarMeta();
    return out;
  },

  async clearPasteQueue() {
    await clipboardService.clearPasteQueue();
    set({ pasteQueue: [] });
  },
}));
