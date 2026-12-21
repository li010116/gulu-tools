import {
  Check,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Hash,
  Lock,
  Pin,
  Save,
  Star,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, KeyValueList } from '@/components/data-display';
import { CodeEditor, ConfigDiffViewer } from '@/components/editors';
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
import { Textarea } from '@/components/ui/textarea';
import { toastManager } from '@/components/ui/toast';
import { formatDateTime, formatFileSize } from '@/i18n/formatters';
import type { ClipboardItemDetailDto, CollectionDto, TransformSpecDto } from '@/shared/ipc';
import { cn } from '@/shared/utils';
import { clipboardService } from '../services/clipboardService';
import {
  extractSafeColorValue,
  getContentKindDotColor,
  getSensitiveKindLabelKey,
  isEditableTextItem,
  isSafeHttpUrl,
  mapContentKindToMonacoLanguage,
  sanitizeHtmlForStaticPreview,
  type ClipboardInspectorTab,
} from '../types/clipboardTypes';
import { ActionTooltip } from './ActionTooltip';
import { TextSplitterPanel } from './TextSplitterPanel';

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
  readonly onPasteSplitText: (text: string) => Promise<void>;
  readonly onQueueSplitTexts: (texts: readonly string[]) => Promise<void>;
}

export function ClipboardInspector(props: ClipboardInspectorProps): ReactElement {
  const { t } = useTranslation(['clipboard', 'common']);
  if (!props.detail) {
    return (
      <div className="flex flex-1 items-center justify-center border-l border-[var(--cb-hairline)] bg-[var(--cb-s1)] p-6">
        <EmptyState
          icon={<Clipboard className="h-7 w-7 text-muted-foreground/70" aria-hidden="true" />}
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

export function ClipboardInspectorBody({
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
  onPasteSplitText,
  onQueueSplitTexts,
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
  const metaSavedTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(metaSavedTimerRef.current), []);

  const activeTransformSpec = useMemo(
    () => transforms.find((x) => x.id === selectedTransformId),
    [selectedTransformId, transforms],
  );

  const { summary } = detail;
  const editable = isEditableTextItem(summary);
  const maskedLocked = summary.isSensitive && !revealSensitive;
  const effectiveTab: ClipboardInspectorTab =
    (!editable || maskedLocked) &&
    (activeTab === 'edit' || activeTab === 'diff' || activeTab === 'split')
      ? 'preview'
      : activeTab;
  const safeColor = summary.contentKind === 'color' ? extractSafeColorValue(originalText) : null;
  const safeUrl = summary.contentKind === 'url' && isSafeHttpUrl(originalText);
  const dotColor = getContentKindDotColor(summary);

  const availableTabs: readonly { id: ClipboardInspectorTab; label: string }[] = [
    { id: 'preview', label: t('inspector.tabs.preview') },
    ...(editable && !maskedLocked
      ? [
          { id: 'edit' as const, label: t('inspector.tabs.edit') },
          { id: 'diff' as const, label: t('inspector.tabs.diff') },
          { id: 'split' as const, label: t('inspector.tabs.split') },
        ]
      : []),
    { id: 'formats', label: t('inspector.tabs.formats') },
    { id: 'meta', label: t('inspector.tabs.meta') },
  ];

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
    try {
      await onUpdateTagsAndNotes(summary.id, parsedTags, notesText);
      setMetaSaved(true);
      window.clearTimeout(metaSavedTimerRef.current);
      metaSavedTimerRef.current = window.setTimeout(() => setMetaSaved(false), 1800);
    } catch {
      toastManager.add({ type: 'error', title: t('errors.writeClipboardFailed') });
    }
  };

  const handleCopyResizedImage = async (maxWidth: number): Promise<void> => {
    try {
      await clipboardService.copyResizedImage(summary.id, maxWidth);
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
      className="flex min-w-0 flex-1 flex-col border-l border-[var(--cb-hairline)] bg-[var(--cb-s1)]"
      data-testid="clipboard-inspector"
    >
      <div className="shrink-0 space-y-2.5 px-4 pb-2 pt-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: dotColor }}
              aria-hidden="true"
            />
            <span className="font-medium text-foreground">{t(`kinds.${summary.contentKind}`)}</span>
            {summary.sourceAppName ? (
              <>
                <span className="text-muted-foreground" aria-hidden="true">
                  ·
                </span>
                <span className="truncate text-muted-foreground">{summary.sourceAppName}</span>
              </>
            ) : null}
          </div>
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {t('inspector.charLineStats', {
              chars: summary.charCount,
              lines: summary.lineCount,
              bytes: formatFileSize(summary.byteLen, i18n.language),
            })}
          </span>
        </div>

        <div className="dt-scrollbar-none flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {availableTabs.map((tab) => {
            const active = effectiveTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  'inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  active ? 'dt-linear-pill-active' : 'dt-linear-pill-idle',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {summary.isSensitive ? (
        <div className="mx-4 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>{t('sensitive.bannerTitle')}:</strong>{' '}
              {t('sensitive.bannerDesc', {
                kind: t(getSensitiveKindLabelKey(summary.sensitiveKind)),
              })}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleRevealSensitive}
            className="dt-linear-pill-idle inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-foreground"
          >
            {revealSensitive ? (
              <>
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                {t('actions.hideSensitive')}
              </>
            ) : (
              <>
                <Eye className="h-3 w-3" aria-hidden="true" />
                {t('actions.revealSensitive')}
              </>
            )}
          </button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden">
        <ScrollArea className="h-full px-4 pb-4 pt-1">
          {effectiveTab === 'preview' ? (
            <div className="space-y-3.5">
              {maskedLocked ? (
                <div className="rounded-xl bg-[var(--cb-s2)] p-8 text-center shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
                  <Lock className="mx-auto mb-2 h-5 w-5 text-amber-500" aria-hidden="true" />
                  <p className="font-mono text-xs text-foreground">{summary.previewText}</p>
                </div>
              ) : null}

              {!maskedLocked && safeColor ? (
                <div className="flex items-center gap-4 rounded-xl bg-[var(--cb-s2)] p-4 shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
                  <div
                    className="h-12 w-12 rounded-xl shadow-[inset_0_0_0_1px_var(--cb-hairline)]"
                    style={{ backgroundColor: safeColor }}
                  />
                  <div className="font-mono text-sm font-semibold text-foreground">{safeColor}</div>
                </div>
              ) : null}

              {!maskedLocked && detail.imageDataUrl ? (
                <div className="relative overflow-hidden rounded-xl bg-[var(--cb-s2)] shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
                  <div className="pointer-events-none absolute right-2.5 top-2.5 z-10">
                    <div className="dt-material-acrylic pointer-events-auto flex items-center gap-1 rounded-full px-1.5 py-1 shadow-sm">
                      <span className="px-1.5 text-[10.5px] text-muted-foreground tabular-nums">
                        {summary.imageWidth}×{summary.imageHeight}
                      </span>
                      <span className="h-3 w-px bg-[var(--cb-hairline)]" aria-hidden="true" />
                      <ActionTooltip label={t('inspector.zoomOut')}>
                        <button
                          type="button"
                          aria-label={t('inspector.zoomOut')}
                          onClick={() => setImageZoom((z) => Math.max(0.25, z - 0.25))}
                          className="flex h-6 w-6 items-center justify-center rounded-full text-foreground/80 hover:bg-[var(--cb-s3)] hover:text-foreground"
                        >
                          <ZoomOut className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </ActionTooltip>
                      <span className="min-w-[34px] text-center text-[10.5px] text-foreground tabular-nums">
                        {Math.round(imageZoom * 100)}%
                      </span>
                      <ActionTooltip label={t('inspector.zoomIn')}>
                        <button
                          type="button"
                          aria-label={t('inspector.zoomIn')}
                          onClick={() => setImageZoom((z) => Math.min(3, z + 0.25))}
                          className="flex h-6 w-6 items-center justify-center rounded-full text-foreground/80 hover:bg-[var(--cb-s3)] hover:text-foreground"
                        >
                          <ZoomIn className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </ActionTooltip>
                      <span className="h-3 w-px bg-[var(--cb-hairline)]" aria-hidden="true" />
                      <ActionTooltip label={t('actions.saveImage')}>
                        <button
                          type="button"
                          aria-label={t('actions.saveImage')}
                          onClick={() => void handleSaveImage()}
                          className="flex h-6 w-6 items-center justify-center rounded-full text-foreground/80 hover:bg-[var(--cb-s3)] hover:text-foreground"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </ActionTooltip>
                      <button
                        type="button"
                        onClick={() => void handleCopyImageBase64()}
                        className="inline-flex h-6 items-center rounded-full px-2 text-[10.5px] text-foreground/85 hover:bg-[var(--cb-s3)] hover:text-foreground"
                      >
                        Base64
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyResizedImage(800)}
                        className="inline-flex h-6 items-center rounded-full px-2 text-[10.5px] text-foreground/85 hover:bg-[var(--cb-s3)] hover:text-foreground"
                      >
                        800px
                      </button>
                    </div>
                  </div>
                  <div className="flex max-h-[440px] min-h-[180px] overflow-auto px-5 pb-5 pt-14">
                    <img
                      src={detail.imageDataUrl}
                      alt={summary.previewText}
                      style={{ width: `${Math.round(imageZoom * 100)}%` }}
                      className="m-auto max-w-none rounded-lg transition-[width]"
                    />
                  </div>
                </div>
              ) : null}

              {!maskedLocked && detail.files.length > 0 ? (
                <div className="space-y-2 rounded-xl bg-[var(--cb-s2)] p-3 shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11.5px] font-medium text-muted-foreground">
                      {t('scopes.files')} · {detail.files.length}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void clipboardService
                          .pasteRawText(detail.files.map((f) => f.path).join('\n'), 'copyOnly')
                          .then(() =>
                            toastManager.add({
                              type: 'success',
                              title: t('actions.copyPaths'),
                            }),
                          )
                          .catch(() =>
                            toastManager.add({
                              type: 'error',
                              title: t('errors.writeClipboardFailed'),
                            }),
                          )
                      }
                      className="dt-linear-pill-idle inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px]"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      {t('actions.copyPaths')}
                    </button>
                  </div>
                  <div className="space-y-1">
                    {detail.files.map((f) => (
                      <div
                        key={f.path}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-[var(--cb-s3-hover)]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-foreground">{f.name}</p>
                          <p className="truncate font-mono text-[11px] text-muted-foreground">
                            {f.path}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={cn(
                              'text-[11px] tabular-nums',
                              f.exists ? 'text-muted-foreground' : 'text-rose-500',
                            )}
                          >
                            {f.exists
                              ? f.sizeBytes != null
                                ? formatFileSize(f.sizeBytes, i18n.language)
                                : t('inspector.fileStatusAvailable')
                              : t('inspector.fileStatusMissing')}
                          </span>
                          {f.exists ? (
                            <ActionTooltip label={t('actions.openFileLocation')}>
                              <button
                                type="button"
                                aria-label={t('actions.openFileLocation')}
                                onClick={() =>
                                  void clipboardService.openFileLocation(f.path).catch(() => {
                                    toastManager.add({
                                      type: 'error',
                                      title: t('inspector.fileStatusMissing'),
                                    });
                                  })
                                }
                                className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--cb-s3)] hover:text-foreground"
                              >
                                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </ActionTooltip>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {!maskedLocked && detail.htmlFragment ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-muted-foreground">
                    {t('inspector.htmlSafeNotice')}
                  </p>
                  <iframe
                    title={t('inspector.tabs.preview')}
                    sandbox=""
                    srcDoc={`<!doctype html><html><body style="font-family:system-ui,sans-serif;font-size:13px;margin:10px;color:#1e293b;background:#ffffff;">${sanitizeHtmlForStaticPreview(detail.htmlFragment)}</body></html>`}
                    className="h-44 w-full rounded-xl bg-white shadow-[inset_0_0_0_1px_var(--cb-hairline)]"
                  />
                </div>
              ) : null}

              {!maskedLocked && detail.rtfRaw && !detail.plainText ? (
                <p className="text-[11px] text-muted-foreground">{t('inspector.rtfSafeNotice')}</p>
              ) : null}

              {!maskedLocked && originalText ? (
                <div className="space-y-3">
                  <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-[var(--cb-s2)] p-4 font-mono text-xs leading-relaxed text-foreground shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
                    {originalText}
                  </pre>

                  {safeUrl ? (
                    <a
                      href={originalText.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="truncate">{originalText.trim()}</span>
                    </a>
                  ) : null}

                  {transforms.length > 0 ? (
                    <div className="space-y-2.5 rounded-xl bg-[var(--cb-s2)] p-3.5 shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                          <Wand2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          {t('transforms.title')}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Select
                            value={selectedTransformId}
                            onValueChange={(v) => {
                              setSelectedTransformId(v ?? 'case.upper');
                              setTransformOutput(null);
                            }}
                          >
                            <SelectTrigger className="h-7 w-48 rounded-full text-xs">
                              <SelectValue>
                                {activeTransformSpec
                                  ? t(activeTransformSpec.titleKey as 'moduleTitle')
                                  : ''}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectPopup>
                              {transforms.map((spec) => (
                                <SelectItem key={spec.id} value={spec.id}>
                                  <span className="flex items-center justify-between gap-2">
                                    <span>{t(spec.titleKey as 'moduleTitle')}</span>
                                    <span className="text-[10px] text-muted-foreground">
                                      {t(`transforms.categories.${spec.category}` as 'moduleTitle')}
                                    </span>
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectPopup>
                          </Select>
                          <button
                            type="button"
                            onClick={() => void handleRunTransform('preview')}
                            className="dt-linear-pill-idle inline-flex h-7 items-center rounded-full px-2.5 text-[11px] font-medium"
                          >
                            {t('inspector.tabs.preview')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRunTransform('copy')}
                            className="dt-linear-pill-idle inline-flex h-7 items-center rounded-full px-2.5 text-[11px] font-medium"
                          >
                            {t('transforms.applyAndCopy')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRunTransform('save')}
                            className="dt-linear-inv-btn inline-flex h-7 items-center rounded-full px-2.5 text-[11px] font-medium"
                          >
                            {t('transforms.applyAndSave')}
                          </button>
                        </div>
                      </div>

                      {activeTransformSpec?.supportsParams ? (
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            className="h-7 text-xs"
                            placeholder={t('transforms.paramA')}
                            value={paramA}
                            onChange={(e) => setParamA(e.target.value)}
                          />
                          {selectedTransformId === 'lines.findReplace' ? (
                            <Input
                              className="h-7 text-xs"
                              placeholder={t('transforms.paramB')}
                              value={paramB}
                              onChange={(e) => setParamB(e.target.value)}
                            />
                          ) : null}
                        </div>
                      ) : null}

                      {transformOutput !== null ? (
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--cb-s1)] p-2.5 font-mono text-xs text-foreground shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
                          {transformOutput}
                        </pre>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {summary.tags.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                  {summary.tags.map((tg) => (
                    <span
                      key={tg}
                      className="inline-flex items-center gap-0.5 rounded-full bg-[var(--cb-s2)] px-2 py-0.5"
                    >
                      <Hash className="h-2.5 w-2.5 opacity-70" aria-hidden="true" />
                      {tg}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {effectiveTab === 'edit' && editable && !maskedLocked ? (
            <div className="space-y-3">
              <CodeEditor
                value={draftText}
                onChange={setDraftText}
                language={mapContentKindToMonacoLanguage(summary.contentKind)}
                height={320}
                ariaLabel={t('inspector.tabs.edit')}
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void onSaveEditedText(summary.id, draftText, true)}
                  className="dt-linear-pill-idle inline-flex h-7 items-center rounded-full px-3 text-xs font-medium"
                >
                  {t('actions.saveAsNew')}
                </button>
                <button
                  type="button"
                  onClick={() => void onSaveEditedText(summary.id, draftText, false)}
                  className="dt-linear-inv-btn inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.saveChanges')}
                </button>
              </div>
            </div>
          ) : null}

          {effectiveTab === 'diff' && editable && !maskedLocked ? (
            <ConfigDiffViewer
              original={originalText}
              modified={draftText}
              language={mapContentKindToMonacoLanguage(summary.contentKind)}
              height={360}
            />
          ) : null}

          {effectiveTab === 'split' && editable && !maskedLocked ? (
            <TextSplitterPanel
              text={draftText || originalText}
              onCopyText={onCopyTransformedText}
              onPasteText={onPasteSplitText}
              onSaveAsNew={onSaveTransformedAsNew}
              onQueueTexts={onQueueSplitTexts}
            />
          ) : null}

          {effectiveTab === 'formats' ? (
            <div className="rounded-xl bg-[var(--cb-s2)] p-3.5 shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
              <KeyValueList
                items={detail.formats.map((f) => ({
                  key: f.formatName,
                  value: formatFileSize(f.byteLen, i18n.language),
                  mono: true,
                }))}
              />
            </div>
          ) : null}

          {effectiveTab === 'meta' ? (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-[var(--cb-s2)] p-3.5 shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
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
              </div>

              <div className="space-y-2.5 rounded-xl bg-[var(--cb-s2)] p-3.5 shadow-[inset_0_0_0_1px_var(--cb-hairline)]">
                <div className="space-y-1">
                  <Label className="text-[11.5px] text-muted-foreground">
                    {t('inspector.collectionLabel')}
                  </Label>
                  <Select
                    value={summary.collectionId ?? '__none__'}
                    onValueChange={(val) =>
                      onAssignCollection(summary.id, val === '__none__' || !val ? null : val)
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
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
                  <Label className="text-[11.5px] text-muted-foreground">
                    {t('inspector.tagsLabel')}
                  </Label>
                  <Input
                    className="h-8 text-xs"
                    placeholder={t('inspector.tagsPlaceholder')}
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11.5px] text-muted-foreground">
                    {t('inspector.notesLabel')}
                  </Label>
                  <Textarea
                    rows={3}
                    className="text-xs"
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
      </div>

      <footer className="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-[var(--cb-hairline)] bg-[var(--cb-s0)] px-3.5">
        <div className="flex items-center gap-1.5">
          <ActionTooltip label={summary.isPinned ? t('actions.unpin') : t('actions.pin')}>
            <button
              type="button"
              aria-label={summary.isPinned ? t('actions.unpin') : t('actions.pin')}
              onClick={() => onTogglePin(summary.id, !summary.isPinned)}
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                summary.isPinned ? 'dt-linear-inv-btn' : 'dt-linear-pill-idle',
              )}
            >
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </ActionTooltip>
          <ActionTooltip
            label={summary.isFavorite ? t('actions.unfavorite') : t('actions.favorite')}
          >
            <button
              type="button"
              aria-label={summary.isFavorite ? t('actions.unfavorite') : t('actions.favorite')}
              onClick={() => onToggleFavorite(summary.id, !summary.isFavorite)}
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                summary.isFavorite ? 'dt-linear-pill-active text-amber-400' : 'dt-linear-pill-idle',
              )}
            >
              <Star
                className={cn('h-3.5 w-3.5', summary.isFavorite && 'fill-amber-400 text-amber-400')}
                aria-hidden="true"
              />
            </button>
          </ActionTooltip>
          {summary.hasHtml || summary.hasRtf ? (
            <button
              type="button"
              onClick={() => onPaste(summary.id, true)}
              className="dt-linear-pill-idle ml-1 inline-flex h-7 items-center rounded-full px-2.5 text-[11px] font-medium"
            >
              {t('actions.pastePlainText')}
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onCopy(summary.id)}
            className="dt-linear-pill-idle inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium transition-colors"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.copyToClipboard')}
          </button>
          <button
            type="button"
            onClick={() => onPaste(summary.id, false)}
            className="dt-linear-inv-btn inline-flex h-7 items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-medium transition-opacity"
          >
            <Clipboard className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.pasteToTarget')}
          </button>
        </div>
      </footer>
    </section>
  );
}
