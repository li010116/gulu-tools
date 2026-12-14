'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, CheckCircle2, Info, WifiOff, X, XCircle } from 'lucide-react';
import type * as React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/utils/cn';

const bannerVariants = cva(
  'flex w-full items-start gap-(--dt-space-inline) rounded-md border px-(--dt-space-panel) py-(--dt-space-inline) text-(--dt-font-size-body)',
  {
    defaultVariants: {
      variant: 'info',
    },
    variants: {
      variant: {
        info: 'border-info/30 bg-info/8 text-foreground [&_svg[data-banner-icon]]:text-info',
        success:
          'border-success/30 bg-success/8 text-foreground [&_svg[data-banner-icon]]:text-success',
        warning:
          'border-warning/35 bg-warning/10 text-foreground [&_svg[data-banner-icon]]:text-warning',
        error:
          'border-destructive/35 bg-destructive/10 text-foreground [&_svg[data-banner-icon]]:text-destructive',
        offline:
          'border-border bg-muted/60 text-foreground [&_svg[data-banner-icon]]:text-muted-foreground',
      },
    },
  },
);

export type BannerVariant = NonNullable<VariantProps<typeof bannerVariants>['variant']>;

export interface BannerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  variant?: BannerVariant;
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
}

const DEFAULT_ICONS: Record<BannerVariant, React.ComponentType<{ className?: string }>> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  offline: WifiOff,
};

/**
 * 顶部或区块级通栏提示横幅，支持信息、成功、警告、错误及离线状态。
 */
export function Banner({
  variant = 'info',
  title,
  description,
  icon,
  action,
  onDismiss,
  className,
  children,
  ...props
}: BannerProps): React.ReactElement {
  const { t } = useTranslation('common');
  const DefaultIcon = DEFAULT_ICONS[variant];
  const isUrgent = variant === 'error' || variant === 'warning';

  return (
    <div
      className={cn(bannerVariants({ variant }), className)}
      data-slot="banner"
      role={isUrgent ? 'alert' : 'status'}
      {...props}
    >
      <span aria-hidden="true" className="mt-0.5 inline-flex shrink-0 items-center [&_svg]:size-4">
        {icon ?? <DefaultIcon data-banner-icon="true" />}
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {title && <div className="font-medium text-foreground">{title}</div>}
        {description && (
          <div className="text-(--dt-font-size-secondary) text-muted-foreground">{description}</div>
        )}
        {children}
      </div>

      {action && <div className="flex shrink-0 items-center gap-2 self-center">{action}</div>}

      {onDismiss && (
        <button
          aria-label={t('actions.close')}
          className="relative inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onDismiss}
          type="button"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      )}
    </div>
  );
}
