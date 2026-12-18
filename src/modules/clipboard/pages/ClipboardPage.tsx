import { listen } from '@tauri-apps/api/event';
import { FolderOpen, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { StatusIcon } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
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
import {
  isTauriRuntime,
  type ClipboardChangedEventDto,
  type PasteDeliveryOutcome,
} from '@/shared/ipc';
import { openQuickPasteOverlayWindow } from '../commands/registerClipboardCommands';
import { ClipboardBackupDialogs } from '../components/ClipboardBackupDialogs';
import { ClipboardHistoryList } from '../components/ClipboardHistoryList';
import { ClipboardInspector } from '../components/ClipboardInspector';
import { ClipboardSidebar } from '../components/ClipboardSidebar';
import { ClipboardSnippetsView } from '../components/ClipboardSnippetsView';
import { ClipboardStatsView } from '../components/ClipboardStatsView';
import { ClipboardToolbar } from '../components/ClipboardToolbar';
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
  const activeSection = useClipboardStore((s) => s.activeSection);
  const selectedCollectionId = useClipboardStore((s) => s.selectedCollectionId);
  const searchQuery = useClipboardStore((s) => s.searchQuery);
  const contentKindFilter = useClipboardStore((s) => s.contentKindFilter);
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
  const setActiveSection = useClipboardStore((s) => s.setActiveSection);
  const setSearchQuery = useClipboardStore((s) => s.setSearchQuery);
  const setContentKindFilter = useClipboardStore((s) => s.setContentKindFilter);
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
  const advancePasteQueue = useClipboardStore((s) => s.advancePasteQueue);
  const clearPasteQueue = useClipboardStore((s) => s.clearPasteQueue);

  const [consentDismissed, setConsentDismissed] = useState(false);
  const [newEntryOpen, setNewEntryOpen] = useState(false);
  const [newEntryText, setNewEntryText] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    const sectionParam = searchParams.get('section');
    if (sectionParam === 'snippets' || sectionParam === 'stats' || sectionParam === 'trash') {
      setActiveSection(sectionParam);
    }
  }, [searchParams, setActiveSection]);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    const unlistenPromise = listen<ClipboardChangedEventDto>('clipboard:changed', () => {
      void refreshAll();
    });
    return () => {
      void unlistenPromise.then((u) => u());
    };
  }, [refreshAll]);

  const notifyPasteOutcome = (outcome: PasteDeliveryOutcome): void => {
    if (outcome.outcome === 'pastedToTarget') {
      toastManager.add({
        type: 'success',
        title: t('quickPaste.pastedToast', {
          target: outcome.targetProcessName ?? 'Target',
        }),
      });
    } else {
      toastManager.add({
        type: 'info',
        title: t('quickPaste.copiedFallbackToast'),
      });
    }
  };

  const handlePaste = async (id: string, plainOnly = false): Promise<void> => {
    const out = await pasteItem(id, plainOnly ? 'pastePlainText' : 'pasteToTarget');
    notifyPasteOutcome(out);
  };

  const handleCopy = async (id: string): Promise<void> => {
    await pasteItem(id, 'copyOnly');
    toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
  };

  const statusTone =
    status.monitorState === 'monitoring'
      ? 'connected'
      : status.monitorState === 'paused'
        ? 'warning'
        : status.monitorState === 'error'
          ? 'error'
          : 'idle';

  const isTrashScope = activeSection === 'trash';

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="clipboard-page">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/40 px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight">{t('moduleTitle')}</h1>
            <Badge variant="outline" className="gap-1.5">
              <StatusIcon status={statusTone} size="xs" />
              <span>{t(`states.${status.monitorState}`)}</span>
            </Badge>
            {status.privacyModeUntilMs ? (
              <Badge variant="secondary">{t('states.privacyActive')}</Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">{t('moduleSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!status.consentAccepted || !status.historyEnabled ? (
            <Button
              size="sm"
              variant="default"
              disabled={busy}
              onClick={() => void acceptConsentAndEnable()}
            >
              {t('actions.enableHistory')}
            </Button>
          ) : null}
          {isTauriRuntime() ? (
            <Button size="sm" variant="outline" onClick={() => void clipboardService.openDataDir()}>
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {t('actions.openDataDir')}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => setClearConfirmOpen(true)}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.clearHistory')}
          </Button>
        </div>
      </header>

      {initialized && (!status.consentAccepted || !status.historyEnabled) && !consentDismissed ? (
        <div className="border-b border-border p-4">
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
            snippets={snippets}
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
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <ClipboardToolbar
              searchQuery={searchQuery}
              contentKindFilter={contentKindFilter}
              dateRangeFilter={dateRangeFilter}
              viewMode={viewMode}
              status={status}
              selectedCount={selectedIds.length}
              isTrashScope={isTrashScope}
              queueCount={pasteQueue.length}
              onSearchChange={setSearchQuery}
              onKindChange={setContentKindFilter}
              onDateRangeChange={setDateRangeFilter}
              onViewModeChange={setViewMode}
              onTogglePause={() => {
                const isPaused =
                  status.monitorState === 'paused' || Boolean(status.privacyModeUntilMs);
                void setPaused(!isPaused);
              }}
              onPrivacyPause15={() => void setPaused(true, 15)}
              onOpenQuickPaste={() => void openQuickPasteOverlayWindow()}
              onOpenNewManual={() => setNewEntryOpen(true)}
              onOpenExport={() => setExportOpen(true)}
              onOpenImport={() => setImportOpen(true)}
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

            <div className="flex min-h-0 flex-1 overflow-hidden">
              <div className="flex w-[420px] min-w-[300px] max-w-[52%] flex-col overflow-hidden">
                <ClipboardHistoryList
                  items={items}
                  selectedId={selectedId}
                  selectedIds={selectedIds}
                  viewMode={viewMode}
                  isTrashScope={isTrashScope}
                  onSelect={(id) => void selectItem(id)}
                  onToggleMultiSelect={toggleMultiSelect}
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
              />
            </div>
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
        title={t('actions.clearHistory')}
        description={t('consent.description')}
        confirmLabel={t('actions.clearHistory')}
        onConfirm={() => {
          void clearAllHistory(true).then(() => setClearConfirmOpen(false));
        }}
      />
    </div>
  );
}

export default ClipboardPage;
