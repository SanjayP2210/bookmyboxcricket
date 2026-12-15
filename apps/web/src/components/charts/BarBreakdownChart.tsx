import { ChartColumn } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState } from '@/components/ui/EmptyState';

export interface BarPoint {
  /** Category label on the axis and in the tooltip, e.g. "Mon" or "18:00". */
  label: string;
  value: number;
}

const SERIES_COLOR = '#059669'; // emerald-600, as RevenueTrendChart; validated ≥3:1 against white
const AXIS_COLOR = '#64748b'; // slate-500
const GRID_COLOR = '#e2e8f0'; // slate-200

interface BarBreakdownChartProps {
  data: BarPoint[];
  /** Accessible name, e.g. "Bookings by weekday". Pair the chart with a table of the same numbers. */
  label: string;
  /** Tooltip series name, e.g. "Bookings". */
  seriesName: string;
  formatValue?: (value: number) => string;
  emptyTitle: string;
  emptyDescription: string;
}

/** Single-series bar chart for a breakdown by category. Empty state when every value is zero. */
export function BarBreakdownChart({
  data,
  label,
  seriesName,
  formatValue = (value) => value.toLocaleString('en-IN'),
  emptyTitle,
  emptyDescription,
}: BarBreakdownChartProps) {
  if (data.every((point) => point.value === 0)) {
    return <EmptyState icon={ChartColumn} title={emptyTitle} description={emptyDescription} className="h-64" />;
  }

  return (
    <div className="h-64" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={GRID_COLOR} />
          <XAxis dataKey="label" tick={{ fill: AXIS_COLOR, fontSize: 12 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
          <YAxis
            allowDecimals={false}
            tickFormatter={formatValue}
            tick={{ fill: AXIS_COLOR, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            width={56}
          />
          <Tooltip
            cursor={{ fill: '#f1f5f9' }}
            formatter={(value) => [formatValue(Number(value)), seriesName]}
            contentStyle={{ borderRadius: 8, borderColor: GRID_COLOR, fontSize: 12 }}
          />
          <Bar dataKey="value" fill={SERIES_COLOR} radius={[4, 4, 0, 0]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
