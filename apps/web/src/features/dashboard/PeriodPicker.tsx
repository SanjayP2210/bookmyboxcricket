import { Input, Select } from '@/components/ui/Input';
import { formatLocalDate } from '@/lib/format';
import { DASHBOARD_PERIOD_LABELS, DASHBOARD_PERIODS, presetRange, type ResolvedPeriod } from './dashboard-period';

/** "this month", or the custom dates, for hints such as "Starting this month". */
export function describePeriod({ period, from, to }: ResolvedPeriod): string {
  if (period !== 'custom') return DASHBOARD_PERIOD_LABELS[period].toLowerCase();
  return from === to ? formatLocalDate(from) : `${formatLocalDate(from)} – ${formatLocalDate(to)}`;
}

/** A preset period (relative to `today`, the business's date) or a custom from–to range. Used by the dashboard and reports. */
export function PeriodPicker({
  value,
  today,
  onChange,
}: {
  value: ResolvedPeriod;
  today: string;
  onChange: (next: ResolvedPeriod) => void;
}) {
  const changePreset = (selected: string) => {
    const period = DASHBOARD_PERIODS.find((p) => p === selected);
    if (!period) return;
    onChange(period === 'custom' ? { ...value, period } : presetRange(period, today));
  };
  const changeCustom = (changes: Partial<Pick<ResolvedPeriod, 'from' | 'to'>>) => {
    const next = { ...value, ...changes, period: 'custom' as const };
    if (next.from && next.to && next.from <= next.to) onChange(next);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
      <div className="max-sm:w-full sm:w-40">
        <Select aria-label="Period" value={value.period} onChange={(event) => changePreset(event.target.value)}>
          {DASHBOARD_PERIODS.map((period) => (
            <option key={period} value={period}>
              {DASHBOARD_PERIOD_LABELS[period]}
            </option>
          ))}
        </Select>
      </div>
      {value.period === 'custom' && (
        <>
          <div className="max-sm:min-w-36 max-sm:flex-1 sm:w-40">
            <Input
              type="date"
              aria-label="From date"
              value={value.from}
              max={value.to}
              onChange={(event) => changeCustom({ from: event.target.value })}
            />
          </div>
          <div className="max-sm:min-w-36 max-sm:flex-1 sm:w-40">
            <Input
              type="date"
              aria-label="To date"
              value={value.to}
              min={value.from}
              onChange={(event) => changeCustom({ to: event.target.value })}
            />
          </div>
        </>
      )}
    </div>
  );
}
