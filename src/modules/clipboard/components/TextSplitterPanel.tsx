import {
  CheckSquare,
  Clipboard,
  Copy,
  ListOrdered,
  PlusSquare,
  RotateCcw,
  Scissors,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/utils';
import {
  joinSelectedTokens,
  resolveJoinerString,
  splitTextToTokens,
  type JoinerPreset,
  type SplitMode,
} from '../utils/textSplitter';
import { ActionTooltip } from './ActionTooltip';

interface TextSplitterPanelProps {
  readonly text: string;
  readonly compact?: boolean;
  readonly onCopyText: (text: string) => void | Promise<void>;
  readonly onPasteText?: (text: string) => void | Promise<void>;
  readonly onSaveAsNew?: (text: string) => void | Promise<void>;
  readonly onQueueTexts?: (texts: readonly string[]) => void | Promise<void>;
}

const SPLIT_MODES: readonly SplitMode[] = ['smart', 'lines', 'delimiter', 'tokens', 'regex'];

const DELIMITER_PRESETS: readonly { readonly value: string; readonly labelKey?: string }[] = [
  { value: ',' },
  { value: ';' },
  { value: ' ', labelKey: 'splitter.delimiters.space' },
  { value: '|' },
  { value: '/' },
  { value: '&' },
  { value: '=' },
  { value: '、' },
];

export function TextSplitterPanel({
  text,
  compact = false,
  onCopyText,
  onPasteText,
  onSaveAsNew,
  onQueueTexts,
}: TextSplitterPanelProps): ReactElement {
  const { t, i18n } = useTranslation(['clipboard', 'common']);

  const [mode, setMode] = useState<SplitMode>('smart');
  const [delimiter, setDelimiter] = useState(',');
  const [regexPattern, setRegexPattern] = useState('\\s+');
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(true);
  const [ignorePunctuation, setIgnorePunctuation] = useState(true);
  const [filterText, setFilterText] = useState('');
  const [joinerPreset, setJoinerPreset] = useState<JoinerPreset>('space');
  const [customJoiner, setCustomJoiner] = useState(' | ');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(() => new Set());
  const lastClickedIdxRef = useRef<number | null>(null);

  const splitResult = useMemo(
    () =>
      splitTextToTokens(text, {
        mode,
        delimiter,
        regexPattern,
        locale: i18n.language,
        ignoreWhitespace,
        ignorePunctuation,
      }),
    [text, mode, delimiter, regexPattern, i18n.language, ignoreWhitespace, ignorePunctuation],
  );

  const visibleTokens = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) {
      return splitResult.tokens;
    }
    return splitResult.tokens.filter((tk) => tk.text.toLowerCase().includes(q));
  }, [filterText, splitResult.tokens]);

  const joiner = resolveJoinerString(joinerPreset, customJoiner);
  const selectedTexts = useMemo(
    () => splitResult.tokens.filter((tk) => selectedIds.has(tk.id)).map((tk) => tk.text),
    [splitResult.tokens, selectedIds],
  );
  const joinedPreview = useMemo(
    () => joinSelectedTokens(splitResult.tokens, selectedIds, joiner),
    [splitResult.tokens, selectedIds, joiner],
  );

  const resetSelection = (): void => {
    setSelectedIds(new Set());
    lastClickedIdxRef.current = null;
  };

  const handleModeChange = (nextMode: SplitMode): void => {
    setMode(nextMode);
    resetSelection();
  };

  const handleTokenClick = (tokenId: number, visibleIndex: number, shiftKey: boolean): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIdxRef.current !== null) {
        const start = Math.min(lastClickedIdxRef.current, visibleIndex);
        const end = Math.max(lastClickedIdxRef.current, visibleIndex);
        for (let i = start; i <= end; i++) {
          const item = visibleTokens[i];
          if (item) {
            next.add(item.id);
          }
        }
      } else if (next.has(tokenId)) {
        next.delete(tokenId);
      } else {
        next.add(tokenId);
      }
      return next;
    });
    lastClickedIdxRef.current = visibleIndex;
  };

  const handleSelectAllVisible = (): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const tk of visibleTokens) {
        next.add(tk.id);
      }
      return next;
    });
  };

  const handleInvertVisible = (): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const tk of visibleTokens) {
        if (next.has(tk.id)) {
          next.delete(tk.id);
        } else {
          next.add(tk.id);
        }
      }
      return next;
    });
  };

  const hasSelection = selectedTexts.length > 0;

  return (
    <div
      className={cn(
        'flex flex-col',
        compact
          ? 'h-full min-h-0'
          : 'overflow-hidden rounded-lg border border-border/70 bg-card/30',
      )}
    >
      {/* Flat mode tabs — single bottom hairline, zero nested card box */}
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3.5">
        <div className="flex items-center gap-3 overflow-x-auto">
          {SPLIT_MODES.map((m) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => handleModeChange(m)}
                className={cn(
                  'relative shrink-0 py-2 text-xs transition-colors',
                  active
                    ? 'font-medium text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`splitter.modes.${m}`)}
                {active ? (
                  <span
                    className="absolute right-0 bottom-0 left-0 h-[1.5px] rounded-full bg-foreground"
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
        <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
          {t('splitter.tokenCount', { count: visibleTokens.length })}
        </span>
      </div>

      {/* Compact filter + quiet toggle pills (no loud solid-blue checkboxes) */}
      <div className="space-y-2 border-b border-border/60 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-border/60 bg-background/70 px-2 transition-colors focus-within:border-foreground/30">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
            <input
              type="text"
              value={filterText}
              placeholder={t('splitter.filterPlaceholder')}
              onChange={(e) => setFilterText(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-xs leading-none text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
            />
            {filterText ? (
              <button
                type="button"
                aria-label={t('common:actions.clear')}
                onClick={() => setFilterText('')}
                className="rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <ActionTooltip label={t('splitter.ignoreWhitespace')}>
              <button
                type="button"
                onClick={() => {
                  setIgnoreWhitespace((prev) => !prev);
                  resetSelection();
                }}
                className={cn(
                  'h-7 rounded-md px-2 text-[11px] font-medium transition-colors',
                  ignoreWhitespace
                    ? 'bg-foreground/10 text-foreground'
                    : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
                )}
              >
                {t('splitter.ignoreWhitespace')}
              </button>
            </ActionTooltip>
            <ActionTooltip label={t('splitter.ignorePunctuation')}>
              <button
                type="button"
                onClick={() => {
                  setIgnorePunctuation((prev) => !prev);
                  resetSelection();
                }}
                className={cn(
                  'h-7 rounded-md px-2 text-[11px] font-medium transition-colors',
                  ignorePunctuation
                    ? 'bg-foreground/10 text-foreground'
                    : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
                )}
              >
                {t('splitter.ignorePunctuation')}
              </button>
            </ActionTooltip>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 border-l border-border/60 pl-1.5">
            <ActionTooltip label={t('actions.selectAll')}>
              <button
                type="button"
                aria-label={t('actions.selectAll')}
                onClick={handleSelectAllVisible}
                className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </ActionTooltip>
            <ActionTooltip label={t('splitter.invertSelection')}>
              <button
                type="button"
                aria-label={t('splitter.invertSelection')}
                onClick={handleInvertVisible}
                className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </ActionTooltip>
            <ActionTooltip label={t('actions.clearSelection')}>
              <button
                type="button"
                aria-label={t('actions.clearSelection')}
                disabled={!hasSelection}
                onClick={resetSelection}
                className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-35"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </ActionTooltip>
          </div>
        </div>

        {mode === 'delimiter' ? (
          <div className="flex flex-wrap items-center gap-1">
            {DELIMITER_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => {
                  setDelimiter(preset.value);
                  resetSelection();
                }}
                className={cn(
                  'h-6 rounded px-2 font-mono text-[11px] transition-colors',
                  delimiter === preset.value
                    ? 'bg-foreground/12 font-medium text-foreground'
                    : 'bg-foreground/[0.04] text-muted-foreground hover:text-foreground',
                )}
              >
                {preset.labelKey ? t(preset.labelKey as 'moduleTitle') : preset.value}
              </button>
            ))}
            <input
              type="text"
              value={delimiter}
              placeholder={t('splitter.customDelimiterPlaceholder')}
              onChange={(e) => {
                setDelimiter(e.target.value);
                resetSelection();
              }}
              className="h-6 w-24 rounded border border-border/70 bg-background/80 px-2 font-mono text-[11px] text-foreground placeholder:text-muted-foreground/60 focus:border-primary/60 focus:outline-none"
            />
          </div>
        ) : null}

        {mode === 'regex' ? (
          <div className="space-y-1">
            <input
              type="text"
              value={regexPattern}
              placeholder={t('splitter.regexPlaceholder')}
              onChange={(e) => {
                setRegexPattern(e.target.value);
                resetSelection();
              }}
              className="h-7 w-full rounded-md border border-border/70 bg-background/80 px-2.5 font-mono text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary/60 focus:outline-none"
            />
            {splitResult.invalidRegex ? (
              <p className="text-[11px] text-destructive">{t('splitter.invalidRegex')}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Token canvas — sits straight on the surface with generous breathing room */}
      <div
        className={cn(
          'flex flex-wrap content-start gap-1.5 overflow-y-auto px-3.5 py-3',
          compact ? 'min-h-0 flex-1' : 'max-h-80 min-h-[160px]',
        )}
      >
        {splitResult.truncated ? (
          <p className="w-full pb-1 text-[11px] text-amber-600 dark:text-amber-400">
            {t('splitter.truncatedNotice')}
          </p>
        ) : null}
        {visibleTokens.length === 0 ? (
          <p className="m-auto text-xs text-muted-foreground">{t('splitter.empty')}</p>
        ) : (
          visibleTokens.map((token, idx) => {
            const active = selectedIds.has(token.id);
            return (
              <button
                key={token.id}
                type="button"
                title={t('splitter.chipHint')}
                onClick={(e) => handleTokenClick(token.id, idx, e.shiftKey)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  void onCopyText(token.text);
                }}
                className={cn(
                  'max-w-full cursor-pointer break-all rounded-md border px-2.5 py-1 text-left text-[12px] leading-snug transition-colors',
                  active
                    ? 'border-foreground/30 bg-foreground/10 font-medium text-foreground'
                    : 'border-border/60 bg-background/70 text-foreground/85 hover:border-foreground/20 hover:bg-foreground/[0.04]',
                )}
              >
                {token.isWhitespace ? '␣' : token.text}
              </button>
            );
          })
        )}
      </div>

      {/* Single unified bottom action bar — zero duplicate buttons */}
      <div className="space-y-2 border-t border-border/60 bg-background/45 px-3.5 py-2.5">
        {joinedPreview ? (
          <pre className="max-h-16 overflow-auto whitespace-pre-wrap break-words rounded border border-border/60 bg-background/80 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-foreground">
            {joinedPreview}
          </pre>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="tabular-nums">
              {hasSelection
                ? t('splitter.selectedCount', { count: selectedTexts.length })
                : t('splitter.chipHint')}
            </span>
            {hasSelection ? (
              <>
                <span className="opacity-50">·</span>
                <select
                  aria-label={t('splitter.joinerLabel')}
                  value={joinerPreset}
                  onChange={(e) => setJoinerPreset(e.target.value as JoinerPreset)}
                  className="h-6 rounded border border-border/70 bg-background px-1.5 text-[11px] text-foreground focus:border-primary/60 focus:outline-none"
                >
                  <option value="none">{t('splitter.joiners.none')}</option>
                  <option value="space">{t('splitter.joiners.space')}</option>
                  <option value="newline">{t('splitter.joiners.newline')}</option>
                  <option value="comma">{t('splitter.joiners.comma')}</option>
                  <option value="custom">{t('splitter.joiners.custom')}</option>
                </select>
                {joinerPreset === 'custom' ? (
                  <input
                    type="text"
                    value={customJoiner}
                    onChange={(e) => setCustomJoiner(e.target.value)}
                    className="h-6 w-16 rounded border border-border/70 bg-background px-1.5 font-mono text-[11px] text-foreground focus:border-primary/60 focus:outline-none"
                  />
                ) : null}
              </>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {onQueueTexts ? (
              <ActionTooltip label={t('splitter.queueTooltip')}>
                <button
                  type="button"
                  disabled={!hasSelection}
                  onClick={() => void onQueueTexts(selectedTexts)}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-background px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
                >
                  <ListOrdered className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                  <span>{compact ? t('splitter.queueShort') : t('splitter.addToQueue')}</span>
                </button>
              </ActionTooltip>
            ) : null}
            {onSaveAsNew ? (
              <button
                type="button"
                disabled={!joinedPreview}
                onClick={() => void onSaveAsNew(joinedPreview)}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
              >
                <PlusSquare className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                <span>{t('actions.saveAsNew')}</span>
              </button>
            ) : null}
            <button
              type="button"
              disabled={!joinedPreview}
              onClick={() => void onCopyText(joinedPreview)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
            >
              <Copy className="h-3 w-3 opacity-80" aria-hidden="true" />
              <span>{t('actions.copyToClipboard')}</span>
            </button>
            {onPasteText ? (
              <button
                type="button"
                disabled={!joinedPreview}
                onClick={() => void onPasteText(joinedPreview)}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-foreground px-3 text-[11px] font-medium text-background transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-30"
              >
                <Clipboard className="h-3 w-3" aria-hidden="true" />
                <span>{t('quickPaste.pasteShort')}</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
