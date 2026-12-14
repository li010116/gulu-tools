'use client';

import { ExternalLink, PanelLeftClose, PanelLeftOpen, Star, StarOff } from 'lucide-react';
import type { KeyboardEvent, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon, type IconStatus } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/shared/utils/cn';
import type { LucideIcon } from 'lucide-react';

export interface SidebarNavGroup {
  readonly id: string;
  readonly label: string;
}

export interface SidebarNavItem {
  readonly id: string;
  readonly group: string;
  readonly path: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly supportsUtilityWindow?: boolean;
  readonly isBusinessModule?: boolean;
  readonly status?: { readonly status: IconStatus; readonly label?: string };
}

export interface AppSidebarProps {
  readonly groups: readonly SidebarNavGroup[];
  readonly items: readonly SidebarNavItem[];
  readonly activeItemId?: string;
  readonly expanded: boolean;
  readonly pinnedIds?: readonly string[];
  readonly nativeBackdropActive?: boolean;
  readonly onSelectItem: (item: SidebarNavItem) => void;
  readonly onOpenInWindow?: (item: SidebarNavItem) => void;
  readonly onTogglePin?: (itemId: string) => void;
  readonly onToggleExpanded: () => void;
  readonly className?: string;
}

/**
 * Desktop left navigation sidebar supporting expanded (icon + label + group headers)
 * and collapsed (compact icon rail + tooltips) modes, keyboard navigation, and context menu actions.
 */
export function AppSidebar({
  groups,
  items,
  activeItemId,
  expanded,
  pinnedIds = [],
  nativeBackdropActive = false,
  onSelectItem,
  onOpenInWindow,
  onTogglePin,
  onToggleExpanded,
  className,
}: AppSidebarProps): ReactElement {
  const { t } = useTranslation('navigation');

  const handleItemKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIdx = -1;
    if (event.key === 'ArrowDown') {
      nextIdx = (currentIndex + 1) % items.length;
    } else if (event.key === 'ArrowUp') {
      nextIdx = (currentIndex - 1 + items.length) % items.length;
    }
    if (nextIdx >= 0) {
      event.preventDefault();
      const targetItem = items[nextIdx];
      if (targetItem) {
        const el = event.currentTarget
          .closest('[data-sidebar-root]')
          ?.querySelector<HTMLButtonElement>(`[data-nav-id="${targetItem.id}"]`);
        el?.focus();
      }
    }
  };

  return (
    <TooltipProvider delay={200}>
      <aside
        aria-label={t('aria.primaryNav')}
        className={cn(
          'flex h-full min-h-0 flex-col border-r border-(--dt-border-default) select-none',
          nativeBackdropActive ? 'bg-transparent' : 'dt-material-mica',
          className,
        )}
        data-sidebar-expanded={expanded ? 'true' : 'false'}
        data-sidebar-root="true"
      >
        <ScrollArea className="min-h-0 flex-1">
          <nav className={cn('space-y-3 py-2', expanded ? 'px-2' : 'px-1.5')}>
            {groups.map((group) => {
              const groupItems = items.filter((item) => item.group === group.id);
              if (groupItems.length === 0) {
                return null;
              }
              return (
                <div className="space-y-0.5" key={group.id}>
                  {expanded ? (
                    <div className="px-2 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                      {group.label}
                    </div>
                  ) : (
                    <div
                      aria-hidden="true"
                      className="mx-auto my-1 h-px w-5 bg-(--dt-border-default)"
                    />
                  )}

                  {groupItems.map((item) => {
                    const globalIndex = items.findIndex((x) => x.id === item.id);
                    const active = item.id === activeItemId;
                    const pinned = pinnedIds.includes(item.id);
                    const ItemIcon = item.icon;

                    const navButton = (
                      <button
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'group relative flex h-(--dt-nav-item-h) w-full cursor-pointer items-center rounded-md text-(--dt-font-size-body) outline-none transition-colors duration-(--dt-duration-fast) focus-visible:ring-2 focus-visible:ring-ring',
                          expanded ? 'gap-2.5 px-2.5 text-left' : 'justify-center px-0',
                          active
                            ? 'bg-(--dt-brand-primary-soft) font-medium text-primary'
                            : 'text-foreground/85 hover:bg-(--dt-surface-hover) hover:text-foreground',
                        )}
                        data-nav-id={item.id}
                        onClick={() => onSelectItem(item)}
                        onKeyDown={(e) => handleItemKeyDown(e, globalIndex)}
                        type="button"
                      >
                        {active ? (
                          <span
                            aria-hidden="true"
                            className="absolute start-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-primary"
                          />
                        ) : null}
                        <ItemIcon
                          aria-hidden="true"
                          className="size-(--dt-nav-icon-size) shrink-0"
                          strokeWidth={active ? 2 : 1.75}
                        />
                        {expanded ? (
                          <>
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                            {item.status ? (
                              <StatusIcon
                                label={item.status.label}
                                size="xs"
                                status={item.status.status}
                              />
                            ) : null}
                          </>
                        ) : null}
                      </button>
                    );

                    const wrappedTrigger = expanded ? (
                      navButton
                    ) : (
                      <Tooltip>
                        <TooltipTrigger render={navButton} />
                        <TooltipPopup side="right">{item.label}</TooltipPopup>
                      </Tooltip>
                    );

                    return (
                      <ContextMenu key={item.id}>
                        <ContextMenuTrigger render={wrappedTrigger} />
                        <ContextMenuPopup>
                          <ContextMenuItem onClick={() => onSelectItem(item)}>
                            {t('sidebar.openInWorkspace')}
                          </ContextMenuItem>
                          {item.supportsUtilityWindow && onOpenInWindow ? (
                            <ContextMenuItem onClick={() => onOpenInWindow(item)}>
                              <ExternalLink className="size-3.5" />
                              {t('sidebar.openInNewWindow')}
                            </ContextMenuItem>
                          ) : null}
                          {item.isBusinessModule && onTogglePin ? (
                            <>
                              <ContextMenuSeparator />
                              <ContextMenuItem onClick={() => onTogglePin(item.id)}>
                                {pinned ? (
                                  <>
                                    <StarOff className="size-3.5" />
                                    {t('sidebar.unpinFavorite')}
                                  </>
                                ) : (
                                  <>
                                    <Star className="size-3.5" />
                                    {t('sidebar.pinFavorite')}
                                  </>
                                )}
                              </ContextMenuItem>
                            </>
                          ) : null}
                        </ContextMenuPopup>
                      </ContextMenu>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </ScrollArea>

        {/* Collapse / Expand Footer */}
        <div
          className={cn(
            'flex shrink-0 items-center border-t border-(--dt-border-subtle) p-1.5',
            expanded ? 'justify-between px-2' : 'justify-center',
          )}
        >
          {expanded ? (
            <span className="truncate text-[11px] text-muted-foreground">
              {t('sidebar.navigationTitle')}
            </span>
          ) : null}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={expanded ? t('sidebar.collapse') : t('sidebar.expand')}
                  onClick={onToggleExpanded}
                  size="icon-xs"
                  type="button"
                  variant="ghost"
                >
                  {expanded ? (
                    <PanelLeftClose className="size-3.5" />
                  ) : (
                    <PanelLeftOpen className="size-3.5" />
                  )}
                </Button>
              }
            />
            <TooltipPopup side="right">
              {expanded ? t('sidebar.collapse') : t('sidebar.expand')}
            </TooltipPopup>
          </Tooltip>
        </div>
      </aside>
    </TooltipProvider>
  );
}
