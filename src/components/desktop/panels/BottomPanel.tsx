'use client';

import { ChevronDown, ChevronUp, Terminal, X } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/shared/utils/cn';

export interface BottomPanelTabItem {
  readonly id: string;
  readonly label: string;
}

export interface BottomPanelProps {
  readonly tabs: readonly BottomPanelTabItem[];
  readonly activeTabId: string;
  readonly onSelectTab: (tabId: string) => void;
  readonly collapsed?: boolean;
  readonly onToggleCollapsed?: () => void;
  readonly onClose?: () => void;
  readonly actionsSlot?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
}

/**
 * Reusable bottom workspace panel container for output logs, diagnostics, and task traces.
 */
export function BottomPanel({
  tabs,
  activeTabId,
  onSelectTab,
  collapsed = false,
  onToggleCollapsed,
  onClose,
  actionsSlot,
  children,
  className,
}: BottomPanelProps): ReactElement {
  const { t } = useTranslation('navigation');

  return (
    <section
      aria-label={t('bottomPanel.title')}
      className={cn(
        'flex h-full min-h-0 flex-col border-t border-(--dt-border-default) bg-(--dt-surface-base)',
        className,
      )}
    >
      <div className="flex h-(--dt-tabs-h) shrink-0 items-center justify-between gap-2 border-b border-(--dt-border-subtle) bg-(--dt-surface-subtle) px-3">
        <div className="flex min-w-0 items-center gap-1" role="tablist">
          <Terminal aria-hidden="true" className="me-1.5 size-3.5 shrink-0 text-muted-foreground" />
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <button
                aria-selected={active}
                className={cn(
                  'cursor-pointer rounded-xs px-2 py-0.5 text-(--dt-font-size-caption) outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-card font-medium text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                role="tab"
                type="button"
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {actionsSlot}
          {onToggleCollapsed ? (
            <Button
              aria-label={collapsed ? t('bottomPanel.expand') : t('bottomPanel.collapse')}
              onClick={onToggleCollapsed}
              size="icon-xs"
              type="button"
              variant="ghost"
            >
              {collapsed ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </Button>
          ) : null}
          {onClose ? (
            <Button
              aria-label={t('bottomPanel.close')}
              onClick={onClose}
              size="icon-xs"
              type="button"
              variant="ghost"
            >
              <X className="size-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      {!collapsed ? (
        <ScrollArea className="min-h-0 flex-1">
          <div className="p-(--dt-space-panel)">{children}</div>
        </ScrollArea>
      ) : null}
    </section>
  );
}
