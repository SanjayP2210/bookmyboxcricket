import { formatPaise, type Paise } from '@bookmyboxcricket/shared';
import { ChartColumn } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState } from '@/components/ui/EmptyState';

export interface RevenuePoint {
  /** ISO date, YYYY-MM-DD */
  date: string;
  revenuePaise: Paise;
}

const SERIES_COLOR = '#059669'; // emerald-600, validated ≥3:1 against white
const AXIS_COLOR = '#64748b'; // slate-500
const GRID_COLOR = '#e2e8f0'; // slate-200

const dayFormatter = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

function formatDay(isoDate: string): string {
  return dayFormatter.format(new Date(`${isoDate}T00:00:00`));
}

/** Single-series daily collections trend. Renders an empty state until real data is supplied. */
export function RevenueTrendChart({ data }: { data: RevenuePoint[] }) {
  if (data.length === 0) {
    return (
      <EmptyState
        icon={ChartColumn}
        title="No collections in this period"
        description="Payments and refunds received in this period will appear here."
        className="h-72"
      />
    );
  }

  return (
    <div className="h-72" role="img" aria-label="Daily collections trend">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={SERIES_COLOR} stopOpacity={0.18} />
              <stop offset="100%" stopColor={SERIES_COLOR} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={GRID_COLOR} />
          <XAxis
            dataKey="date"
            tickFormatter={formatDay}
            tick={{ fill: AXIS_COLOR, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          <YAxis
            tickFormatter={(value: number) => formatPaise(value, { showDecimals: false })}
            tick={{ fill: AXIS_COLOR, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            width={80}
          />
          <Tooltip
            cursor={{ stroke: AXIS_COLOR, strokeDasharray: '3 3' }}
            formatter={(value) => [formatPaise(Number(value)), 'Net collected']}
            labelFormatter={(label) => formatDay(String(label))}
            contentStyle={{ borderRadius: 8, borderColor: GRID_COLOR, fontSize: 12 }}
          />
          <Area
            type="monotone"
            dataKey="revenuePaise"
            stroke={SERIES_COLOR}
            strokeWidth={2}
            fill="url(#revenueFill)"
            activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff' }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
