'use client';

import { ChevronLeft, ChevronRight, Pin, PinOff, Plus, X } from 'lucide-react';
import {
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/shared/utils/cn';

export interface WorkspaceTabItem {
  readonly id: string;
  readonly title: string;
  readonly dirty?: boolean;
  readonly pinned?: boolean;
  readonly closable?: boolean;
}

export interface WorkspaceTabsProps {
  readonly tabs: readonly WorkspaceTabItem[];
  readonly activeTabId: string;
  readonly onSelectTab: (tabId: string) => void;
  readonly onCreateTab?: () => void;
  readonly onCloseTab?: (tabId: string) => void;
  readonly onCloseOtherTabs?: (tabId: string) => void;
  readonly onCloseTabsToRight?: (tabId: string) => void;
  readonly onTogglePinTab?: (tabId: string) => void;
  readonly onReorderTabs?: (fromIndex: number, toIndex: number) => void;
  readonly className?: string;
}

/**
 * Reusable multi-task workspace tab bar for module internals (e.g., API tabs, FRP configs).
 * Supports drag reorder, pinning, unsaved dirty dots, overflow scroll, keyboard navigation, and context menus.
 */
export function WorkspaceTabs({
  tabs,
  activeTabId,
  onSelectTab,
  onCreateTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseTabsToRight,
  onTogglePinTab,
  onReorderTabs,
  className,
}: WorkspaceTabsProps): ReactElement {
  const { t } = useTranslation('navigation');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const scrollTabs = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleDragStart = (event: ReactDragEvent<HTMLDivElement>, index: number) => {
    if (!onReorderTabs) return;
    setDragIndex(index);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>, targetIndex: number) => {
    event.preventDefault();
    if (!onReorderTabs || dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    onReorderTabs(dragIndex, targetIndex);
    setDragIndex(null);
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
    tab: WorkspaceTabItem,
  ) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = tabs[(index + 1) % tabs.length];
      if (next) onSelectTab(next.id);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev = tabs[(index - 1 + tabs.length) % tabs.length];
      if (prev) onSelectTab(prev.id);
    } else if (
      (event.key === 'Delete' || (event.ctrlKey && event.key.toLowerCase() === 'w')) &&
      tab.closable !== false &&
      !tab.pinned &&
      onCloseTab
    ) {
      event.preventDefault();
      onCloseTab(tab.id);
    }
  };

  return (
    <TooltipProvider delay={250}>
      <div
        className={cn(
          'flex h-(--dt-tabs-h) shrink-0 items-center border-b border-(--dt-border-default) bg-(--dt-surface-subtle) px-1.5',
          className,
        )}
      >
        <Button
          aria-label={t('workspaceTabs.scrollLeft')}
          className="shrink-0"
          onClick={() => scrollTabs(-140)}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <ChevronLeft className="size-3.5" />
        </Button>

        <div
          aria-label={t('workspaceTabs.listLabel')}
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          ref={scrollRef}
          role="tablist"
        >
          {tabs.map((tab, index) => {
            const active = tab.id === activeTabId;
            const canClose = tab.closable !== false && !tab.pinned && Boolean(onCloseTab);

            return (
              <ContextMenu key={tab.id}>
                <ContextMenuTrigger
                  render={
                    <div
                      className={cn(
                        'group relative flex h-[calc(var(--dt-tabs-h)-6px)] shrink-0 items-center gap-1.5 rounded-sm border px-2 text-(--dt-font-size-caption) transition-colors duration-(--dt-duration-fast)',
                        active
                          ? 'border-(--dt-border-strong) bg-card font-medium text-foreground shadow-2xs'
                          : 'border-transparent text-muted-foreground hover:bg-(--dt-surface-hover) hover:text-foreground',
                      )}
                      data-workspace-tab={tab.id}
                      draggable={Boolean(onReorderTabs)}
                      onDragOver={(e) => {
                        if (onReorderTabs) e.preventDefault();
                      }}
                      onDragStart={(e) => handleDragStart(e, index)}
                      onDrop={(e) => handleDrop(e, index)}
                    >
                      <button
                        aria-selected={active}
                        className="flex min-w-0 max-w-36 cursor-pointer items-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => onSelectTab(tab.id)}
                        onKeyDown={(e) => handleKeyDown(e, index, tab)}
                        role="tab"
                        tabIndex={active ? 0 : -1}
                        type="button"
                      >
                        {tab.pinned ? (
                          <Pin aria-hidden="true" className="size-3 shrink-0 text-primary" />
                        ) : null}
                        <span className="truncate">{tab.title}</span>
                        {tab.dirty ? (
                          <span
                            aria-label={t('workspaceTabs.unsaved')}
                            className="size-1.5 shrink-0 rounded-full bg-(--dt-status-warning)"
                            title={t('workspaceTabs.unsaved')}
                          />
                        ) : null}
                      </button>

                      {canClose ? (
                        <button
                          aria-label={t('workspaceTabs.closeTab', { title: tab.title })}
                          className="inline-flex size-4 cursor-pointer items-center justify-center rounded-xs text-muted-foreground opacity-70 transition-colors hover:bg-(--dt-surface-pressed) hover:text-foreground hover:opacity-100"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseTab?.(tab.id);
                          }}
                          type="button"
                        >
                          <X className="size-3" />
                        </button>
                      ) : null}
                    </div>
                  }
                />
                <ContextMenuPopup>
                  {onTogglePinTab ? (
                    <ContextMenuItem onClick={() => onTogglePinTab(tab.id)}>
                      {tab.pinned ? (
                        <>
                          <PinOff className="size-3.5" />
                          {t('workspaceTabs.unpin')}
                        </>
                      ) : (
                        <>
                          <Pin className="size-3.5" />
                          {t('workspaceTabs.pin')}
                        </>
                      )}
                    </ContextMenuItem>
                  ) : null}
                  {canClose ? (
                    <ContextMenuItem onClick={() => onCloseTab?.(tab.id)}>
                      {t('workspaceTabs.close')}
                    </ContextMenuItem>
                  ) : null}
                  {onCloseOtherTabs ? (
                    <ContextMenuItem onClick={() => onCloseOtherTabs(tab.id)}>
                      {t('workspaceTabs.closeOthers')}
                    </ContextMenuItem>
                  ) : null}
                  {onCloseTabsToRight && index < tabs.length - 1 ? (
                    <>
                      <ContextMenuSeparator />
                      <ContextMenuItem onClick={() => onCloseTabsToRight(tab.id)}>
                        {t('workspaceTabs.closeRight')}
                      </ContextMenuItem>
                    </>
                  ) : null}
                </ContextMenuPopup>
              </ContextMenu>
            );
          })}
        </div>

        <Button
          aria-label={t('workspaceTabs.scrollRight')}
          className="shrink-0"
          onClick={() => scrollTabs(140)}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <ChevronRight className="size-3.5" />
        </Button>

        {onCreateTab ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={t('workspaceTabs.newTab')}
                  className="ms-0.5 shrink-0"
                  onClick={onCreateTab}
                  size="icon-xs"
                  type="button"
                  variant="ghost"
                >
                  <Plus className="size-3.5" />
                </Button>
              }
            />
            <TooltipPopup>{t('workspaceTabs.newTab')}</TooltipPopup>
          </Tooltip>
        ) : null}
      </div>
    </TooltipProvider>
  );
}
