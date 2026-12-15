import { useEffect, useRef, useState } from 'react';
import { useReducedMotion, useWindowVisibility } from '@/design-system/motion';
import { cn } from '@/shared/utils';
import {
  echarts,
  readChartTokens,
  resolveChartColor,
  subscribeChartThemeChanges,
  toRgba,
  type EChartsInstance,
} from './echartsRuntime';

export interface RealtimeSeriesSpec {
  readonly id: string;
  readonly name: string;
  readonly data: readonly (number | null)[];
  readonly color?: string;
  readonly area?: boolean;
  readonly dashed?: boolean;
}

export interface RealtimeChartProps {
  readonly labels: readonly string[];
  readonly series: readonly RealtimeSeriesSpec[];
  readonly height?: number;
  readonly min?: number;
  readonly max?: number;
  readonly unit?: string;
  readonly formatValue?: (val: number) => string;
  readonly showLegend?: boolean;
  readonly showAxisLabels?: boolean;
  readonly enableZoom?: boolean;
  readonly thresholdLine?: number;
  readonly className?: string;
}

export function RealtimeChart({
  labels,
  series,
  height = 200,
  min,
  max,
  unit = '',
  formatValue,
  showLegend = true,
  showAxisLabels = true,
  enableZoom = false,
  thresholdLine,
  className,
}: RealtimeChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<EChartsInstance | null>(null);
  const reducedMotion = useReducedMotion();
  const isVisible = useWindowVisibility();
  const [themeRevision, setThemeRevision] = useState(0);

  useEffect(() => {
    return subscribeChartThemeChanges(() => {
      setThemeRevision((r) => r + 1);
    });
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    const instance = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    });
    chartRef.current = instance;

    const ro = new ResizeObserver(() => {
      if (!instance.isDisposed()) {
        instance.resize();
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      if (!instance.isDisposed()) {
        instance.dispose();
      }
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = chartRef.current;
    if (!instance || instance.isDisposed() || !isVisible) {
      return;
    }

    const tokens = readChartTokens();
    const palette = [
      tokens.brandPrimary,
      tokens.brandAccent,
      tokens.warning,
      tokens.info,
      tokens.success,
      tokens.danger,
    ];

    const echartsSeries = series.map((s, idx) => {
      const color = resolveChartColor(s.color, palette[idx % palette.length] ?? '#3B82F6');
      return {
        id: s.id,
        name: s.name,
        type: 'line' as const,
        data: s.data as (number | null)[],
        showSymbol: false,
        smooth: 0.15,
        connectNulls: false,
        lineStyle: {
          width: 1.75,
          color,
          type: s.dashed ? ('dashed' as const) : ('solid' as const),
        },
        itemStyle: { color },
        areaStyle: s.area
          ? {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: toRgba(color, tokens.isDark ? 0.28 : 0.22) },
                { offset: 1, color: toRgba(color, 0.01) },
              ]),
            }
          : undefined,
        markLine:
          idx === 0 && typeof thresholdLine === 'number'
            ? {
                silent: true,
                symbol: 'none',
                lineStyle: { color: tokens.danger, type: 'dashed' as const, width: 1 },
                data: [{ yAxis: thresholdLine }],
              }
            : undefined,
      };
    });

    instance.setOption(
      {
        animation: !reducedMotion && series.every((s) => s.data.length <= 120),
        animationDurationUpdate: reducedMotion ? 0 : 180,
        grid: {
          top: showLegend && series.length > 1 ? 28 : 10,
          right: 12,
          bottom: enableZoom ? 44 : showAxisLabels ? 24 : 8,
          left: showAxisLabels ? 48 : 8,
          containLabel: false,
        },
        tooltip: {
          trigger: 'axis',
          confine: true,
          backgroundColor: tokens.bgElevated,
          borderColor: tokens.borderSubtle,
          borderWidth: 1,
          padding: tokens.density.tooltipPaddingPx as [number, number],
          textStyle: {
            color: tokens.textPrimary,
            fontSize: 11,
            fontFamily: 'var(--dt-font-mono)',
          },
          formatter: (params: unknown) => {
            const list = Array.isArray(params) ? params : [];
            if (list.length === 0) {
              return '';
            }
            const first = list[0] as { axisValueLabel?: string };
            const rows = list
              .map((item) => {
                const entry = item as {
                  marker?: string;
                  seriesName?: string;
                  value?: number | null;
                };
                const rawVal = entry.value;
                const formatted =
                  typeof rawVal === 'number' && Number.isFinite(rawVal)
                    ? formatValue
                      ? formatValue(rawVal)
                      : `${rawVal.toFixed(1)}${unit}`
                    : '--';
                return `<div style="display:flex;justify-content:space-between;gap:14px;"><span>${entry.marker ?? ''}${entry.seriesName ?? ''}</span><strong style="font-variant-numeric:tabular-nums;">${formatted}</strong></div>`;
              })
              .join('');
            return `<div style="margin-bottom:4px;color:${tokens.textMuted};">${first.axisValueLabel ?? ''}</div>${rows}`;
          },
        },
        legend:
          showLegend && series.length > 1
            ? {
                top: 2,
                right: 8,
                itemWidth: 10,
                itemHeight: 6,
                itemGap: tokens.density.legendItemGapPx,
                textStyle: {
                  color: tokens.textSecondary,
                  fontSize: 11,
                },
              }
            : undefined,
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: labels as string[],
          axisLine: { lineStyle: { color: tokens.borderSubtle } },
          axisTick: { show: false },
          axisLabel: {
            show: showAxisLabels,
            color: tokens.textMuted,
            fontSize: 10,
            fontFamily: 'var(--dt-font-mono)',
          },
        },
        yAxis: {
          type: 'value',
          min,
          max,
          splitNumber: 4,
          splitLine: {
            lineStyle: {
              color: tokens.borderSubtle,
              type: 'dashed',
            },
          },
          axisLabel: {
            show: showAxisLabels,
            color: tokens.textMuted,
            fontSize: 10,
            fontFamily: 'var(--dt-font-mono)',
            formatter: (val: number) =>
              formatValue ? formatValue(val) : `${Math.round(val)}${unit}`,
          },
        },
        dataZoom: enableZoom
          ? [
              {
                type: 'inside',
                throttle: 60,
              },
              {
                type: 'slider',
                height: 18,
                bottom: 4,
                borderColor: tokens.borderSubtle,
                textStyle: { color: tokens.textMuted, fontSize: 10 },
              },
            ]
          : undefined,
        series: echartsSeries,
      },
      { notMerge: true },
    );
  }, [
    enableZoom,
    formatValue,
    isVisible,
    labels,
    max,
    min,
    reducedMotion,
    series,
    showAxisLabels,
    showLegend,
    themeRevision,
    thresholdLine,
    unit,
  ]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className={cn('w-full min-w-0 select-none', className)}
    />
  );
}
