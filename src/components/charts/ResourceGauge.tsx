import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '@/design-system/motion';
import { cn } from '@/shared/utils';
import {
  echarts,
  readChartTokens,
  subscribeChartThemeChanges,
  type EChartsInstance,
} from './echartsRuntime';

export interface ResourceGaugeProps {
  readonly value: number | null;
  readonly label: string;
  readonly subLabel?: string;
  readonly size?: number;
  readonly warningThreshold?: number;
  readonly dangerThreshold?: number;
  readonly className?: string;
}

export function ResourceGauge({
  value,
  label,
  subLabel,
  size = 132,
  warningThreshold = 75,
  dangerThreshold = 90,
  className,
}: ResourceGaugeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<EChartsInstance | null>(null);
  const reducedMotion = useReducedMotion();
  const [themeRev, setThemeRev] = useState(0);

  useEffect(() => subscribeChartThemeChanges(() => setThemeRev((r) => r + 1)), []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    const inst = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    });
    chartRef.current = inst;

    const ro = new ResizeObserver(() => {
      if (!inst.isDisposed()) {
        inst.resize();
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      if (!inst.isDisposed()) {
        inst.dispose();
      }
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const inst = chartRef.current;
    if (!inst || inst.isDisposed()) {
      return;
    }

    const tokens = readChartTokens();
    const numeric = typeof value === 'number' && Number.isFinite(value) ? value : 0;
    const activeColor =
      typeof value !== 'number'
        ? tokens.textMuted
        : numeric >= dangerThreshold
          ? tokens.danger
          : numeric >= warningThreshold
            ? tokens.warning
            : tokens.brandPrimary;

    inst.setOption(
      {
        animation: !reducedMotion,
        animationDurationUpdate: reducedMotion ? 0 : 220,
        series: [
          {
            type: 'gauge',
            startAngle: 215,
            endAngle: -35,
            min: 0,
            max: 100,
            radius: '92%',
            pointer: { show: false },
            progress: {
              // Keep progress always enabled to prevent ECharts 6 GaugeView DataDiffer._update
              // from reading undefined oldProgressData[0] when transitioning from null -> number.
              show: true,
              overlap: false,
              roundCap: true,
              clip: false,
              itemStyle: {
                color: typeof value === 'number' ? activeColor : 'transparent',
              },
            },
            axisLine: {
              roundCap: true,
              lineStyle: {
                width: 9,
                color: [[1, tokens.borderSubtle]],
              },
            },
            splitLine: { show: false },
            axisTick: { show: false },
            axisLabel: { show: false },
            data: [
              {
                value: typeof value === 'number' ? Math.max(0, Math.min(100, numeric)) : 0,
                name: label,
              },
            ],
            title: {
              show: true,
              offsetCenter: [0, '36%'],
              fontSize: 11,
              color: tokens.textSecondary,
            },
            detail: {
              valueAnimation: false,
              offsetCenter: [0, '-6%'],
              fontSize: 20,
              fontWeight: 600,
              fontFamily: 'var(--dt-font-mono)',
              color: tokens.textPrimary,
              formatter: () => (typeof value === 'number' ? `${numeric.toFixed(0)}%` : '--'),
            },
          },
        ],
      },
      { notMerge: true },
    );
  }, [dangerThreshold, label, reducedMotion, themeRev, value, warningThreshold]);

  return (
    <div className={cn('inline-flex flex-col items-center', className)}>
      <div ref={containerRef} style={{ width: size, height: size }} className="select-none" />
      {subLabel ? (
        <span className="-mt-3 font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
          {subLabel}
        </span>
      ) : null}
    </div>
  );
}
