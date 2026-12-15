import { cn } from '@/shared/utils';

export interface MemorySegment {
  readonly id: string;
  readonly label: string;
  readonly bytes: number;
  readonly formattedValue: string;
  readonly colorClass: string;
}

export interface MemoryCompositionProps {
  readonly totalBytes: number;
  readonly segments: readonly MemorySegment[];
  readonly className?: string;
}

export function MemoryComposition({ totalBytes, segments, className }: MemoryCompositionProps) {
  const safeTotal = Math.max(totalBytes, 1);

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex h-3 w-full overflow-hidden rounded-full border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)]">
        {segments.map((seg) => {
          const pct = Math.max(0, Math.min(100, (seg.bytes / safeTotal) * 100));
          if (pct <= 0.3) {
            return null;
          }
          return (
            <div
              key={seg.id}
              title={`${seg.label}: ${seg.formattedValue} (${pct.toFixed(1)}%)`}
              className={cn('h-full transition-[width] duration-200', seg.colorClass)}
              style={{ width: `${pct}%` }}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {segments.map((seg) => (
          <div key={seg.id} className="flex items-center gap-1.5">
            <span className={cn('h-2 w-2 rounded-full', seg.colorClass)} />
            <span className="text-[var(--dt-text-secondary)]">{seg.label}</span>
            <span className="font-mono font-medium tabular-nums text-[var(--dt-text-primary)]">
              {seg.formattedValue}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
