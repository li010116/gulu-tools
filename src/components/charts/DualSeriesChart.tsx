import { RealtimeChart } from './RealtimeChart';

export interface DualSeriesChartProps {
  readonly labels: readonly string[];
  readonly primaryName: string;
  readonly primaryData: readonly (number | null)[];
  readonly secondaryName: string;
  readonly secondaryData: readonly (number | null)[];
  readonly primaryColor?: string;
  readonly secondaryColor?: string;
  readonly height?: number;
  readonly formatValue?: (val: number) => string;
  readonly unit?: string;
  readonly enableZoom?: boolean;
  readonly className?: string;
}

export function DualSeriesChart({
  labels,
  primaryName,
  primaryData,
  secondaryName,
  secondaryData,
  primaryColor,
  secondaryColor,
  height = 200,
  formatValue,
  unit = '',
  enableZoom = false,
  className,
}: DualSeriesChartProps) {
  return (
    <RealtimeChart
      labels={labels}
      height={height}
      min={0}
      unit={unit}
      formatValue={formatValue}
      enableZoom={enableZoom}
      className={className}
      series={[
        {
          id: 'primary',
          name: primaryName,
          data: primaryData,
          color: primaryColor,
          area: true,
        },
        {
          id: 'secondary',
          name: secondaryName,
          data: secondaryData,
          color: secondaryColor,
          area: true,
        },
      ]}
    />
  );
}
