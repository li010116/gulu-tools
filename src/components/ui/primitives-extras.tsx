import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/utils/cn';

/** Screen-reader-only content (keeps layout untouched). */
export function VisuallyHidden({ className, ...props }: ComponentProps<'span'>): ReactElement {
  return <span className={cn('sr-only', className)} {...props} />;
}

/** Shared Focus Ring utility classes — use on custom interactive elements. */
export const focusRingClassName =
  'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background';

/** Wrapper that shows the design-system focus ring when any descendant receives keyboard focus. */
export function FocusRing({ className, ...props }: ComponentProps<'div'>): ReactElement {
  return (
    <div
      className={cn(
        'rounded-md has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-1 has-focus-visible:ring-offset-background',
        className,
      )}
      {...props}
    />
  );
}

export function RequiredIndicator({ className }: { readonly className?: string }): ReactElement {
  const { t } = useTranslation('common');
  return (
    <span className={cn('text-destructive-foreground', className)}>
      <span aria-hidden="true">*</span>
      <span className="sr-only">{t('form.required')}</span>
    </span>
  );
}

/** Right-aligned form action row (submit/cancel), wraps gracefully for long translations. */
export function FormActions({ className, ...props }: ComponentProps<'div'>): ReactElement {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-end gap-(--dt-space-toolbar-gap) pt-(--dt-space-inline)',
        className,
      )}
      data-slot="form-actions"
      {...props}
    />
  );
}

/** Groups related fields with consistent density-aware spacing. */
export function FieldGroup({ className, ...props }: ComponentProps<'div'>): ReactElement {
  return (
    <div
      className={cn('flex flex-col gap-(--dt-space-form-gap)', className)}
      data-slot="field-group"
      {...props}
    />
  );
}

export interface ColorSwatchProps {
  readonly color: string;
  readonly label?: ReactNode;
  readonly size?: 'sm' | 'md';
  readonly className?: string;
}

/** Small colour chip; the colour is always accompanied by a text value for non-colour cues. */
export function ColorSwatch({ color, label, size = 'md', className }: ColorSwatchProps): ReactElement {
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'shrink-0 rounded-sm border border-(--dt-border-strong)',
          size === 'sm' ? 'size-3.5' : 'size-4.5',
        )}
        style={{ background: color }}
      />
      <span className="dt-tabular font-mono text-(--dt-font-size-mono)">{label ?? color}</span>
    </span>
  );
}
