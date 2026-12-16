import { addDaysToIsoDate } from '@bookmyboxcricket/shared';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { formatLocalDate } from '@/lib/format';

export interface DateRange {
  from: string | undefined;
  to: string | undefined;
}

function describe({ from, to }: DateRange, today: string): string {
  if (from && from === to) return formatLocalDate(from);
  if (from && to) return `${formatLocalDate(from)} – ${formatLocalDate(to)}`;
  if (from) return from === today ? 'Today onwards' : `From ${formatLocalDate(from)}`;
  return to ? `Up to ${formatLocalDate(to)}` : 'All dates';
}

interface DayNavigatorProps extends DateRange {
  /** Today in the business's timezone. */
  today: string;
  onChange: (range: DateRange) => void;
}

/** Moves the mobile bookings list day by day, to a picked day, or to the common ranges. */
export function DayNavigator({ from, to, today, onChange }: DayNavigatorProps) {
  const singleDay = from && from === to ? from : undefined;
  const tomorrow = addDaysToIsoDate(today, 1);
  const showDay = (day: string) => onChange({ from: day, to: day });
  const step = (days: number) => showDay(addDaysToIsoDate(singleDay ?? from ?? today, days));
  const presets = [
    { label: 'Upcoming', range: { from: today, to: undefined } },
    { label: 'Today', range: { from: today, to: today } },
    { label: 'Tomorrow', range: { from: tomorrow, to: tomorrow } },
    { label: 'All', range: { from: undefined, to: undefined } },
  ];

  return (
    <div className="mb-3 space-y-2">
      <div role="group" aria-label="Dates" className="grid grid-cols-4 gap-1 rounded-xl bg-slate-200/70 p-1">
        {presets.map(({ label, range }) => {
          const active = range.from === from && range.to === to;
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(range)}
              className={cn(
                'h-11 rounded-lg px-0.5 text-sm max-[22rem]:text-xs font-medium focus-visible:outline-2 focus-visible:outline-emerald-600',
                active ? 'bg-brand-navy text-white shadow-sm' : 'text-slate-600',
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" aria-label="Previous day" onClick={() => step(-1)}>
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Button>
        {/* The date input lies invisibly over the label, so a tap opens the device's own date picker. */}
        <div className="relative flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-white px-3 text-sm font-semibold text-slate-900 shadow-sm ring-1 ring-slate-300 ring-inset focus-within:ring-2 focus-within:ring-emerald-600">
          <CalendarDays className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span className="line-clamp-2 min-w-0 text-center" aria-live="polite">
            {describe({ from, to }, today)}
          </span>
          <input
            type="date"
            aria-label="Go to date"
            className="absolute inset-0 size-full cursor-pointer text-base opacity-0"
            value={singleDay ?? ''}
            onChange={(event) => event.target.value && showDay(event.target.value)}
            onClick={(event) => {
              // Desktop browsers open the picker only from its icon, which is invisible here.
              try {
                event.currentTarget.showPicker();
              } catch {
                // Not supported or not allowed: the field can still be typed into.
              }
            }}
          />
        </div>
        <Button variant="secondary" size="sm" aria-label="Next day" onClick={() => step(1)}>
          <ChevronRight className="size-5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
