"use client";

import { ExternalLink as ExternalLinkIcon } from "lucide-react";
import type * as React from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/shared/utils/cn";

export interface ExternalLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  /** 是否隐藏外部链接图标 */
  hideIcon?: boolean;
}

/**
 * 安全的外部链接组件：自动附加 noopener noreferrer，并在可读文案及无障碍属性中标明外链语义。
 */
export function ExternalLink({
  className,
  children,
  hideIcon = false,
  rel,
  target = "_blank",
  ...props
}: ExternalLinkProps): React.ReactElement {
  const { t } = useTranslation("common");
  const mergedRel = rel ? `${rel} noopener noreferrer` : "noopener noreferrer";

  return (
    <a
      className={cn(
        "inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        className,
      )}
      data-slot="external-link"
      rel={mergedRel}
      target={target}
      {...props}
    >
      <span>{children}</span>
      {!hideIcon && (
        <>
          <ExternalLinkIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 opacity-80"
          />
          <span className="sr-only">
            {t("externalLink.opensExternally")}
          </span>
        </>
      )}
    </a>
  );
}
