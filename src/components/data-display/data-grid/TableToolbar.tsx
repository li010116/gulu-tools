'use client';

import type { ReactElement, ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/shared/utils/cn';

export interface TableToolbarProps {
  readonly searchSlot?: ReactNode;
  readonly filtersSlot?: ReactNode;
  readonly actionsSlot?: ReactNode;
  readonly countText?: string;
  readonly selectedCount?: number;
  readonly selectedLabel?: string;
  readonly bulkActionsSlot?: ReactNode;
  readonly className?: string;
}

export function TableToolbar({
  searchSlot,
  filtersSlot,
  actionsSlot,
  countText,
  selectedCount = 0,
  selectedLabel,
  bulkActionsSlot,
  className,
}: TableToolbarProps): ReactElement {
  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {searchSlot}
          {filtersSlot}
          {countText ? (
            <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
              {countText}
            </Badge>
          ) : null}
        </div>
        {actionsSlot ? (
          <div className="flex flex-wrap items-center gap-1.5">{actionsSlot}</div>
        ) : null}
      </div>

      {selectedCount > 0 && (selectedLabel || bulkActionsSlot) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-(--dt-radius-md) border border-primary/25 bg-primary/6 px-2.5 py-1.5 text-xs">
          <span className="font-medium text-foreground">
            {selectedLabel ?? `${selectedCount} selected`}
          </span>
          {bulkActionsSlot ? (
            <div className="flex flex-wrap items-center gap-1.5">{bulkActionsSlot}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
