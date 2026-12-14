import type * as React from "react";
import { cn } from "@/shared/utils/cn";

export function Kbd({
  className,
  ...props
}: React.ComponentProps<"kbd">): React.ReactElement {
  return (
    <kbd
      className={cn(
        "dt-tabular pointer-events-none inline-flex h-[calc(var(--dt-badge-h)+2px)] min-w-[calc(var(--dt-badge-h)+2px)] select-none items-center justify-center gap-1 rounded-xs border border-border bg-muted px-1.5 font-medium font-mono text-muted-foreground text-(--dt-font-size-label) [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      data-slot="kbd"
      {...props}
    />
  );
}

export function KbdGroup({
  className,
  ...props
}: React.ComponentProps<"kbd">): React.ReactElement {
  return (
    <kbd
      className={cn("inline-flex items-center gap-1", className)}
      data-slot="kbd-group"
      {...props}
    />
  );
}
