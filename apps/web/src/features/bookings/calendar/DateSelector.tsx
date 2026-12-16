import { addDaysToIsoDate } from '@bookmyboxcricket/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';

const STRIP_DAYS = 14;
const PAGE_DAYS = 7;
/** Days shown before the selected one when the strip moves to it. */
const LEAD_DAYS = 2;

// Calendar dates are already in the business's timezone: format them in UTC so the browser's zone never shifts them.
const weekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const monthFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' });
const longFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function toUtcDate(date: string): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

interface DateSelectorProps {
  value: string;
  /** Today in the business's timezone. */
  today: string;
  onChange: (date: string) => void;
}

/** A scrollable strip of days with paging, a jump to today and a date picker for any other day. */
export function DateSelector({ value, today, onChange }: DateSelectorProps) {
  const [stripStart, setStripStart] = useState(() => addDaysToIsoDate(value, -LEAD_DAYS));
  const [placedValue, setPlacedValue] = useState(value);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);

  // When the day is chosen from elsewhere (the picker or "Today") and is off the strip, move the strip to it.
  // Paging with the arrows alone leaves the selected day where it is.
  if (value !== placedValue) {
    setPlacedValue(value);
    if (value < stripStart || value > addDaysToIsoDate(stripStart, STRIP_DAYS - 1)) {
      setStripStart(addDaysToIsoDate(value, -LEAD_DAYS));
    }
  }

  // On narrow screens, scroll the selected day into the middle of the strip.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const selected = selectedRef.current;
    if (!scroller || !selected) return;
    scroller.scrollLeft = selected.offsetLeft - scroller.clientWidth / 2 + selected.clientWidth / 2;
  }, [value, stripStart]);

  const days = Array.from({ length: STRIP_DAYS }, (_, index) => addDaysToIsoDate(stripStart, index));

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm mobile-app:text-base font-semibold text-slate-900" aria-live="polite">
          {longFormatter.format(toUtcDate(value))}
        </p>
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="sm" disabled={value === today} onClick={() => onChange(today)}>
            Today
          </Button>
          <Input
            type="date"
            aria-label="Go to date"
            className="h-8 w-38 text-xs mobile-app:w-42"
            value={value}
            onChange={(event) => event.target.value && onChange(event.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="px-1.5"
          aria-label="Earlier dates"
          onClick={() => setStripStart((start) => addDaysToIsoDate(start, -PAGE_DAYS))}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <div ref={scrollerRef} className="relative flex min-w-0 flex-1 gap-1.5 overflow-x-auto scroll-smooth pb-1" role="group" aria-label="Dates">
          {days.map((day) => {
            const selected = day === value;
            const date = toUtcDate(day);
            return (
              <button
                key={day}
                ref={selected ? selectedRef : undefined}
                type="button"
                aria-pressed={selected}
                aria-label={longFormatter.format(date)}
                onClick={() => onChange(day)}
                className={cn(
                  'flex w-14 shrink-0 flex-col items-center rounded-lg py-1.5 transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600',
                  selected
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 ring-1 ring-slate-200 ring-inset hover:bg-emerald-50',
                )}
              >
                <span className={cn('text-[11px] font-medium uppercase', selected ? 'text-emerald-100' : 'text-slate-500')}>
                  {weekdayFormatter.format(date)}
                </span>
                <span className="text-lg leading-6 font-semibold tabular-nums">{date.getUTCDate()}</span>
                <span className={cn('text-[11px]', selected ? 'text-emerald-100' : 'text-slate-500')}>
                  {day === today ? 'Today' : monthFormatter.format(date)}
                </span>
              </button>
            );
          })}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="px-1.5"
          aria-label="Later dates"
          onClick={() => setStripStart((start) => addDaysToIsoDate(start, PAGE_DAYS))}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
