import {
  Check,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Lock,
  Pin,
  Save,
  Star,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, KeyValueList } from '@/components/data-display';
import { CodeEditor, ConfigDiffViewer } from '@/components/editors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { toastManager } from '@/components/ui/toast';
import { formatDateTime, formatFileSize } from '@/i18n/formatters';
import type { ClipboardItemDetailDto, CollectionDto, TransformSpecDto } from '@/shared/ipc';
import { clipboardService } from '../services/clipboardService';
import {
  getSensitiveKindLabelKey,
  isEditableTextItem,
  mapContentKindToMonacoLanguage,
  type ClipboardInspectorTab,
} from '../types/clipboardTypes';

interface ClipboardInspectorProps {
  readonly detail: ClipboardItemDetailDto | null;
  readonly loading: boolean;
  readonly activeTab: ClipboardInspectorTab;
  readonly revealSensitive: boolean;
  readonly collections: readonly CollectionDto[];
  readonly transforms: readonly TransformSpecDto[];
  readonly onTabChange: (tab: ClipboardInspectorTab) => void;
  readonly onToggleRevealSensitive: () => void;
  readonly onPaste: (id: string, plainTextOnly?: boolean) => void;
  readonly onCopy: (id: string) => void;
  readonly onTogglePin: (id: string, next: boolean) => void;
  readonly onToggleFavorite: (id: string, next: boolean) => void;
  readonly onAssignCollection: (id: string, collectionId: string | null) => void;
  readonly onUpdateTagsAndNotes: (
    id: string,
    tags: readonly string[],
    notes: string,
  ) => Promise<void>;
  readonly onSaveEditedText: (id: string, text: string, saveAsNew: boolean) => Promise<void>;
  readonly onCopyTransformedText: (text: string) => Promise<void>;
  readonly onSaveTransformedAsNew: (text: string) => Promise<void>;
}

