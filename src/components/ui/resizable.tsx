import { Group, Panel, Separator } from 'react-resizable-panels';
import type { ComponentProps, ReactElement } from 'react';
import { cn } from '@/shared/utils/cn';

/**
 * Resizable split panes powered by `react-resizable-panels` (MIT, bvaughn).
 * Note: in v4 numeric sizes are PIXELS; pass percentages as strings (e.g. "30%").
 * Layout persistence is intentionally NOT wired here (deferred to the app shell task).
 */
export function SplitPane({ className, ...props }: ComponentProps<typeof Group>): ReactElement {
  return <Group className={cn('size-full', className)} {...props} />;
}

export function ResizablePanel({
  className,
  ...props
}: ComponentProps<typeof Panel>): ReactElement {
  return <Panel className={cn('min-w-0', className)} {...props} />;
}

export function SplitPaneHandle({
  className,
  ...props
}: ComponentProps<typeof Separator>): ReactElement {
  return (
    <Separator
      className={cn(
        'relative shrink-0 bg-border outline-none transition-colors duration-(--dt-duration-fast)',
        'aria-[orientation=vertical]:w-px aria-[orientation=vertical]:cursor-col-resize aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:cursor-row-resize',
        'before:absolute before:content-[""] aria-[orientation=vertical]:before:-inset-x-1 aria-[orientation=vertical]:before:inset-y-0 aria-[orientation=horizontal]:before:-inset-y-1 aria-[orientation=horizontal]:before:inset-x-0',
        'data-[separator=hover]:bg-primary/50 data-[separator=active]:bg-primary focus-visible:bg-primary focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
      {...props}
    />
  );
}
