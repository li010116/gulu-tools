'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import type * as React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/utils/cn';

const tagVariants = cva(
  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-sm border font-medium leading-none transition-colors motion-reduce:transition-none',
  {
    defaultVariants: {
      size: 'default',
      variant: 'secondary',
    },
    variants: {
      size: {
        default: 'h-(--dt-badge-h) px-(--dt-badge-px) text-(--dt-font-size-label)',
        sm: 'h-[calc(var(--dt-badge-h)-2px)] px-[calc(var(--dt-badge-px)-1px)] text-[calc(var(--dt-font-size-label)-0.0625rem)]',
        lg: 'h-[calc(var(--dt-badge-h)+4px)] px-[calc(var(--dt-badge-px)+2px)] text-(--dt-font-size-caption)',
      },
      variant: {
        default: 'border-transparent bg-primary/12 text-primary',
        secondary: 'border-border/80 bg-secondary text-secondary-foreground',
        outline: 'border-input bg-background text-foreground',
        info: 'border-info/25 bg-info/10 text-info-foreground',
        success: 'border-success/25 bg-success/10 text-success-foreground',
        warning: 'border-warning/25 bg-warning/10 text-warning-foreground',
        error: 'border-destructive/25 bg-destructive/10 text-destructive-foreground',
      },
    },
  },
);

export type TagVariant = NonNullable<VariantProps<typeof tagVariants>['variant']>;
export type TagSize = NonNullable<VariantProps<typeof tagVariants>['size']>;

export interface TagProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: TagVariant;
  size?: TagSize;
  /** 前置图标 */
  icon?: React.ReactNode;
  /** 若提供则渲染可移除按钮 */
  onRemove?: () => void;
  /** 移除按钮无障碍名称（默认使用 i18n common:actions.remove） */
  removeLabel?: string;
  disabled?: boolean;
}

/**
 * 轻量级语义标签，支持前置图标与可关闭操作。
 */
export function Tag({
  className,
  variant = 'secondary',
  size = 'default',
  icon,
  onRemove,
  removeLabel,
  disabled = false,
  children,
  ...props
}: TagProps): React.ReactElement {
  const { t } = useTranslation('common');
  const resolvedRemoveLabel = removeLabel ?? t('actions.remove');

  return (
    <span
      aria-disabled={disabled || undefined}
      className={cn(
        tagVariants({ variant, size }),
        onRemove && 'pe-1',
        disabled && 'pointer-events-none opacity-60',
        className,
      )}
      data-slot="tag"
      {...props}
    >
      {icon && (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center [&_svg]:size-3">
          {icon}
        </span>
      )}
      <span className="truncate">{children}</span>
      {onRemove && (
        <button
          aria-label={resolvedRemoveLabel}
          className="relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-xs text-current opacity-70 outline-none transition-opacity hover:bg-foreground/10 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none after:absolute after:-inset-1.5 after:content-['']"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          type="button"
        >
          <X aria-hidden="true" className="size-3" />
        </button>
      )}
    </span>
  );
}
