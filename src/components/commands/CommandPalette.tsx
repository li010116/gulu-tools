import { Clock, Command, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ShortcutLabel } from '@/components/desktop/ShortcutLabel';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogPopup } from '@/components/ui/dialog';
import { SearchInput } from '@/components/ui/input-extras';
import { ScrollArea } from '@/components/ui/scroll-area';
import { translateDynamicKey } from '@/i18n';
import type { CommandAvailability, CommandDescriptor } from '@/shared/commands';
import { formatAcceleratorParts } from '@/shared/shortcuts';
import { cn } from '@/shared/utils/cn';

export interface CommandPaletteEntry {
  readonly target?: { id: string; title: string };
  readonly command: CommandDescriptor;
  readonly availability: CommandAvailability;
  readonly accelerator?: string;
}

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly items: readonly CommandPaletteEntry[];
  readonly recentIds: readonly string[];
  readonly onExecute: (command: CommandDescriptor, targetId?: string) => Promise<void> | void;
}

export function CommandPalette({
  open,
  onOpenChange,
  items,
  recentIds,
  onExecute,
}: CommandPaletteProps): ReactElement {
  const { t } = useTranslation(['desktopIntegration', 'common', 'navigation']);
  const [query, setQuery] = useState('');
  const [targets, setTargets] = useState<CommandPaletteEntry[]>([]);
  const searching = open && !!query.trim();
  useEffect(() => {
    if (!searching) return;
    let active = true;
    void Promise.all(
      items.map(async (entry) => {
        if (
          !entry.availability.enabled ||
          !entry.command.loadTargets ||
          entry.command.requiresConfirmation
        )
          return [];
        const results = await entry.command.loadTargets().catch(() => []);
        return results.map((target) => ({
          command: { ...entry.command, descriptionKey: target.descriptionKey },
          availability: entry.availability,
          target,
        }));
      }),
    ).then((groups) => {
      if (active) setTargets(groups.flat());
    });
    return () => {
      active = false;
    };
  }, [items, searching]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pendingConfirm, setPendingConfirm] = useState<CommandDescriptor | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const timer = window.setTimeout(() => {
      const input = searchContainerRef.current?.querySelector('input');
      input?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const recentOrder = new Map(recentIds.map((id, idx) => [id, idx]));

    const matched = items.filter(({ command }) => {
      if (!trimmed) return true;
      const title = translateDynamicKey(command.titleKey).toLowerCase();
      const desc = command.descriptionKey
        ? translateDynamicKey(command.descriptionKey).toLowerCase()
        : '';
      const cat = t(`desktopIntegration:commands.categories.${command.category}`).toLowerCase();
      const keywords = (command.keywords ?? []).join(' ').toLowerCase();
      return (
        title.includes(trimmed) ||
        desc.includes(trimmed) ||
        cat.includes(trimmed) ||
        keywords.includes(trimmed) ||
        command.id.toLowerCase().includes(trimmed)
      );
    });

    if (!trimmed) {
      return [...matched].sort((a, b) => {
        const aRecent = recentOrder.get(a.command.id);
        const bRecent = recentOrder.get(b.command.id);
        if (aRecent !== undefined && bRecent !== undefined) return aRecent - bRecent;
        if (aRecent !== undefined) return -1;
        if (bRecent !== undefined) return 1;
        if (a.availability.enabled !== b.availability.enabled) {
          return a.availability.enabled ? -1 : 1;
        }
        return 0;
      });
    }

    const hits = targets.filter((item) => item.target?.title.toLowerCase().includes(trimmed));
    return matched.concat(hits.slice(0, 30));
  }, [items, query, recentIds, t, targets]);

  const safeActiveIndex = filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  const handleDialogOpenChange = (nextOpen: boolean): void => {
    if (!nextOpen) {
      setQuery('');
      setTargets([]);
      setActiveIndex(0);
    }
    onOpenChange(nextOpen);
  };

  const triggerEntry = (entry: CommandPaletteEntry): void => {
    if (!entry.availability.enabled) return;
    if (entry.command.requiresConfirmation) {
      setPendingConfirm(entry.command);
      return;
    }
    handleDialogOpenChange(false);
    void onExecute(entry.command, entry.target?.id);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (filtered.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((safeActiveIndex + 1) % filtered.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((safeActiveIndex - 1 + filtered.length) % filtered.length);
    } else if (event.key === 'Enter') {
      const selected = filtered[safeActiveIndex];
      if (selected && selected.availability.enabled) {
        event.preventDefault();
        triggerEntry(selected);
      }
    }
  };

  const recentSet = new Set(recentIds);

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
        <DialogPopup
          aria-label={t('desktopIntegration:palette.title')}
          className="max-w-xl overflow-hidden p-0"
          showCloseButton={false}
          onKeyDown={handleKeyDown}
        >
          <div
            ref={searchContainerRef}
            className="flex items-center gap-2 border-b border-(--dt-border-subtle) px-3 py-2.5"
          >
            <Command aria-hidden="true" className="size-4 shrink-0 text-(--dt-brand-primary)" />
            <SearchInput
              aria-label={t('desktopIntegration:palette.searchPlaceholder')}
              className="flex-1"
              debounceMs={80}
              placeholder={t('desktopIntegration:palette.searchPlaceholder')}
              value={query}
              onSearch={(val) => {
                setQuery(val);
                setActiveIndex(0);
              }}
              onValueChange={(val) => {
                setQuery(val);
                setActiveIndex(0);
              }}
            />
          </div>

          <ScrollArea className="max-h-[360px]">
            <div className="flex flex-col gap-0.5 p-2" role="listbox">
              {filtered.length === 0 ? (
                <div className="px-3 py-8 text-center text-(--dt-font-size-secondary) text-muted-foreground">
                  {t('desktopIntegration:palette.empty')}
                </div>
              ) : (
                filtered.map((entry, idx) => {
                  const selected = idx === safeActiveIndex;
                  const disabled = !entry.availability.enabled;
                  const shortcutParts = formatAcceleratorParts(entry.accelerator);
                  const isRecent = !query.trim() && recentSet.has(entry.command.id);

                  return (
                    <button
                      key={
                        entry.target ? entry.command.id + '/' + entry.target.id : entry.command.id
                      }
                      aria-selected={selected}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors',
                        selected
                          ? 'bg-(--dt-brand-primary)/10 text-foreground'
                          : 'hover:bg-accent/60',
                        disabled && 'opacity-55',
                      )}
                      role="option"
                      type="button"
                      onClick={() => triggerEntry(entry)}
                      onMouseEnter={() => setActiveIndex(idx)}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-(--dt-border-subtle) bg-(--dt-bg-surface) text-muted-foreground">
                          {isRecent ? (
                            <Clock
                              aria-hidden="true"
                              className="size-3.5 text-(--dt-brand-primary)"
                            />
                          ) : (
                            <Play aria-hidden="true" className="size-3" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium text-(--dt-font-size-body)">
                              {entry.target?.title ?? translateDynamicKey(entry.command.titleKey)}
                            </span>
                            <Badge size="sm" variant="outline">
                              {t(
                                `desktopIntegration:commands.categories.${entry.command.category}`,
                              )}
                            </Badge>
                            {!entry.command.implemented && entry.command.reservedForTask ? (
                              <Badge size="sm" variant="secondary">
                                {entry.command.reservedForTask}
                              </Badge>
                            ) : null}
                          </div>
                          {entry.command.descriptionKey ? (
                            <p className="truncate text-(--dt-font-size-caption) text-muted-foreground">
                              {disabled && entry.availability.reasonKey
                                ? translateDynamicKey(entry.availability.reasonKey)
                                : translateDynamicKey(entry.command.descriptionKey)}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {shortcutParts.length > 0 ? <ShortcutLabel keys={shortcutParts} /> : null}
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>

          <div className="flex items-center justify-between border-t border-(--dt-border-subtle) bg-(--dt-bg-subtle)/50 px-3 py-1.5 text-[11px] text-muted-foreground">
            <span>{t('desktopIntegration:palette.navigationHint')}</span>
            <span className="tabular-nums">
              {t('desktopIntegration:palette.resultCount', { count: filtered.length })}
            </span>
          </div>
        </DialogPopup>
      </Dialog>

      <ConfirmDialog
        confirmLabel={t('common:actions.confirm')}
        description={
          pendingConfirm?.confirmDescriptionKey
            ? translateDynamicKey(pendingConfirm.confirmDescriptionKey)
            : undefined
        }
        open={pendingConfirm !== null}
        title={
          pendingConfirm?.confirmTitleKey ? translateDynamicKey(pendingConfirm.confirmTitleKey) : ''
        }
        onConfirm={async () => {
          if (!pendingConfirm) return;
          const cmd = pendingConfirm;
          setPendingConfirm(null);
          onOpenChange(false);
          await onExecute(cmd);
        }}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingConfirm(null);
        }}
      />
    </>
  );
}