function sanitizeHtmlForStaticPreview(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/\s(src|href)\s*=\s*(['"])\s*(https?:|javascript:|data:)[^'"]*\2/gi, '');
}

export function ClipboardInspector(props: ClipboardInspectorProps): ReactElement {
  const { t } = useTranslation(['clipboard', 'common']);
  if (!props.detail) {
    return (
      <div className="flex flex-1 items-center justify-center border-l border-border bg-card/20 p-6">
        <EmptyState
          icon={<Clipboard className="h-8 w-8 text-muted-foreground" aria-hidden="true" />}
          title={t('moduleTitle')}
          description={props.loading ? t('states.reading') : t('inspector.selectPrompt')}
        />
      </div>
    );
  }
  return (
    <ClipboardInspectorBody
      key={`${props.detail.summary.id}:${String(props.revealSensitive)}`}
      {...props}
      detail={props.detail}
    />
  );
}

interface ClipboardInspectorBodyProps extends Omit<ClipboardInspectorProps, 'detail' | 'loading'> {
  readonly detail: ClipboardItemDetailDto;
}

function ClipboardInspectorBody({
  detail,
  activeTab,
  revealSensitive,
  collections,
  transforms,
  onTabChange,
  onToggleRevealSensitive,
  onPaste,
  onCopy,
  onTogglePin,
  onToggleFavorite,
  onAssignCollection,
  onUpdateTagsAndNotes,
  onSaveEditedText,
  onCopyTransformedText,
  onSaveTransformedAsNew,
}: ClipboardInspectorBodyProps): ReactElement {
  const { t, i18n } = useTranslation(['clipboard', 'common']);

  const originalText = detail.plainText ?? detail.rtfPlainText ?? '';

  const [draftText, setDraftText] = useState(originalText);
  const [tagsText, setTagsText] = useState(detail.summary.tags.join(', '));
  const [notesText, setNotesText] = useState(detail.notes ?? '');
  const [imageZoom, setImageZoom] = useState(1);
  const [selectedTransformId, setSelectedTransformId] = useState<string>('case.upper');
  const [paramA, setParamA] = useState('');
  const [paramB, setParamB] = useState('');
  const [transformOutput, setTransformOutput] = useState<string | null>(null);
  const [metaSaved, setMetaSaved] = useState(false);

  const activeTransformSpec = useMemo(
    () => transforms.find((x) => x.id === selectedTransformId),
    [selectedTransformId, transforms],
  );

  const { summary } = detail;
  const editable = isEditableTextItem(summary);
  const maskedLocked = summary.isSensitive && !revealSensitive;

  const handleRunTransform = async (mode: 'preview' | 'copy' | 'save'): Promise<void> => {
    try {
      const source = draftText || originalText;
      const res = await clipboardService.executeTransform({
        transformId: selectedTransformId,
        input: source,
        paramA: paramA || undefined,
        paramB: paramB || undefined,
      });
      setTransformOutput(res.output);
      if (mode === 'copy') {
        await onCopyTransformedText(res.output);
      } else if (mode === 'save') {
        await onSaveTransformedAsNew(res.output);
      }
    } catch {
      toastManager.add({
        type: 'error',
        title: t('errors.transformFailed'),
      });
    }
  };

  const handleSaveTagsNotes = async (): Promise<void> => {
    const parsedTags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await onUpdateTagsAndNotes(summary.id, parsedTags, notesText);
    setMetaSaved(true);
    window.setTimeout(() => setMetaSaved(false), 1800);
  };

  const handleCopyResizedImage = async (maxWidth?: number): Promise<void> => {
    try {
      await clipboardService.convertImage(summary.id, 'png', maxWidth);
      await clipboardService.pasteItem(summary.id, 'copyOnly');
      toastManager.add({ type: 'success', title: t('actions.copyToClipboard') });
    } catch {
      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
    }
  };

  const handleCopyImageBase64 = async (): Promise<void> => {
    try {
      const b64 = await clipboardService.convertImage(summary.id, 'base64');
      await clipboardService.pasteRawText(b64, 'copyOnly');
      toastManager.add({ type: 'success', title: t('actions.copyImageBase64') });
    } catch {
      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
    }
  };

  const handleSaveImage = async (): Promise<void> => {
    try {
      const saved = await clipboardService.saveImageWithDialog(summary.id, t('actions.saveImage'));
      if (saved) {
        toastManager.add({ type: 'success', title: saved });
      }
    } catch {
      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
    }
  };

  return (
    <section
      className="flex min-w-0 flex-1 flex-col border-l border-border bg-card/20"
      data-testid="clipboard-inspector"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{t(`kinds.${summary.contentKind}`)}</Badge>
          {summary.sourceAppName ? (
            <Badge variant="secondary">{summary.sourceAppName}</Badge>
          ) : null}
          <span className="text-xs text-muted-foreground tabular-nums">
            {t('inspector.charLineStats', {
              chars: summary.charCount,
              lines: summary.lineCount,
              bytes: formatFileSize(summary.byteLen, i18n.language),
            })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="xs" variant="default" onClick={() => onPaste(summary.id, false)}>
            <Clipboard className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.pasteToTarget')}
          </Button>
          <Button size="xs" variant="outline" onClick={() => onCopy(summary.id)}>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.copyToClipboard')}
          </Button>
          {summary.hasHtml || summary.hasRtf ? (
            <Button size="xs" variant="ghost" onClick={() => onPaste(summary.id, true)}>
              {t('actions.pastePlainText')}
            </Button>
          ) : null}
          <Button
            size="xs"
            variant={summary.isPinned ? 'secondary' : 'ghost'}
            onClick={() => onTogglePin(summary.id, !summary.isPinned)}
          >
            <Pin className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="xs"
            variant={summary.isFavorite ? 'secondary' : 'ghost'}
            onClick={() => onToggleFavorite(summary.id, !summary.isFavorite)}
          >
            <Star
              className={
                summary.isFavorite ? 'h-3.5 w-3.5 fill-amber-400 text-amber-500' : 'h-3.5 w-3.5'
              }
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>

      {summary.isSensitive ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/8 px-4 py-2 text-xs">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>{t('sensitive.bannerTitle')}:</strong>{' '}
              {t('sensitive.bannerDesc', {
                kind: t(getSensitiveKindLabelKey(summary.sensitiveKind)),
              })}
            </span>
          </div>
          <Button size="xs" variant="outline" onClick={onToggleRevealSensitive}>
            {revealSensitive ? (
              <>
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                {t('actions.hideSensitive')}
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                {t('actions.revealSensitive')}
              </>
            )}
          </Button>
        </div>
      ) : null}

      <div className="border-b border-border px-4 py-1.5">
        <Tabs value={activeTab} onValueChange={(v) => onTabChange(v as ClipboardInspectorTab)}>
          <TabsList variant="underline">
            <TabsTab value="preview">{t('inspector.tabs.preview')}</TabsTab>
            {editable && !maskedLocked ? (
              <>
                <TabsTab value="edit">{t('inspector.tabs.edit')}</TabsTab>
                <TabsTab value="diff">{t('inspector.tabs.diff')}</TabsTab>
              </>
            ) : null}
            <TabsTab value="formats">{t('inspector.tabs.formats')}</TabsTab>
            <TabsTab value="meta">{t('inspector.tabs.meta')}</TabsTab>
          </TabsList>
        </Tabs>
      </div>

      <ScrollArea className="flex-1 p-4">
        {activeTab === 'preview' ? (
          <div className="space-y-4">
            {maskedLocked ? (
              <div className="rounded-lg border border-dashed border-amber-500/40 bg-muted/40 p-6 text-center">
                <Lock className="mx-auto mb-2 h-6 w-6 text-amber-500" aria-hidden="true" />
                <p className="font-mono text-sm text-foreground">{summary.previewText}</p>
              </div>
            ) : null}

            {!maskedLocked && summary.contentKind === 'color' ? (
              <div className="flex items-center gap-4 rounded-lg border border-border bg-card p-4">
                <div
                  className="h-14 w-14 rounded-lg border border-border shadow-inner"
                  style={{ backgroundColor: originalText.trim() }}
                />
                <div className="font-mono text-base font-semibold">{originalText.trim()}</div>
              </div>
            ) : null}

            {!maskedLocked && detail.imageDataUrl ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {summary.imageWidth} × {summary.imageHeight}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setImageZoom((z) => Math.max(0.25, z - 0.25))}
                    >
                      <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <span className="text-xs tabular-nums">{Math.round(imageZoom * 100)}%</span>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setImageZoom((z) => Math.min(3, z + 0.25))}
                    >
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => void handleSaveImage()}>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('actions.saveImage')}
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void handleCopyImageBase64()}
                    >
                      {t('actions.copyImageBase64')}
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => void handleCopyResizedImage(800)}
                    >
                      {t('actions.copyResizedImage')} (800px)
                    </Button>
                  </div>
                </div>
                <div className="flex max-h-[420px] items-center justify-center overflow-auto rounded-lg border border-border bg-muted/40 p-4">
                  <img
                    src={detail.imageDataUrl}
                    alt={summary.previewText}
                    style={{ transform: `scale(${imageZoom})`, transformOrigin: 'center' }}
                    className="max-w-full rounded transition-transform"
                  />
                </div>
              </div>
            ) : null}

            {!maskedLocked && detail.files.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    {t('scopes.files')} ({detail.files.length})
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      void clipboardService.pasteRawText(
                        detail.files.map((f) => f.path).join('\n'),
                        'copyOnly',
                      )
                    }
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    {t('actions.copyPaths')}
                  </Button>
                </div>
                <div className="divide-y divide-border rounded-lg border border-border bg-card">
                  {detail.files.map((f) => (
                    <div
                      key={f.path}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-foreground">{f.name}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {f.path}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant={f.exists ? 'outline' : 'destructive'}>
                          {f.exists
                            ? f.sizeBytes != null
                              ? formatFileSize(f.sizeBytes, i18n.language)
                              : t('inspector.fileStatusAvailable')
                            : t('inspector.fileStatusMissing')}
                        </Badge>
                        {f.exists ? (
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={t('actions.openFileLocation')}
                            onClick={() => void clipboardService.openFileLocation(f.path)}
                          >
                            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {!maskedLocked && detail.htmlFragment ? (
              <div className="space-y-1.5">
                <p className="text-[11px] text-muted-foreground">{t('inspector.htmlSafeNotice')}</p>
                <iframe
                  title={t('inspector.tabs.preview')}
                  sandbox=""
                  srcDoc={`<!doctype html><html><body style="font-family:system-ui,sans-serif;font-size:13px;margin:10px;color:#1e293b;background:#ffffff;">${sanitizeHtmlForStaticPreview(detail.htmlFragment)}</body></html>`}
                  className="h-44 w-full rounded-lg border border-border bg-white"
                />
              </div>
            ) : null}

            {!maskedLocked && detail.rtfRaw && !detail.plainText ? (
              <p className="text-[11px] text-muted-foreground">{t('inspector.rtfSafeNotice')}</p>
            ) : null}

            {!maskedLocked && originalText ? (
              <div className="space-y-3">
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/30 p-3 font-mono text-xs leading-relaxed text-foreground">
                  {originalText}
                </pre>

                {summary.contentKind === 'url' ? (
                  <div className="flex items-center gap-2">
                    <a
                      href={originalText.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      {originalText.trim()}
                    </a>
                  </div>
                ) : null}

                {transforms.length > 0 ? (
                  <div className="space-y-2 rounded-lg border border-border bg-card/50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                        <Wand2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {t('transforms.title')}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Select
                          value={selectedTransformId}
                          onValueChange={(v) => setSelectedTransformId(v ?? 'case.upper')}
                        >
                          <SelectTrigger className="w-52">
                            <SelectValue>
                              {activeTransformSpec
                                ? t(activeTransformSpec.titleKey as 'moduleTitle')
                                : ''}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectPopup>
                            {transforms.map((spec) => (
                              <SelectItem key={spec.id} value={spec.id}>
                                {t(spec.titleKey as 'moduleTitle')}
                              </SelectItem>
                            ))}
                          </SelectPopup>
                        </Select>
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => void handleRunTransform('preview')}
                        >
                          {t('inspector.tabs.preview')}
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => void handleRunTransform('copy')}
                        >
                          {t('transforms.applyAndCopy')}
                        </Button>
                        <Button
                          size="xs"
                          variant="default"
                          onClick={() => void handleRunTransform('save')}
                        >
                          {t('transforms.applyAndSave')}
                        </Button>
                      </div>
                    </div>

                    {activeTransformSpec?.supportsParams ? (
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          placeholder={t('transforms.paramA')}
                          value={paramA}
                          onChange={(e) => setParamA(e.target.value)}
                        />
                        {selectedTransformId === 'lines.findReplace' ? (
                          <Input
                            placeholder={t('transforms.paramB')}
                            value={paramB}
                            onChange={(e) => setParamB(e.target.value)}
                          />
                        ) : null}
                      </div>
                    ) : null}

                    {transformOutput !== null ? (
                      <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded border border-border bg-background p-2 font-mono text-xs">
                        {transformOutput}
                      </pre>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {activeTab === 'edit' && editable && !maskedLocked ? (
          <div className="space-y-3">
            <CodeEditor
              value={draftText}
              onChange={setDraftText}
              language={mapContentKindToMonacoLanguage(summary.contentKind)}
              height={320}
              ariaLabel={t('inspector.tabs.edit')}
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void onSaveEditedText(summary.id, draftText, true)}
              >
                {t('actions.saveAsNew')}
              </Button>
              <Button
                size="sm"
                variant="default"
                onClick={() => void onSaveEditedText(summary.id, draftText, false)}
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {t('actions.saveChanges')}
              </Button>
            </div>
          </div>
        ) : null}

        {activeTab === 'diff' && editable && !maskedLocked ? (
          <ConfigDiffViewer
            original={originalText}
            modified={draftText}
            language={mapContentKindToMonacoLanguage(summary.contentKind)}
            height={360}
          />
        ) : null}

        {activeTab === 'formats' ? (
          <div className="space-y-3">
            <KeyValueList
              items={detail.formats.map((f) => ({
                key: f.formatName,
                value: formatFileSize(f.byteLen, i18n.language),
                mono: true,
              }))}
            />
          </div>
        ) : null}

        {activeTab === 'meta' ? (
          <div className="space-y-4">
            <KeyValueList
              items={[
                { key: t('inspector.sourceApp'), value: summary.sourceAppName ?? '—' },
                {
                  key: t('inspector.copiedAt'),
                  value: formatDateTime(summary.createdAtMs, i18n.language),
                  mono: true,
                },
                {
                  key: t('inspector.lastUsedAt'),
                  value: formatDateTime(summary.lastUsedAtMs, i18n.language),
                  mono: true,
                },
                {
                  key: t('inspector.copyPasteCount'),
                  value: `${summary.copyCount} / ${summary.pasteCount}`,
                  mono: true,
                },
                { key: 'SHA-256', value: summary.contentHash.slice(0, 16), mono: true },
              ]}
            />

            <div className="space-y-2 rounded-lg border border-border bg-card/50 p-3">
              <div className="space-y-1">
                <Label>{t('inspector.collectionLabel')}</Label>
                <Select
                  value={summary.collectionId ?? '__none__'}
                  onValueChange={(val) =>
                    onAssignCollection(summary.id, val === '__none__' || !val ? null : val)
                  }
                >
                  <SelectTrigger>
                    <SelectValue>
                      {summary.collectionId
                        ? (collections.find((c) => c.id === summary.collectionId)?.name ??
                          t('inspector.noCollection'))
                        : t('inspector.noCollection')}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="__none__">{t('inspector.noCollection')}</SelectItem>
                    {collections.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>

              <div className="space-y-1">
                <Label>{t('inspector.tagsLabel')}</Label>
                <Input
                  placeholder={t('inspector.tagsPlaceholder')}
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label>{t('inspector.notesLabel')}</Label>
                <Textarea
                  rows={3}
                  placeholder={t('inspector.notesPlaceholder')}
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                />
              </div>

              <div className="flex justify-end pt-1">
                <Button size="xs" onClick={() => void handleSaveTagsNotes()}>
                  {metaSaved ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('common:actions.save')}
                    </>
                  ) : (
                    t('actions.saveChanges')
                  )}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </ScrollArea>
    </section>
  );
}
