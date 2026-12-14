'use client';

import type * as React from 'react';
import { cn } from '@/shared/utils/cn';

export interface CircularProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  /** 当前进度值（省略时为不确定进度环形动画） */
  value?: number;
  /** 最大值，默认 100 */
  max?: number;
  /** 圆环像素直径，默认 32 */
  size?: number;
  /** 描边宽度，默认 3 */
  strokeWidth?: number;
  /** 是否在中心显示百分比文字（仅在传入 value 时生效） */
  showValue?: boolean;
  /** 无障碍标签 */
  label?: string;
}

/**
 * 环形进度指示器：支持精确进度与不确定状态，遵守 Reduced Motion 规范。
 */
export function CircularProgress({
  value,
  max = 100,
  size = 32,
  strokeWidth = 3,
  showValue = false,
  label,
  className,
  ...props
}: CircularProgressProps): React.ReactElement {
  const isDeterminate = typeof value === 'number' && Number.isFinite(value);
  const clampedPercent = isDeterminate
    ? Math.max(0, Math.min(100, (value / (max || 100)) * 100))
    : 28;

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clampedPercent / 100) * circumference;

  return (
    <div
      aria-label={label}
      aria-valuemax={isDeterminate ? max : undefined}
      aria-valuemin={isDeterminate ? 0 : undefined}
      aria-valuenow={isDeterminate ? Math.round(value) : undefined}
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      data-slot="circular-progress"
      role="progressbar"
      style={{ width: size, height: size }}
      {...props}
    >
      <svg
        aria-hidden="true"
        className={cn('-rotate-90', !isDeterminate && 'animate-spin motion-reduce:animate-none')}
        height={size}
        viewBox={`0 0 ${String(size)} ${String(size)}`}
        width={size}
      >
        <circle
          className="stroke-input"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          strokeWidth={strokeWidth}
        />
        <circle
          className="stroke-primary transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          strokeWidth={strokeWidth}
        />
      </svg>
      {showValue && isDeterminate && (
        <span className="absolute font-medium text-[10px] text-foreground dt-tabular">
          {Math.round(clampedPercent)}%
        </span>
      )}
    </div>
  );
}
