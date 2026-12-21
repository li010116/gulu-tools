import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDownToLine,
  Download,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/button-extras';
import { SearchInput } from '@/components/ui/input-extras';
import { Switch } from '@/components/ui/switch';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/i18n/formatters';
import { cn } from '@/shared/utils';
import { LogLevelBadge } from './LogLevelBadge';

export interface LogStreamItem {
  readonly id: string | number;
  readonly tsMs: number;
  readonly level: string;
  readonly source: string;
  readonly tag?: string | null;
  readonly message: string;
  readonly hintLabel?: string | null;
}

export interface LogStreamProps {
  readonly entries: readonly LogStreamItem[];
  readonly emptyTitle?: string;
  readonly emptyDescription?: string;
  readonly searchPlaceholder?: string;
  readonly regexToggleLabel?: string;
  readonly autoScrollLabel?: string;
  readonly clearLabel?: string;
  readonly exportLabel?: string;
  readonly refreshLabel?: string;
  readonly onClear?: () => void;
  readonly onExport?: () => void;
  readonly onRefresh?: () => void;
  readonly height?: number;
  readonly className?: string;
}

const LEVELS = ['all', 'error', 'warn', 'info', 'debug', 'trace'] as const;

export function LogStream({
  entries,
  emptyTitle = 'No logs yet',
  emptyDescription = 'Logs will appear here when processes run.',
  searchPlaceholder = 'Search logs...',
  regexToggleLabel = 'Regex',
  autoScrollLabel = 'Auto-scroll',
  clearLabel = 'Clear',
  exportLabel = 'Export',
  refreshLabel = 'Refresh',
  onClear,
  onExport,
  onRefresh,
  height = 420,
  className,
}: LogStreamProps): ReactElement {
  const { i18n } = useTranslation();
  const locale = i18n.language || 'en-US';
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<(typeof LEVELS)[number]>('all');
  const [useRegex, setUseRegex] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const parentRef = useRef<HTMLDivElement | null>(null);

  const compiledRegex = useMemo(() => {
    if (!useRegex || !query.trim() || query.length > 96) {
      return { regex: null, invalid: false };
    }
    try {
      return { regex: new RegExp(query, 'i'), invalid: false };
    } catch {
      return { regex: null, invalid: true };
    }
  }, [query, useRegex]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (levelFilter !== 'all' && entry.level.toLowerCase() !== levelFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      if (useRegex) {
        if (compiledRegex.invalid) {
          return false;
        }
        return compiledRegex.regex ? compiledRegex.regex.test(entry.message) : true;
      }
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        (entry.tag?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [entries, levelFilter, query, useRegex, compiledRegex]);

  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 28,
    overscan: 12,
    initialRect: { width: 800, height: typeof height === 'number' ? height : 420 },
  });

  useEffect(() => {
    if (autoScroll && filtered.length > 0) {
      virtualizer.scrollToIndex(filtered.length - 1, { align: 'end' });
    }
  }, [autoScroll, filtered.length, virtualizer]);

  const copyPayload = useMemo(
    () =>
      filtered
        .map((e) => `[${formatDateTime(e.tsMs, locale)}] [${e.level.toUpperCase()}] ${e.message}`)
        .join('\n'),
    [filtered, locale],
  );

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-[var(--dt-radius-lg)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-56">
            <SearchInput
              value={query}
              onValueChange={setQuery}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[var(--dt-font-size-xs)] text-[var(--dt-text-secondary)]">
            <Switch checked={useRegex} onCheckedChange={setUseRegex} />
            <span>{regexToggleLabel}</span>
          </label>
          {compiledRegex.invalid ? (
            <Badge variant="error">Invalid regex</Badge>
          ) : null}
          <div className="flex items-center gap-1">
            {LEVELS.map((lvl) => (
              <Button
                key={lvl}
                size="xs"
                variant={levelFilter === lvl ? 'secondary' : 'ghost'}
                onClick={() => setLevelFilter(lvl)}
                className="uppercase"
              >
                {lvl}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="xs"
            variant={autoScroll ? 'secondary' : 'outline'}
            onClick={() => setAutoScroll((v) => !v)}
          >
            {autoScroll ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {autoScrollLabel}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              if (filtered.length > 0) {
                virtualizer.scrollToIndex(filtered.length - 1, { align: 'end' });
              }
            }}
          >
            <ArrowDownToLine className="size-3.5" />
          </Button>
          {onRefresh ? (
            <Button size="xs" variant="outline" onClick={onRefresh} aria-label={refreshLabel}>
              <RefreshCw className="size-3.5" />
            </Button>
          ) : null}
          <CopyButton value={copyPayload} size="sm" />
          {onExport ? (
            <Button size="xs" variant="outline" onClick={onExport}>
              <Download className="size-3.5" />
              {exportLabel}
            </Button>
          ) : null}
          {onClear ? (
            <Button size="xs" variant="ghost" onClick={onClear}>
              <Trash2 className="size-3.5" />
              {clearLabel}
            </Button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ height: `${height}px` }} className="flex items-center justify-center p-4">
          <EmptyState title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <div
          ref={parentRef}
          style={{ height: `${height}px` }}
          className="overflow-auto bg-[var(--dt-bg-surface)] font-mono text-[12px] leading-5"
        >
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualizer.getVirtualItems().map((vRow) => {
              const item = filtered[vRow.index];
              if (!item) {
                return null;
              }
              return (
                <div
                  key={vRow.key}
                  data-index={vRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className="flex items-start gap-2 border-b border-[var(--dt-border-subtle)]/40 px-3 py-1 hover:bg-[var(--dt-bg-subtle)]/70"
                >
                  <span className="shrink-0 tabular-nums text-[11px] text-[var(--dt-text-muted)]">
                    {formatDateTime(item.tsMs, locale, {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                  <span className="shrink-0 pt-0.5">
                    <LogLevelBadge level={item.level} />
                  </span>
                  {item.tag ? (
                    <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                      {item.tag}
                    </Badge>
                  ) : null}
                  <span className="min-w-0 flex-1 break-all text-[var(--dt-text-primary)]">
                    {item.message}
                    {item.hintLabel ? (
                      <Badge variant="warning" className="ml-2 font-sans text-[10px]">
                        {item.hintLabel}
                      </Badge>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
