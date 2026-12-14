'use client';

import { PanelRightClose, SlidersHorizontal } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/data-display';
import { ErrorState, LoadingState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/shared/utils/cn';

export interface InspectorPanelProps {
  readonly title?: ReactNode;
  readonly selectedLabel?: string;
  readonly status?: 'empty' | 'loading' | 'error' | 'ready';
  readonly errorMessage?: string;
  readonly onRetry?: () => void;
  readonly actions?: ReactNode;
  readonly onClose?: () => void;
  readonly children?: ReactNode;
  readonly className?: string;
}

/**
 * Reusable right-hand detail Inspector container for module object inspection
 * (processes, ports, FRP tunnels, API requests, clipboard items, etc.).
 */
export function InspectorPanel({
  title,
  selectedLabel,
  status = 'empty',
  errorMessage,
  onRetry,
  actions,
  onClose,
  children,
  className,
}: InspectorPanelProps): ReactElement {
  const { t } = useTranslation('navigation');

  return (
    <aside
      aria-label={t('inspector.title')}
      className={cn(
        'flex h-full min-h-0 flex-col border-l border-(--dt-border-default) bg-(--dt-surface-base)',
        className,
      )}
    >
      <div className="flex h-(--dt-toolbar-h) shrink-0 items-center justify-between gap-2 border-b border-(--dt-border-default) px-3">
        <div className="flex min-w-0 items-center gap-2">
          <SlidersHorizontal aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
          <span className="truncate text-(--dt-font-size-secondary) font-semibold text-foreground">
            {title ?? t('inspector.title')}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          {onClose ? (
            <Button
              aria-label={t('inspector.close')}
              onClick={onClose}
              size="icon-xs"
              type="button"
              variant="ghost"
            >
              <PanelRightClose className="size-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      {selectedLabel ? (
        <div className="shrink-0 border-b border-(--dt-border-subtle) bg-(--dt-surface-subtle) px-3 py-1.5 font-mono text-(--dt-font-size-caption) text-foreground">
          {selectedLabel}
        </div>
      ) : null}

      <ScrollArea className="min-h-0 flex-1">
        <div className="p-(--dt-space-panel)">
          {status === 'loading' ? (
            <LoadingState title={t('inspector.loading')} />
          ) : status === 'error' ? (
            <ErrorState
              description={errorMessage ?? t('inspector.errorFallback')}
              onRetry={onRetry}
              title={t('inspector.errorTitle')}
            />
          ) : status === 'empty' ? (
            <EmptyState
              description={t('inspector.emptyDescription')}
              title={t('inspector.emptyTitle')}
            />
          ) : (
            children
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
