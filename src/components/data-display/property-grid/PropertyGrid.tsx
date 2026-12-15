'use client';

import type { ReactElement, ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { CopyButton } from '@/components/ui/button-extras';
import { cn } from '@/shared/utils/cn';

export type PropertyAvailabilityState =
  'available' | 'unavailable' | 'permissionDenied' | 'sampling' | 'exited';

export interface PropertyGridRow {
  readonly id: string;
  readonly label: string;
  readonly value?: ReactNode;
  readonly copyValue?: string;
  readonly availability?: PropertyAvailabilityState;
  readonly availabilityLabel?: string;
  readonly mono?: boolean;
}

export interface PropertyGridProps {
  readonly rows: readonly PropertyGridRow[];
  readonly className?: string;
}

export function PropertyGrid({ rows, className }: PropertyGridProps): ReactElement {
  return (
    <dl
      className={cn(
        'divide-y divide-(--dt-border-subtle) rounded-(--dt-radius-md) border border-(--dt-border-subtle) bg-(--dt-surface-base)',
        className,
      )}
    >
      {rows.map((row) => {
        const avail = row.availability ?? 'available';
        return (
          <div
            key={row.id}
            className="grid grid-cols-[minmax(96px,36%)_1fr] items-center gap-2 px-2.5 py-1.5 text-xs"
          >
            <dt className="truncate text-muted-foreground">{row.label}</dt>
            <dd className="flex min-w-0 items-center justify-end gap-1.5 text-right">
              {avail !== 'available' ? (
                <Badge
                  size="sm"
                  variant={
                    avail === 'permissionDenied'
                      ? 'warning'
                      : avail === 'exited'
                        ? 'error'
                        : 'outline'
                  }
                >
                  {row.availabilityLabel ?? avail}
                </Badge>
              ) : (
                <span
                  className={cn(
                    'min-w-0 truncate text-foreground',
                    row.mono && 'font-mono tabular-nums',
                  )}
                  title={typeof row.value === 'string' ? row.value : undefined}
                >
                  {row.value ?? '—'}
                </span>
              )}
              {row.copyValue && avail === 'available' ? (
                <CopyButton value={row.copyValue} size="icon-xs" />
              ) : null}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
