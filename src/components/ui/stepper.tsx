import { Check } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

export interface StepperStep {
  readonly id: string;
  readonly label: ReactNode;
  readonly description?: ReactNode;
  readonly disabled?: boolean;
}

export interface StepperProps {
  readonly steps: readonly StepperStep[];
  /** Zero-based index of the active step. */
  readonly current: number;
  readonly onStepClick?: (index: number) => void;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly 'aria-label'?: string;
  readonly className?: string;
}

/** Linear progress Stepper. Completed steps are navigable (keyboard-focusable buttons). */
export function Stepper({
  steps,
  current,
  onStepClick,
  orientation = 'horizontal',
  'aria-label': ariaLabel,
  className,
}: StepperProps): ReactElement {
  return (
    <nav aria-label={ariaLabel} className={className}>
      <ol
        className={cn(
          'flex gap-(--dt-space-inline)',
          orientation === 'vertical' ? 'flex-col' : 'flex-row items-start',
        )}
      >
        {steps.map((step, index) => {
          const state = index < current ? 'complete' : index === current ? 'current' : 'upcoming';
          const interactive = Boolean(onStepClick) && state === 'complete' && !step.disabled;
          const marker = (
            <span
              aria-hidden="true"
              className={cn(
                'dt-tabular flex size-(--dt-control-h-xs) shrink-0 items-center justify-center rounded-full border text-(--dt-font-size-label) font-semibold',
                state === 'complete' && 'border-primary bg-primary text-primary-foreground',
                state === 'current' && 'border-primary bg-(--dt-surface-selected) text-foreground',
                state === 'upcoming' && 'border-border bg-card text-muted-foreground',
              )}
            >
              {state === 'complete' ? <Check className="size-3.5" strokeWidth={2.5} /> : index + 1}
            </span>
          );
          const text = (
            <span className="min-w-0 text-left">
              <span
                className={cn(
                  'block truncate text-(--dt-font-size-body) font-medium',
                  state === 'upcoming' ? 'text-muted-foreground' : 'text-foreground',
                )}
              >
                {step.label}
              </span>
              {step.description ? (
                <span className="block text-(--dt-font-size-caption) text-muted-foreground">
                  {step.description}
                </span>
              ) : null}
            </span>
          );

          return (
            <li
              key={step.id}
              aria-current={state === 'current' ? 'step' : undefined}
              className={cn(
                'flex min-w-0 items-center gap-2',
                orientation === 'horizontal' && 'flex-1',
              )}
            >
              {interactive ? (
                <button
                  className="flex min-w-0 items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  type="button"
                  onClick={() => onStepClick?.(index)}
                >
                  {marker}
                  {text}
                </button>
              ) : (
                <span className="flex min-w-0 items-center gap-2">
                  {marker}
                  {text}
                </span>
              )}
              {orientation === 'horizontal' && index < steps.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-px min-w-4 flex-1',
                    index < current ? 'bg-primary' : 'bg-border',
                  )}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
