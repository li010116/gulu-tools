import { Copy, FileCode2, Pin, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/data-display';
import { CodeEditor } from '@/components/editors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toastManager } from '@/components/ui/toast';
import type { PasteActionMode, SaveSnippetRequest, SnippetDto } from '@/shared/ipc';
import { cn } from '@/shared/utils';

interface ClipboardSnippetsViewProps {
  readonly snippets: readonly SnippetDto[];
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
  onSaveSnippet,
  onDeleteSnippet,
  onUseSnippet,
}: ClipboardSnippetsViewProps): ReactElement {
  const { t } = useTranslation(['clipboard', 'common']);
  const [selectedId, setSelectedId] = useState<string | null>(snippets[0]?.id ?? null);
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

  const selected = useMemo(
    () => snippets.find((s) => s.id === selectedId) ?? snippets[0] ?? null,
    [selectedId, snippets],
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
  };

  const triggerUse = async (snip: SnippetDto): Promise<void> => {
    const customVars = snip.variables.filter((v) => !BUILTIN_VARS.has(v));
    if (customVars.length > 0) {
      const initial: Record<string, string> = {};
      for (const v of customVars) {
        initial[v] = '';
      }
      setPromptVars(initial);
      setPromptSnippet(snip);
      return;
    }
    await onUseSnippet(snip.id, {}, 'copyOnly');
    toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
  };

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="flex w-72 shrink-0 flex-col border-r border-border bg-card/30">
        <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('snippets.title')}
          </span>
          <Button size="xs" onClick={() => openEditor()}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.createSnippet')}
          </Button>
        </div>

        <div className="flex-1 overflow-auto p-2 space-y-1">
          {snippets.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground">
              {t('snippets.empty')}
            </div>
          ) : (
            snippets.map((snip) => (
              <button
                key={snip.id}
                type="button"
                onClick={() => setSelectedId(snip.id)}
                className={cn(
                  'w-full rounded-md border px-2.5 py-2 text-left transition-colors',
                  selected?.id === snip.id
                    ? 'border-primary bg-primary/10'
                    : 'border-transparent hover:bg-muted/60',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{snip.title}</span>
                  {snip.isPinned ? (
                    <Pin className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                  ) : null}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Badge variant="outline" className="px-1 py-0 text-[10px]">
                    {snip.groupName}
                  </Badge>
                  <span>{snip.useCount}×</span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col p-4">
        {!selected ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              icon={<FileCode2 className="h-8 w-8 text-muted-foreground" aria-hidden="true" />}
              title={t('snippets.empty')}
              description={t('snippets.variablesHint')}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">{selected.title}</h3>
                <p className="text-xs text-muted-foreground">{t('snippets.variablesHint')}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="default" onClick={() => void triggerUse(selected)}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.useSnippet')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => openEditor(selected)}>
                  {t('actions.edit')}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => void onDeleteSnippet(selected.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-4 font-mono text-xs leading-relaxed">
              {selected.content}
            </pre>
          </div>
        )}
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('actions.createSnippet')}</DialogTitle>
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
            <Button onClick={() => void handleSave()} disabled={!title.trim() || !content.trim()}>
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
                  void onUseSnippet(promptSnippet.id, promptVars, 'copyOnly');
                  toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
                  setPromptSnippet(null);
                }
              }}
            >
              {t('actions.useSnippet')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
