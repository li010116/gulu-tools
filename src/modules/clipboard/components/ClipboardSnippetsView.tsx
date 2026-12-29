import { Clipboard, Copy, FileCode2, Pin, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/data-display';
import { CodeEditor } from '@/components/editors';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/input-extras';
import { Label } from '@/components/ui/label';
import { toastManager } from '@/components/ui/toast';
import type { PasteActionMode, SaveSnippetRequest, SnippetDto } from '@/shared/ipc';
import { cn } from '@/shared/utils';

interface ClipboardSnippetsViewProps {
  readonly snippets: readonly SnippetDto[];
  readonly initialSelectedId?: string | null;
  readonly onSaveSnippet: (req: SaveSnippetRequest) => Promise<void>;
  readonly onDeleteSnippet: (id: string) => Promise<void>;
  readonly onUseSnippet: (
    snippetId: string,
    vars: Record<string, string>,
    mode: PasteActionMode,
  ) => Promise<void>;
}

const BUILTIN_VARS = new Set(['date', 'time', 'datetime', 'uuid', 'clipboard']);

export function ClipboardSnippetsView({
  snippets,
  initialSelectedId,
  onSaveSnippet,
  onDeleteSnippet,
  onUseSnippet,
}: ClipboardSnippetsViewProps): ReactElement {
  const { t } = useTranslation(['clipboard', 'common']);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId ?? snippets[0]?.id ?? null,
  );
  const [editOpen, setEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [groupName, setGroupName] = useState('General');
  const [language, setLanguage] = useState('plaintext');
  const [content, setContent] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [isPinned, setIsPinned] = useState(false);

  const [promptSnippet, setPromptSnippet] = useState<SnippetDto | null>(null);
  const [promptVars, setPromptVars] = useState<Record<string, string>>({});
  const [promptMode, setPromptMode] = useState<PasteActionMode>('copyOnly');
  const [searchText, setSearchText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SnippetDto | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredSnippets = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) {
      return snippets;
    }
    return snippets.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.groupName.toLowerCase().includes(q) ||
        s.content.toLowerCase().includes(q) ||
        s.tags.some((tg) => tg.toLowerCase().includes(q)),
    );
  }, [searchText, snippets]);

  const selected = useMemo(
    () => filteredSnippets.find((s) => s.id === selectedId) ?? filteredSnippets[0] ?? null,
    [selectedId, filteredSnippets],
  );

  const openEditor = (snip?: SnippetDto): void => {
    setEditingId(snip?.id);
    setTitle(snip?.title ?? '');
    setGroupName(snip?.groupName ?? 'General');
    setLanguage(snip?.language ?? 'plaintext');
    setContent(snip?.content ?? '');
    setTagsInput(snip?.tags.join(', ') ?? '');
    setIsPinned(snip?.isPinned ?? false);
    setEditOpen(true);
  };

  const handleSave = async (): Promise<void> => {
    if (!title.trim() || !content.trim()) {
      return;
    }
    setSaving(true);
    try {
      await onSaveSnippet({
        id: editingId,
        title: title.trim(),
        groupName: groupName.trim() || 'General',
        language: language.trim() || 'plaintext',
        content,
        tags: tagsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        isPinned,
      });
      setEditOpen(false);
    } catch {
      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
    } finally {
      setSaving(false);
    }
  };

  const triggerUse = async (snip: SnippetDto, mode: PasteActionMode): Promise<void> => {
    const customVars = snip.variables.filter((v) => !BUILTIN_VARS.has(v));
    if (customVars.length > 0) {
      const initial: Record<string, string> = {};
      for (const v of customVars) {
        initial[v] = '';
      }
      setPromptVars(initial);
      setPromptMode(mode);
      setPromptSnippet(snip);
      return;
    }
    try {
      await onUseSnippet(snip.id, {}, mode);
      if (mode === 'copyOnly') {
        toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
      }
    } catch {
      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-[var(--cb-s1)]">
      <div className="flex w-72 shrink-0 flex-col border-r border-[var(--cb-hairline)] bg-[var(--cb-s1)]">
        <div className="space-y-2.5 px-3 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-medium text-muted-foreground">
              {t('snippets.title')}
            </span>
            <button
              type="button"
              onClick={() => openEditor()}
              className="dt-linear-inv-btn inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-opacity"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              {t('actions.createSnippet')}
            </button>
          </div>
          {snippets.length > 0 ? (
            <SearchInput
              placeholder={t('snippets.searchPlaceholder')}
              value={searchText}
              debounceMs={120}
              onValueChange={setSearchText}
              onSearch={setSearchText}
            />
          ) : null}
        </div>

        <div className="flex-1 space-y-0.5 overflow-auto px-2 pb-4">
          {filteredSnippets.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground">
              {t('snippets.empty')}
            </div>
          ) : (
            filteredSnippets.map((snip) => {
              const active = selected?.id === snip.id;
              return (
                <button
                  key={snip.id}
                  type="button"
                  onClick={() => setSelectedId(snip.id)}
                  className={cn(
                    'w-full rounded-lg px-2.5 py-2 text-left transition-colors',
                    active ? 'dt-linear-pill-active' : 'hover:bg-[var(--cb-s3-hover)]',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12.5px] font-medium text-foreground">
                      {snip.title}
                    </span>
                    {snip.isPinned ? (
                      <Pin className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
                    <span className="truncate">{snip.groupName}</span>
                    <span className="tabular-nums">{snip.useCount}×</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col p-4">
        {!selected ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              icon={<FileCode2 className="h-7 w-7 text-muted-foreground/70" aria-hidden="true" />}
              title={t('snippets.empty')}
              description={t('snippets.variablesHint')}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-foreground">{selected.title}</h3>
                <p className="text-[11px] text-muted-foreground">{t('snippets.variablesHint')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void triggerUse(selected, 'copyOnly')}
                  className="dt-linear-inv-btn inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium transition-opacity"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.useSnippet')}
                </button>
                <button
                  type="button"
                  onClick={() => void triggerUse(selected, 'pasteToTarget')}
                  className="dt-linear-pill-idle inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium"
                >
                  <Clipboard className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.pasteToTarget')}
                </button>
                <button
                  type="button"
                  onClick={() => openEditor(selected)}
                  className="dt-linear-pill-idle inline-flex h-7 items-center rounded-full px-3 text-[11.5px] font-medium"
                >
                  {t('actions.edit')}
                </button>
                <button
                  type="button"
                  aria-label={t('actions.deleteForever')}
                  onClick={() => setDeleteTarget(selected)}
                  className="dt-linear-pill-idle inline-flex h-7 w-7 items-center justify-center rounded-full text-rose-500 hover:bg-rose-500/12"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto whitespace-pre-wrap rounded-xl bg-[var(--cb-s2)] p-4 font-mono text-xs leading-relaxed text-foreground shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
              {selected.content}
            </pre>
          </div>
        )}
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingId ? t('snippets.editTitle') : t('actions.createSnippet')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>{t('snippets.titleField')}</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>{t('snippets.groupField')}</Label>
                <Input value={groupName} onChange={(e) => setGroupName(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>{t('inspector.tagsLabel')}</Label>
                <Input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>{t('snippets.languageField')}</Label>
                <Input value={language} onChange={(e) => setLanguage(e.target.value)} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox checked={isPinned} onCheckedChange={(c) => setIsPinned(Boolean(c))} />
              <span>{t('actions.pin')}</span>
            </label>
            <div className="space-y-1">
              <Label>{t('snippets.contentField')}</Label>
              <CodeEditor value={content} onChange={setContent} language="plaintext" height={220} />
              <p className="text-[11px] text-muted-foreground">{t('snippets.variablesHint')}</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              onClick={() => void handleSave()}
              disabled={saving || !title.trim() || !content.trim()}
            >
              {t('actions.saveChanges')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog open={Boolean(promptSnippet)} onOpenChange={(o) => !o && setPromptSnippet(null)}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('snippets.fillVariablesTitle')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {Object.keys(promptVars).map((key) => (
              <div key={key} className="space-y-1">
                <Label>{key}</Label>
                <Input
                  value={promptVars[key] ?? ''}
                  onChange={(e) => setPromptVars((prev) => ({ ...prev, [key]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPromptSnippet(null)}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              onClick={() => {
                if (promptSnippet) {
                  void onUseSnippet(promptSnippet.id, promptVars, promptMode)
                    .then(() => {
                      if (promptMode === 'copyOnly') {
                        toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
                      }
                    })
                    .catch(() => {
                      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
                    });
                  setPromptSnippet(null);
                }
              }}
            >
              {promptMode === 'pasteToTarget'
                ? t('actions.pasteToTarget')
                : t('actions.useSnippet')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <DangerDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={t('snippets.deleteConfirmTitle')}
        description={t('snippets.deleteConfirmDesc', { name: deleteTarget?.title ?? '' })}
        confirmLabel={t('actions.deleteForever')}
        onConfirm={() => {
          if (deleteTarget) {
            void onDeleteSnippet(deleteTarget.id)
              .then(() => setDeleteTarget(null))
              .catch(() => {
                toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
              });
          }
        }}
      />
    </div>
  );
}
