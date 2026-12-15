import { cn } from '@/shared/utils';

export interface CoreUsageGridProps {
  readonly perCorePercent: readonly number[];
  readonly coreLabelPrefix?: string;
  readonly className?: string;
}

export function CoreUsageGrid({
  perCorePercent,
  coreLabelPrefix = 'C',
  className,
}: CoreUsageGridProps) {
  if (perCorePercent.length === 0) {
    return null;
  }

  return (
    <div
      className={cn(
        'grid gap-1.5',
        perCorePercent.length <= 8
          ? 'grid-cols-2 sm:grid-cols-4'
          : perCorePercent.length <= 16
            ? 'grid-cols-4 sm:grid-cols-8'
            : 'grid-cols-4 sm:grid-cols-8 lg:grid-cols-12',
        className,
      )}
    >
      {perCorePercent.map((pct, idx) => {
        const clamped = Math.max(0, Math.min(100, pct));
        const barColor =
          clamped >= 88
            ? 'bg-[var(--dt-status-danger)]'
            : clamped >= 65
              ? 'bg-[var(--dt-status-warning)]'
              : 'bg-[var(--dt-brand-primary)]';

        return (
          <div
            key={idx}
            className="flex flex-col gap-1 rounded-[var(--dt-radius-sm)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-2 py-1.5"
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-mono text-[var(--dt-text-muted)]">
                {coreLabelPrefix}
                {idx}
              </span>
              <span className="font-mono font-medium tabular-nums text-[var(--dt-text-primary)]">
                {clamped.toFixed(0)}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--dt-bg-subtle)]">
              <div
                className={cn('h-full rounded-full transition-[width] duration-150', barColor)}
                style={{ width: `${clamped}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
