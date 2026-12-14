import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

export interface PanelProps extends Omit<ComponentProps<'section'>, 'title'> {
  readonly title?: ReactNode;
  readonly actions?: ReactNode;
  /** Remove body padding (e.g. when hosting a table). */
  readonly flush?: boolean;
}

/**
 * Flat bordered Panel with a hairline header — the preferred desktop container.
 * Use instead of Card when content should feel like part of the workbench, not a floating tile.
 */
export function Panel({
  title,
  actions,
  flush = false,
  className,
  children,
  ...props
}: PanelProps): ReactElement {
  return (
    <section
      className={cn('flex min-w-0 flex-col rounded-md border bg-card text-card-foreground', className)}
      data-slot="panel"
      {...props}
    >
      {title || actions ? (
        <header className="flex min-h-(--dt-toolbar-h) flex-wrap items-center justify-between gap-x-(--dt-space-inline) gap-y-1.5 border-b px-(--dt-space-panel) py-1.5">
          <h3 className="min-w-0 flex-1 truncate font-heading text-(--dt-font-size-section) font-semibold">
            {title}
          </h3>
          {actions ? (
            <div className="flex min-w-0 flex-wrap items-center gap-(--dt-space-toolbar-gap)">
              {actions}
            </div>
          ) : null}
        </header>
      ) : null}
      <div className={cn('min-h-0 flex-1', !flush && 'p-(--dt-space-panel)')}>{children}</div>
    </section>
  );
}

export interface SectionProps extends Omit<ComponentProps<'section'>, 'title'> {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
}

/** Borderless titled Section — structure without another box (avoids card-in-card layouts). */
export function Section({
  title,
  description,
  actions,
  className,
  children,
  ...props
}: SectionProps): ReactElement {
  return (
    <section className={cn('flex flex-col gap-(--dt-space-form-gap)', className)} data-slot="section" {...props}>
      <div className="flex items-start justify-between gap-(--dt-space-inline)">
        <div className="min-w-0 space-y-0.5">
          <h3 className="font-heading text-(--dt-font-size-section) font-semibold">{title}</h3>
          {description ? (
            <p className="text-(--dt-font-size-secondary) text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-(--dt-space-toolbar-gap)">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
