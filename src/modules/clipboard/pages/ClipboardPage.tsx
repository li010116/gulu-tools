import { listen } from '@tauri-apps/api/event';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { toastManager } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  isTauriRuntime,
  type ClipboardChangedEventDto,
  type PasteDeliveryOutcome,
} from '@/shared/ipc';
import { reportLauncherLocateResult } from '@/shared/ipc/launcher';
import { openQuickPasteOverlayWindow } from '../commands/registerClipboardCommands';
import { ClipboardBackupDialogs } from '../components/ClipboardBackupDialogs';
import { ClipboardHistoryList } from '../components/ClipboardHistoryList';
import { ClipboardInspector } from '../components/ClipboardInspector';
import { ClipboardSidebar } from '../components/ClipboardSidebar';
import { ClipboardSnippetsView } from '../components/ClipboardSnippetsView';
import { ClipboardStatsView } from '../components/ClipboardStatsView';
import { ClipboardFloatingBatchBar, ClipboardToolbar } from '../components/ClipboardToolbar';
import { ConsentOnboardingCard } from '../components/ConsentOnboardingCard';
import { clipboardService } from '../services/clipboardService';
import { useClipboardStore } from '../stores/useClipboardStore';

export function ClipboardPage(): ReactElement {
  const { t } = useTranslation(['clipboard', 'common']);
  const [searchParams] = useSearchParams();

  const initialized = useClipboardStore((s) => s.initialized);
  const busy = useClipboardStore((s) => s.busy);
  const detailLoading = useClipboardStore((s) => s.detailLoading);
  const status = useClipboardStore((s) => s.status);
  const items = useClipboardStore((s) => s.items);
  const totalMatched = useClipboardStore((s) => s.totalMatched);
  const hasMore = useClipboardStore((s) => s.hasMore);
  const loadingMore = useClipboardStore((s) => s.loadingMore);
  const sourceApps = useClipboardStore((s) => s.sourceApps);
  const activeSection = useClipboardStore((s) => s.activeSection);
  const selectedCollectionId = useClipboardStore((s) => s.selectedCollectionId);
  const searchQuery = useClipboardStore((s) => s.searchQuery);
  const contentKindFilter = useClipboardStore((s) => s.contentKindFilter);
  const sourceAppFilter = useClipboardStore((s) => s.sourceAppFilter);
  const tagFilter = useClipboardStore((s) => s.tagFilter);
  const dateRangeFilter = useClipboardStore((s) => s.dateRangeFilter);
  const viewMode = useClipboardStore((s) => s.viewMode);
  const selectedId = useClipboardStore((s) => s.selectedId);
  const selectedIds = useClipboardStore((s) => s.selectedIds);
  const selectedDetail = useClipboardStore((s) => s.selectedDetail);
  const revealSensitive = useClipboardStore((s) => s.revealSensitive);
  const inspectorTab = useClipboardStore((s) => s.inspectorTab);
  const collections = useClipboardStore((s) => s.collections);
  const tags = useClipboardStore((s) => s.tags);
  const snippets = useClipboardStore((s) => s.snippets);
  const pasteQueue = useClipboardStore((s) => s.pasteQueue);
  const transforms = useClipboardStore((s) => s.transforms);
  const stats = useClipboardStore((s) => s.stats);

  const initialize = useClipboardStore((s) => s.initialize);
  const refreshAll = useClipboardStore((s) => s.refreshAll);
  const handleChangedEvent = useClipboardStore((s) => s.handleChangedEvent);
  const loadMoreItems = useClipboardStore((s) => s.loadMoreItems);
  const setActiveSection = useClipboardStore((s) => s.setActiveSection);
  const setSearchQuery = useClipboardStore((s) => s.setSearchQuery);
  const setContentKindFilter = useClipboardStore((s) => s.setContentKindFilter);
  const setSourceAppFilter = useClipboardStore((s) => s.setSourceAppFilter);
  const setTagFilter = useClipboardStore((s) => s.setTagFilter);
  const setDateRangeFilter = useClipboardStore((s) => s.setDateRangeFilter);
  const setViewMode = useClipboardStore((s) => s.setViewMode);
  const setInspectorTab = useClipboardStore((s) => s.setInspectorTab);
  const selectItem = useClipboardStore((s) => s.selectItem);
  const toggleRevealSensitive = useClipboardStore((s) => s.toggleRevealSensitive);
  const toggleMultiSelect = useClipboardStore((s) => s.toggleMultiSelect);
  const selectAllVisible = useClipboardStore((s) => s.selectAllVisible);
  const clearMultiSelection = useClipboardStore((s) => s.clearMultiSelection);
  const acceptConsentAndEnable = useClipboardStore((s) => s.acceptConsentAndEnable);
  const setPaused = useClipboardStore((s) => s.setPaused);
  const createManualEntry = useClipboardStore((s) => s.createManualEntry);
  const pasteItem = useClipboardStore((s) => s.pasteItem);
  const pasteRawText = useClipboardStore((s) => s.pasteRawText);
  const mergeAndPasteSelected = useClipboardStore((s) => s.mergeAndPasteSelected);
  const toggleFavorite = useClipboardStore((s) => s.toggleFavorite);
  const togglePinned = useClipboardStore((s) => s.togglePinned);
  const assignCollection = useClipboardStore((s) => s.assignCollection);
  const updateTagsAndNotes = useClipboardStore((s) => s.updateTagsAndNotes);
  const editItemText = useClipboardStore((s) => s.editItemText);
  const softDelete = useClipboardStore((s) => s.softDelete);
  const restoreItems = useClipboardStore((s) => s.restoreItems);
  const permanentDelete = useClipboardStore((s) => s.permanentDelete);
  const emptyTrash = useClipboardStore((s) => s.emptyTrash);
  const clearAllHistory = useClipboardStore((s) => s.clearAllHistory);
  const saveCollection = useClipboardStore((s) => s.saveCollection);
  const deleteCollection = useClipboardStore((s) => s.deleteCollection);
  const saveSnippet = useClipboardStore((s) => s.saveSnippet);
  const deleteSnippet = useClipboardStore((s) => s.deleteSnippet);
  const renderAndPasteSnippet = useClipboardStore((s) => s.renderAndPasteSnippet);
  const setPasteQueueFromSelection = useClipboardStore((s) => s.setPasteQueueFromSelection);
  const setPasteQueueFromTexts = useClipboardStore((s) => s.setPasteQueueFromTexts);
  const advancePasteQueue = useClipboardStore((s) => s.advancePasteQueue);
  const clearPasteQueue = useClipboardStore((s) => s.clearPasteQueue);

  const [consentDismissed, setConsentDismissed] = useState(false);
  const [newEntryOpen, setNewEntryOpen] = useState(false);
  const [newEntryText, setNewEntryText] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const refreshTimerRef = useRef<number | undefined>(undefined);
  const pendingEventRef = useRef<ClipboardChangedEventDto | null>(null);
  const confirmedLrRef = useRef<string | null>(null);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    const item = searchParams.get('item');
    const sectionParam = searchParams.get('section');
    const lr = searchParams.get('_lr');
    if (
      sectionParam === 'all' ||
      sectionParam === 'favorites' ||
      sectionParam === 'pinned' ||
      sectionParam === 'images' ||
      sectionParam === 'files' ||
      sectionParam === 'snippets' ||
      sectionParam === 'stats' ||
      sectionParam === 'trash'
    ) {
      setActiveSection(sectionParam);
    }
    if (!initialized) return;
    const confirmOnce = (ok: boolean, reason?: 'notFound' | 'revoked') => {
      if (!lr || confirmedLrRef.current === lr) return;
      confirmedLrRef.current = lr;
      reportLauncherLocateResult(lr, ok, reason);
    };
    if (
      lr &&
      (!status.consentAccepted ||
        !status.historyEnabled ||
        Number(status.privacyModeUntilMs) > Date.now())
    ) {
      confirmOnce(false, 'revoked');
      return;
    }
    if (item && sectionParam === 'snippets') {
      const exists = snippets.some((s) => s.id === item);
      confirmOnce(exists, exists ? undefined : 'notFound');
      return;
    }
    if (item && !sectionParam) {
      void selectItem(item).then(() => {
        const detail = useClipboardStore.getState().selectedDetail;
        const ok = Boolean(detail && detail.summary.id === item && !detail.summary.isSensitive);
        confirmOnce(ok, ok ? undefined : 'notFound');
      });
      return;
    }
    confirmOnce(true);
  }, [
    searchParams,
    setActiveSection,
    initialized,
    selectItem,
    snippets,
    status.consentAccepted,
    status.historyEnabled,
    status.privacyModeUntilMs,
  ]);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    const unlistenPromise = listen<ClipboardChangedEventDto>('clipboard:changed', (evt) => {
      pendingEventRef.current = evt.payload;
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = window.setTimeout(() => {
        const latest = pendingEventRef.current;
        pendingEventRef.current = null;
        if (latest) {
          void handleChangedEvent(latest);
        }
      }, 60);
    });
    return () => {
      window.clearTimeout(refreshTimerRef.current);
      void unlistenPromise.then((u) => u());
    };
  }, [handleChangedEvent]);

  const notifyPasteOutcome = useCallback(
    (outcome: PasteDeliveryOutcome): void => {
      if (outcome.outcome === 'pastedToTarget') {
        toastManager.add({
          type: 'success',
          title: t('quickPaste.pastedToast', {
            target: outcome.targetProcessName ?? 'Target',
          }),
        });
      } else if (outcome.outcome === 'permissionOrUipiBlockedCopiedOnly') {
        toastManager.add({
          type: 'warning',
          title: t('quickPaste.uipiBlockedToast'),
        });
      } else if (outcome.outcome === 'targetUnavailableCopiedOnly') {
        toastManager.add({
          type: 'info',
          title: t('quickPaste.targetUnavailableToast'),
        });
      } else {
        toastManager.add({
          type: 'info',
          title: t('quickPaste.copiedFallbackToast'),
        });
      }
    },
    [t],
  );

  const handlePaste = async (id: string, plainOnly = false): Promise<void> => {
    try {
      const out = await pasteItem(id, plainOnly ? 'pastePlainText' : 'pasteToTarget');
      notifyPasteOutcome(out);
    } catch {
      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
    }
  };

  const handleCopy = async (id: string): Promise<void> => {
    try {
      await pasteItem(id, 'copyOnly');
      toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
    } catch {
      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
    }
  };

  const isTrashScope = activeSection === 'trash';
  const showHistoryPane = activeSection !== 'snippets' && activeSection !== 'stats';

  return (
    <TooltipProvider delay={300} closeDelay={0}>
      <div
        className="dt-linear-cb flex h-full min-h-0 flex-col overflow-hidden"
        data-testid="clipboard-page"
      >
        <ClipboardToolbar
          searchQuery={searchQuery}
          contentKindFilter={contentKindFilter}
          sourceAppFilter={sourceAppFilter}
          tagFilter={tagFilter}
          sourceApps={sourceApps}
          tags={tags}
          dateRangeFilter={dateRangeFilter}
          viewMode={viewMode}
          status={status}
          busy={busy}
          showFilterControls={showHistoryPane}
          onSearchChange={setSearchQuery}
          onKindChange={setContentKindFilter}
          onSourceAppChange={setSourceAppFilter}
          onTagChange={setTagFilter}
          onDateRangeChange={setDateRangeFilter}
          onViewModeChange={setViewMode}
          onEnableHistory={() => void acceptConsentAndEnable()}
          onTogglePause={() => {
            const isPaused = status.monitorState === 'paused' || Boolean(status.privacyModeUntilMs);
            void setPaused(!isPaused);
          }}
          onPrivacyPause15={() => void setPaused(true, 15)}
          onOpenQuickPaste={() => void openQuickPasteOverlayWindow()}
          onOpenNewManual={() => setNewEntryOpen(true)}
          onOpenExport={() => setExportOpen(true)}
          onOpenImport={() => setImportOpen(true)}
          onOpenDataDir={() => void clipboardService.openDataDir()}
          onOpenClearHistory={() => setClearConfirmOpen(true)}
        />

        {initialized && (!status.consentAccepted || !status.historyEnabled) && !consentDismissed ? (
          <div className="border-b border-[var(--cb-hairline)] bg-[var(--cb-s0)] p-3.5">
            <ConsentOnboardingCard
              busy={busy}
              onEnable={() => void acceptConsentAndEnable()}
              onKeepDisabled={() => setConsentDismissed(true)}
            />
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <ClipboardSidebar
            activeSection={activeSection}
            selectedCollectionId={selectedCollectionId}
            activeTag={tagFilter}
            status={status}
            collections={collections}
            tags={tags}
            onSelectSection={setActiveSection}
            onSelectTag={setTagFilter}
            onCreateCollection={async (name, description, color) => {
              await saveCollection({ name, description, color });
            }}
            onDeleteCollection={deleteCollection}
          />

          {activeSection === 'snippets' ? (
            <ClipboardSnippetsView
              key={searchParams.get('_lr') ?? searchParams.get('item')}
              snippets={snippets}
              initialSelectedId={
                searchParams.get('section') === 'snippets' ? searchParams.get('item') : null
              }
              onSaveSnippet={saveSnippet}
              onDeleteSnippet={deleteSnippet}
              onUseSnippet={async (snipId, vars, mode) => {
                const out = await renderAndPasteSnippet(snipId, vars, mode);
                notifyPasteOutcome(out);
              }}
            />
          ) : activeSection === 'stats' ? (
            <ClipboardStatsView stats={stats} />
          ) : (
            <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
              <div className="relative flex w-[380px] min-w-[290px] max-w-[48%] flex-col overflow-hidden bg-[var(--cb-s1)]">
                <ClipboardHistoryList
                  items={items}
                  totalMatched={totalMatched}
                  hasMore={hasMore}
                  loadingMore={loadingMore}
                  selectedId={selectedId}
                  selectedIds={selectedIds}
                  contentKindFilter={contentKindFilter}
                  viewMode={viewMode}
                  isTrashScope={isTrashScope}
                  onSelect={(id) => void selectItem(id)}
                  onKindFilterChange={setContentKindFilter}
                  onToggleMultiSelect={toggleMultiSelect}
                  onLoadMore={() => void loadMoreItems()}
                  onPaste={(id) => void handlePaste(id)}
                  onCopy={(id) => void handleCopy(id)}
                  onTogglePin={(id, next) => void togglePinned([id], next)}
                  onToggleFavorite={(id, next) => void toggleFavorite([id], next)}
                  onDelete={(id) => {
                    if (isTrashScope) {
                      void permanentDelete([id]);
                    } else {
                      void softDelete([id]);
                    }
                  }}
                  onRestore={(id) => void restoreItems([id])}
                />

                <ClipboardFloatingBatchBar
                  selectedCount={selectedIds.length}
                  isTrashScope={isTrashScope}
                  queueCount={pasteQueue.length}
                  onSelectAll={selectAllVisible}
                  onClearSelection={clearMultiSelection}
                  onBatchMergePaste={() => {
                    void mergeAndPasteSelected('\n', 'copyOnly').then(notifyPasteOutcome);
                  }}
                  onBatchQueuePaste={() => void setPasteQueueFromSelection(selectedIds)}
                  onBatchDelete={() => {
                    if (isTrashScope) {
                      void permanentDelete(selectedIds);
                    } else {
                      void softDelete(selectedIds);
                    }
                  }}
                  onBatchRestore={() => void restoreItems(selectedIds)}
                  onEmptyTrash={() => void emptyTrash()}
                  onAdvanceQueue={() => {
                    void advancePasteQueue('pasteToTarget').then((out) => {
                      if (out) {
                        notifyPasteOutcome(out);
                      }
                    });
                  }}
                  onClearQueue={() => void clearPasteQueue()}
                />
              </div>

              <ClipboardInspector
                detail={selectedDetail}
                loading={detailLoading}
                activeTab={inspectorTab}
                revealSensitive={revealSensitive}
                collections={collections}
                transforms={transforms}
                onTabChange={setInspectorTab}
                onToggleRevealSensitive={() => void toggleRevealSensitive()}
                onPaste={(id, plain) => void handlePaste(id, plain)}
                onCopy={(id) => void handleCopy(id)}
                onTogglePin={(id, next) => void togglePinned([id], next)}
                onToggleFavorite={(id, next) => void toggleFavorite([id], next)}
                onAssignCollection={(id, cid) => void assignCollection([id], cid)}
                onUpdateTagsAndNotes={updateTagsAndNotes}
                onSaveEditedText={editItemText}
                onCopyTransformedText={async (txt) => {
                  await pasteRawText(txt, 'copyOnly');
                  toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
                }}
                onSaveTransformedAsNew={async (txt) => {
                  await createManualEntry(txt);
                  toastManager.add({ type: 'success', title: t('transforms.applyAndSave') });
                }}
                onPasteSplitText={async (txt) => {
                  const out = await pasteRawText(txt, 'pasteToTarget');
                  notifyPasteOutcome(out);
                }}
                onQueueSplitTexts={async (texts) => {
                  await setPasteQueueFromTexts(texts);
                  toastManager.add({
                    type: 'success',
                    title: t('splitter.queuedToast', { count: texts.length }),
                  });
                }}
              />
            </div>
          )}
        </div>

        <Dialog open={newEntryOpen} onOpenChange={setNewEntryOpen}>
          <DialogPopup className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{t('actions.newManualItem')}</DialogTitle>
            </DialogHeader>
            <div className="py-2">
              <Textarea
                rows={6}
                value={newEntryText}
                onChange={(e) => setNewEntryText(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setNewEntryOpen(false)}>
                {t('common:actions.cancel')}
              </Button>
              <Button
                disabled={!newEntryText.trim()}
                onClick={() => {
                  void createManualEntry(newEntryText).then(() => {
                    setNewEntryText('');
                    setNewEntryOpen(false);
                  });
                }}
              >
                {t('actions.saveChanges')}
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>

        <ClipboardBackupDialogs
          exportOpen={exportOpen}
          importOpen={importOpen}
          onExportOpenChange={setExportOpen}
          onImportOpenChange={setImportOpen}
          onImportCommitted={refreshAll}
        />

        <DangerDialog
          open={clearConfirmOpen}
          onOpenChange={setClearConfirmOpen}
          title={t('clearHistoryDialog.title')}
          description={t('clearHistoryDialog.description')}
          confirmLabel={t('actions.clearHistory')}
          onConfirm={() => {
            void clearAllHistory(true)
              .then(() => setClearConfirmOpen(false))
              .catch(() => {
                toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
              });
          }}
        />
      </div>
    </TooltipProvider>
  );
}

export default ClipboardPage;
