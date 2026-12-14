'use client';

import * as React from 'react';
import { CopyButton } from '@/components/ui/button-extras';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/shared/utils/cn';

export interface TruncatedTextProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** 需要展示与省略的纯文本 */
  text: string;
  /** 是否始终挂载 Tooltip，默认 "auto" 仅在实际被截断或提供 tooltipText 时激活 */
  tooltip?: 'auto' | 'always' | 'never';
  /** 可选额外提示文本，默认显示完整 text */
  tooltipText?: string;
}

/**
 * 单行省略文本，超出容器宽度时自动通过 Tooltip 展示完整路径或长内容。
 */
export function TruncatedText({
  text,
  tooltip = 'auto',
  tooltipText,
  className,
  ...props
}: TruncatedTextProps): React.ReactElement {
  const textRef = React.useRef<HTMLSpanElement>(null);
  const [isTruncated, setIsTruncated] = React.useState(false);

  const checkTruncation = React.useCallback(() => {
    const el = textRef.current;
    if (!el) {
      return;
    }
    setIsTruncated(el.scrollWidth > el.clientWidth + 1);
  }, []);

  React.useEffect(() => {
    checkTruncation();
    const el = textRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(checkTruncation);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, checkTruncation]);

  const spanEl = (
    <span
      className={cn('block min-w-0 truncate', className)}
      data-slot="truncated-text"
      ref={textRef}
      {...props}
    >
      {text}
    </span>
  );

  const shouldShowTooltip = tooltip === 'always' || (tooltip === 'auto' && isTruncated);

  if (!shouldShowTooltip) {
    return spanEl;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={spanEl} />
      <TooltipPopup className="max-w-sm break-all font-mono text-(--dt-font-size-caption)">
        {tooltipText ?? text}
      </TooltipPopup>
    </Tooltip>
  );
}

export interface CopyableTextProps extends React.HTMLAttributes<HTMLDivElement> {
  /** 显示与复制的文本值 */
  value: string;
  /** 是否使用等宽字体，默认 true */
  mono?: boolean;
  /** 复制成功回调 */
  onCopied?: (value: string) => void;
}

/**
 * 带快捷复制按钮的单行文本容器，适合路径、Hash、Token 预览与命令片段展示。
 */
export function CopyableText({
  value,
  mono = true,
  onCopied,
  className,
  ...props
}: CopyableTextProps): React.ReactElement {
  return (
    <div
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-sm border border-border/80 bg-muted/40 ps-2 pe-1 py-0.5',
        className,
      )}
      data-slot="copyable-text"
      {...props}
    >
      <TruncatedText
        className={cn(
          'text-(--dt-font-size-secondary) text-foreground',
          mono && 'font-mono text-(--dt-font-size-mono)',
        )}
        text={value}
      />
      <CopyButton onCopied={onCopied} size="icon-xs" value={value} />
    </div>
  );
}
