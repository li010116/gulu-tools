'use client';

import type { ColumnOrderState, ColumnPinningState, VisibilityState } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, Columns3, Pin, PinOff, RotateCcw } from 'lucide-react';
import type { ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';

export interface ColumnOptionItem {
  readonly id: string;
  readonly label: string;
  readonly canHide?: boolean;
}

export interface ColumnManagerProps {
  readonly columns: readonly ColumnOptionItem[];
  readonly visibility: VisibilityState;
  readonly onVisibilityChange: (next: VisibilityState) => void;
  readonly columnOrder: ColumnOrderState;
  readonly onColumnOrderChange: (next: ColumnOrderState) => void;
  readonly columnPinning: ColumnPinningState;
  readonly onColumnPinningChange: (next: ColumnPinningState) => void;
  readonly onReset?: () => void;
  readonly buttonLabel?: string;
  readonly resetLabel?: string;
}

export function ColumnManager({
  columns,
  visibility,
  onVisibilityChange,
  columnOrder,
  onColumnOrderChange,
  columnPinning,
  onColumnPinningChange,
  onReset,
  buttonLabel = 'Columns',
  resetLabel = 'Reset',
}: ColumnManagerProps): ReactElement {
  const orderedIds = columnOrder.length > 0 ? columnOrder : columns.map((col) => col.id);

  const orderedColumns = orderedIds
    .map((id) => columns.find((c) => c.id === id))
    .filter((c): c is ColumnOptionItem => Boolean(c));

  for (const col of columns) {
    if (!orderedColumns.some((c) => c.id === col.id)) {
      orderedColumns.push(col);
    }
  }

  const moveColumn = (id: string, delta: -1 | 1) => {
    const ids = orderedColumns.map((c) => c.id);
    const idx = ids.indexOf(id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const copy = [...ids];
    const [item] = copy.splice(idx, 1);
    if (item !== undefined) {
      copy.splice(target, 0, item);
      onColumnOrderChange(copy);
    }
  };

  const togglePinLeft = (id: string) => {
    const left = columnPinning.left ?? [];
    const isPinned = left.includes(id);
    onColumnPinningChange({
      ...columnPinning,
      left: isPinned ? left.filter((c) => c !== id) : [...left, id],
    });
  };

  return (
    <Popover>
      <PopoverTrigger render={<Button size="xs" variant="outline" />}>
        <Columns3 className="size-3.5" aria-hidden="true" />
        {buttonLabel}
      </PopoverTrigger>
      <PopoverPopup className="w-72 p-2.5">
        <div className="mb-2 flex items-center justify-between border-b border-(--dt-border-subtle) pb-1.5">
          <span className="font-medium text-xs text-foreground">{buttonLabel}</span>
          {onReset ? (
            <Button size="xs" variant="ghost" onClick={onReset}>
              <RotateCcw className="size-3" aria-hidden="true" />
              {resetLabel}
            </Button>
          ) : null}
        </div>
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {orderedColumns.map((col, index) => {
            const checked = visibility[col.id] !== false;
            const pinnedLeft = (columnPinning.left ?? []).includes(col.id);
            return (
              <div
                key={col.id}
                className="flex items-center justify-between gap-1.5 rounded px-1.5 py-1 hover:bg-muted/50"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs">
                  <Checkbox
                    checked={checked}
                    disabled={col.canHide === false}
                    onCheckedChange={(val) =>
                      onVisibilityChange({
                        ...visibility,
                        [col.id]: Boolean(val),
                      })
                    }
                  />
                  <span className="truncate">{col.label}</span>
                </label>
                <div className="flex items-center gap-0.5">
                  <Button
                    size="icon-xs"
                    variant={pinnedLeft ? 'secondary' : 'ghost'}
                    aria-label={pinnedLeft ? 'Unpin' : 'Pin left'}
                    onClick={() => togglePinLeft(col.id)}
                  >
                    {pinnedLeft ? (
                      <PinOff className="size-3" aria-hidden="true" />
                    ) : (
                      <Pin className="size-3" aria-hidden="true" />
                    )}
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    disabled={index === 0}
                    aria-label="Move up"
                    onClick={() => moveColumn(col.id, -1)}
                  >
                    <ArrowUp className="size-3" aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    disabled={index === orderedColumns.length - 1}
                    aria-label="Move down"
                    onClick={() => moveColumn(col.id, 1)}
                  >
                    <ArrowDown className="size-3" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
