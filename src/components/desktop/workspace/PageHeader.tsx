'use client';

import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { OverflowBreadcrumb, type Crumb } from '@/components/devl/overflow-breadcrumb';
import { cn } from '@/shared/utils/cn';

export interface PageHeaderBreadcrumbItem {
  readonly label: string;
}

export interface PageHeaderProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly icon?: LucideIcon;
  readonly breadcrumbs?: readonly PageHeaderBreadcrumbItem[];
  readonly statusSlot?: ReactNode;
  readonly searchSlot?: ReactNode;
  readonly primaryActions?: ReactNode;
  readonly secondaryActions?: ReactNode;
  readonly compact?: boolean;
  readonly className?: string;
}

/**
 * Reusable desktop workspace PageHeader supporting full header and high-density compact toolbar modes.
 */
export function PageHeader({
  title,
  description,
  icon: HeaderIcon,
  breadcrumbs,
  statusSlot,
  searchSlot,
  primaryActions,
  secondaryActions,
  compact = false,
  className,
}: PageHeaderProps): ReactElement {
  return (
    <div
      className={cn(
        'shrink-0 border-b border-(--dt-border-subtle) bg-(--dt-surface-base)',
        compact ? 'px-(--dt-space-panel) py-2' : 'px-(--dt-space-page) py-3',
        className,
      )}
    >
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <div className="mb-1.5">
          <OverflowBreadcrumb
            segments={breadcrumbs.map<Crumb>((item, index) => ({
              id: `${index}-${item.label}`,
              label: item.label,
            }))}
          />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {HeaderIcon ? (
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-subtle) text-foreground/85">
              <HeaderIcon aria-hidden="true" className="size-4" />
            </span>
          ) : null}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                className={cn(
                  'truncate font-heading font-semibold tracking-tight text-foreground',
                  compact ? 'text-(--dt-font-size-section)' : 'text-(--dt-font-size-title)',
                )}
              >
                {title}
              </h1>
              {statusSlot}
            </div>
            {description && !compact ? (
              <p className="mt-0.5 truncate text-(--dt-font-size-caption) text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {searchSlot}
          {secondaryActions}
          {primaryActions}
        </div>
      </div>
    </div>
  );
}
