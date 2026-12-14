'use client';

import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/shared/utils/cn';

export type MetricTrend = 'up' | 'down' | 'neutral';

export interface MetricCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** 指标标题 */
  label: React.ReactNode;
  /** 指标主数值 */
  value: React.ReactNode;
  /** 趋势变化说明 */
  delta?: React.ReactNode;
  /** 趋势方向（自动搭配方向图标，不依赖纯色表达） */
  trend?: MetricTrend;
  /** 辅助说明或时间戳 */
  subtitle?: React.ReactNode;
  /** 右上角图标 */
  icon?: React.ReactNode;
}

function TrendIndicator({
  trend,
  delta,
}: {
  trend: MetricTrend;
  delta: React.ReactNode;
}): React.ReactElement {
  const Icon = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : Minus;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-(--dt-font-size-label) font-medium dt-tabular',
        trend === 'up' && 'bg-success/10 text-success-foreground',
        trend === 'down' && 'bg-destructive/10 text-destructive-foreground',
        trend === 'neutral' && 'bg-muted text-muted-foreground',
      )}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      <span>{delta}</span>
    </span>
  );
}

/**
 * 通用指标展示卡片：遵循密度间距、Surface 阶梯及等宽数字规范。
 */
export function MetricCard({
  label,
  value,
  delta,
  trend = 'neutral',
  subtitle,
  icon,
  className,
  ...props
}: MetricCardProps): React.ReactElement {
  return (
    <div
      className={cn(
        'flex flex-col gap-(--dt-space-form-gap) rounded-md border border-border bg-card p-(--dt-space-panel) text-card-foreground shadow-xs/5',
        className,
      )}
      data-slot="metric-card"
      {...props}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-(--dt-font-size-caption) font-medium text-muted-foreground">
          {label}
        </span>
        {icon && (
          <span
            aria-hidden="true"
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm bg-muted/60 text-muted-foreground [&_svg]:size-3.5"
          >
            {icon}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-heading text-(--dt-font-size-title) font-semibold tracking-tight text-foreground dt-tabular">
          {value}
        </span>
        {delta !== undefined && <TrendIndicator delta={delta} trend={trend} />}
      </div>

      {subtitle && (
        <p className="truncate text-(--dt-font-size-label) text-muted-foreground">{subtitle}</p>
      )}
    </div>
  );
}
