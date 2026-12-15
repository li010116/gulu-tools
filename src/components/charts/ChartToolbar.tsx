import type { ReactNode } from 'react';
import { cn } from '@/shared/utils';

export interface ChartToolbarProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly rightSlot?: ReactNode;
  readonly className?: string;
}

export function ChartToolbar({ title, subtitle, rightSlot, className }: ChartToolbarProps) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-2 pb-2', className)}>
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-[var(--dt-text-primary)]">{title}</div>
        {subtitle ? (
          <div className="truncate font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
            {subtitle}
          </div>
        ) : null}
      </div>
      {rightSlot ? <div className="flex flex-wrap items-center gap-1.5">{rightSlot}</div> : null}
    </div>
  );
}
