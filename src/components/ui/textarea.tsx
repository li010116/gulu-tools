"use client";

import { Field as FieldPrimitive } from "@base-ui/react/field";
import { mergeProps } from "@base-ui/react/merge-props";
import type * as React from "react";
import { cn } from "@/shared/utils/cn";

export type TextareaProps = React.ComponentPropsWithoutRef<"textarea"> &
  React.RefAttributes<HTMLTextAreaElement> & {
    size?: "sm" | "default" | "lg" | number;
    unstyled?: boolean;
  };

export function Textarea({
  className,
  size = "default",
  unstyled = false,
  ref,
  ...props
}: TextareaProps): React.ReactElement {
  return (
    <span
      className={
        cn(
          !unstyled &&
            "relative inline-grid w-full rounded-md border border-input bg-(--dt-surface-input) not-dark:bg-clip-padding text-(--dt-font-size-body) shadow-xs ring-ring/25 transition-[border-color,box-shadow] duration-(--dt-duration-fast) before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] has-focus-visible:has-aria-invalid:border-destructive has-focus-visible:has-aria-invalid:ring-destructive/20 has-aria-invalid:border-destructive/60 has-focus-visible:border-ring has-disabled:opacity-64 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none has-focus-visible:ring-2",
          className,
        ) || undefined
      }
      data-size={size}
      data-slot="textarea-control"
    >
      <FieldPrimitive.Control
        ref={ref}
        value={props.value}
        defaultValue={props.defaultValue}
        disabled={props.disabled}
        id={props.id}
        name={props.name}
        render={(defaultProps: React.ComponentProps<"textarea">) => (
          <textarea
            className={cn(
              "field-sizing-content min-h-18 w-full rounded-[inherit] px-(--dt-control-px-md) py-(--dt-control-py-md) text-(--dt-font-size-body) leading-(--dt-line-height-body) text-foreground outline-none placeholder:text-muted-foreground/75",
              size === "sm" &&
                "min-h-15 px-(--dt-control-px-sm) py-(--dt-control-py-sm) text-(--dt-font-size-caption)",
              size === "lg" &&
                "min-h-22 px-(--dt-control-px-lg) py-(--dt-control-py-md)",
            )}
            data-slot="textarea"
            {...mergeProps(defaultProps, props)}
          />
        )}
      />
    </span>
  );
}

export { FieldPrimitive };
