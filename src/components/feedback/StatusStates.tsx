'use client';

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  RotateCw,
  ShieldAlert,
} from 'lucide-react';
import type * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { formatAppError, normalizeAppError } from '@/shared/errors';
import { cn } from '@/shared/utils/cn';

export interface LoadingStateProps extends React.HTMLAttributes<HTMLDivElement> {
  /** 主加载提示文案，默认 `common:states.loading` */
  label?: React.ReactNode;
  /** 补充说明 */
  description?: React.ReactNode;
  /** 可选取消回调 */
  onCancel?: () => void;
  /** 紧凑单行模式 */
  inline?: boolean;
}

/**
 * 统一加载状态反馈视图，支持取消长任务。
 */
export function LoadingState({
  label,
  description,
  onCancel,
  inline = false,
  className,
  ...props
}: LoadingStateProps): React.ReactElement {
  const { t } = useTranslation('common');

  return (
    <div
      aria-busy="true"
      className={cn(
        'flex items-center justify-center gap-(--dt-space-inline) text-(--dt-font-size-body) text-muted-foreground',
        inline
          ? 'flex-row py-1.5'
          : 'flex-col px-(--dt-space-panel) py-(--dt-space-section) text-center',
        className,
      )}
      data-slot="loading-state"
      role="status"
      {...props}
    >
      <Spinner className={inline ? 'size-4' : 'size-5 text-primary'} />
      <div className="flex flex-col gap-0.5">
        <span className="font-medium text-foreground">{label ?? t('states.loading')}</span>
        {description && (
          <span className="text-(--dt-font-size-caption) text-muted-foreground">{description}</span>
        )}
      </div>
      {onCancel && (
        <Button onClick={onCancel} size="sm" variant="outline">
          {t('actions.cancel')}
        </Button>
      )}
    </div>
  );
}

export interface ErrorStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** 结构化 AppError 或普通错误对象 */
  error?: unknown;
  /** 自定义标题（传入后会覆盖默认错误码摘要） */
  title?: React.ReactNode;
  /** 自定义详情（当未提供 error 时生效） */
  description?: React.ReactNode;
  /** 重试回调 */
  onRetry?: () => void;
  /** 取消回调 */
  onCancel?: () => void;
  /** 重试按钮是否处于加载中 */
  retrying?: boolean;
}

/**
 * 统一错误状态组件：自动解析 `AppError` 并附带国际化错误码提示与 `PERMISSION_DENIED` 解决引导。
 */
