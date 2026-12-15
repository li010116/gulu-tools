import { RealtimeChart, type RealtimeSeriesSpec } from './RealtimeChart';

export interface TimeSeriesChartProps {
  readonly timestamps: readonly number[];
  readonly series: readonly RealtimeSeriesSpec[];
  readonly height?: number;
  readonly min?: number;
  readonly max?: number;
  readonly unit?: string;
  readonly formatValue?: (val: number) => string;
  readonly enableZoom?: boolean;
  readonly locale?: string;
  readonly includeDate?: boolean;
  readonly className?: string;
}

export function TimeSeriesChart({
  timestamps,
  series,
  height = 240,
  min,
  max,
  unit,
  formatValue,
  enableZoom = true,
  locale,
  includeDate = false,
  className,
}: TimeSeriesChartProps) {
  const formatter = new Intl.DateTimeFormat(locale, {
    month: includeDate ? '2-digit' : undefined,
    day: includeDate ? '2-digit' : undefined,
    hour: '2-digit',
    minute: '2-digit',
    second: includeDate ? undefined : '2-digit',
    hour12: false,
  });

  const labels = timestamps.map((ts) => formatter.format(new Date(ts)));

  return (
    <RealtimeChart
      labels={labels}
      series={series}
      height={height}
      min={min}
      max={max}
      unit={unit}
      formatValue={formatValue}
      enableZoom={enableZoom}
      className={className}
    />
  );
}
