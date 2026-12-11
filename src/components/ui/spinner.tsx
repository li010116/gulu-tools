import { Loader2Icon } from "lucide-react";
import type React from "react";
import { i18n } from "@/i18n";
import { cn } from "@/shared/utils/cn";

export function Spinner({
  className,
  "aria-label": ariaLabel,
  ...props
}: React.ComponentProps<typeof Loader2Icon>): React.ReactElement {
  return (
    <Loader2Icon
      aria-label={ariaLabel ?? i18n.t("common:states.loading")}
      className={cn("animate-spin", className)}
      role="status"
      {...props}
    />
  );
}