export function ErrorState({
  error,
  title,
  description,
  onRetry,
  onCancel,
  retrying = false,
  className,
  ...props
}: ErrorStateProps): React.ReactElement {
  const { t } = useTranslation(['common', 'errors']);
  const formatted =
    error !== undefined
      ? formatAppError(normalizeAppError(error), (key, options) =>
          String(t(key as never, options as never)),
        )
      : null;

  const isCancelled = formatted?.code === 'CANCELLED';
  const isPermissionDenied = formatted?.code === 'PERMISSION_DENIED';

  const Icon = isCancelled ? Info : isPermissionDenied ? ShieldAlert : AlertCircle;

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-(--dt-space-form-gap) rounded-md border px-(--dt-space-panel) py-(--dt-space-section) text-center',
        isCancelled ? 'border-border bg-muted/35' : 'border-destructive/30 bg-destructive/4',
        className,
      )}
      data-slot="error-state"
      role={isCancelled ? 'status' : 'alert'}
      {...props}
    >
      <div
        className={cn(
          'inline-flex size-9 items-center justify-center rounded-md border bg-background',
          isCancelled
            ? 'border-border text-muted-foreground'
            : 'border-destructive/30 text-destructive',
        )}
      >
        <Icon aria-hidden="true" className="size-4.5" />
      </div>

      <div className="flex max-w-md flex-col gap-1">
        <div className="font-semibold text-(--dt-font-size-subtitle) text-foreground">
          {title ?? (isCancelled ? t('common:states.done') : t('common:states.error'))}
        </div>
        <p className="text-(--dt-font-size-secondary) text-muted-foreground">
          {formatted?.message ?? description}
        </p>
        {formatted?.hint && (
          <p className="text-(--dt-font-size-caption) text-foreground/85">{formatted.hint}</p>
        )}
        {formatted && (
          <p className="font-mono text-(--dt-font-size-label) text-muted-foreground">
            {t('common:feedback.errorDetails', { code: formatted.code })}
            {formatted.requestId ? ` · #${formatted.requestId}` : ''}
          </p>
        )}
      </div>

      {(onRetry || onCancel) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onRetry && (
            <Button disabled={retrying} onClick={onRetry} size="sm" variant="outline">
              <RotateCw
                aria-hidden="true"
                className={cn(retrying && 'animate-spin motion-reduce:animate-none')}
              />
              {t('common:actions.retry')}
            </Button>
          )}
          {onCancel && (
            <Button onClick={onCancel} size="sm" variant="ghost">
              {t('common:actions.cancel')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export interface RetryPanelProps extends ErrorStateProps {
  /** 面板标题，可选 */
  title?: React.ReactNode;
}

/**
 * 面向面板与局部区块的紧凑重试恢复组件。
 */
export function RetryPanel({
  error,
  title,
  description,
  onRetry,
  onCancel,
  retrying = false,
  className,
  ...props
}: RetryPanelProps): React.ReactElement {
  const { t } = useTranslation(['common', 'errors']);
  const formatted =
    error !== undefined
      ? formatAppError(normalizeAppError(error), (key, options) =>
          String(t(key as never, options as never)),
        )
      : null;

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-(--dt-space-inline) rounded-md border border-warning/35 bg-warning/8 px-(--dt-space-panel) py-(--dt-space-inline)',
        className,
      )}
      data-slot="retry-panel"
      role="alert"
      {...props}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="font-medium text-(--dt-font-size-body) text-foreground">
            {title ?? formatted?.message ?? t('common:states.unavailable')}
          </div>
          <div className="text-(--dt-font-size-caption) text-muted-foreground">
            {description ?? formatted?.hint ?? t('common:feedback.retryHint')}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {onCancel && (
          <Button onClick={onCancel} size="sm" variant="ghost">
            {t('common:actions.cancel')}
          </Button>
        )}
        {onRetry && (
          <Button disabled={retrying} onClick={onRetry} size="sm" variant="outline">
            <RotateCw
              aria-hidden="true"
              className={cn(retrying && 'animate-spin motion-reduce:animate-none')}
            />
            {t('common:actions.retry')}
          </Button>
        )}
      </div>
    </div>
  );
}

export type InlineMessageVariant = 'info' | 'success' | 'warning' | 'error' | 'muted';

export interface InlineMessageProps extends React.HTMLAttributes<HTMLParagraphElement> {
  variant?: InlineMessageVariant;
  icon?: React.ReactNode;
}

const INLINE_ICONS: Record<InlineMessageVariant, React.ComponentType<{ className?: string }>> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
  muted: Info,
};

/**
 * 紧凑型内联状态反馈消息，适合表单校验下方、行内说明及操作旁提示。
 */
export function InlineMessage({
  variant = 'muted',
  icon,
  children,
  className,
  ...props
}: InlineMessageProps): React.ReactElement {
  const Icon = INLINE_ICONS[variant];
  const isAlert = variant === 'error' || variant === 'warning';

  return (
    <p
      className={cn(
        'inline-flex items-center gap-1.5 text-(--dt-font-size-caption) leading-(--dt-leading-tight)',
        variant === 'info' && 'text-info-foreground',
        variant === 'success' && 'text-success-foreground',
        variant === 'warning' && 'text-warning-foreground',
        variant === 'error' && 'text-destructive-foreground',
        variant === 'muted' && 'text-muted-foreground',
        className,
      )}
      data-slot="inline-message"
      role={isAlert ? 'alert' : 'status'}
      {...props}
    >
      <span aria-hidden="true" className="inline-flex shrink-0 items-center [&_svg]:size-3.5">
        {icon ?? <Icon />}
      </span>
      <span>{children}</span>
    </p>
  );
}
