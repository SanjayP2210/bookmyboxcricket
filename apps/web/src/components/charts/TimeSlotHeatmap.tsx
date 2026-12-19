import { HEATMAP_DAY_LABELS, HEATMAP_DAYS, type BookingTimeSlotPerformanceDto, type HeatmapDay, type TimeSlotCell } from '@bookmyboxcricket/shared';

/** Five steps of one hue, light to dark; zero is its own neutral swatch. Text flips to white from step 3. */
const STEPS = [
  { className: 'bg-emerald-100 text-emerald-900', swatch: '#d1fae5' },
  { className: 'bg-emerald-300 text-emerald-950', swatch: '#6ee7b7' },
  { className: 'bg-emerald-500 text-white', swatch: '#10b981' },
  { className: 'bg-emerald-700 text-white', swatch: '#047857' },
  { className: 'bg-emerald-900 text-white', swatch: '#064e3b' },
] as const;

const DAY_SHORT: Record<HeatmapDay, string> = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun' };

/** 0 → "12 AM", 13 → "1 PM"; 24 → "12 AM". */
export function formatHour(hour: number): string {
  const normalized = hour % 24;
  const suffix = normalized < 12 ? 'AM' : 'PM';
  return `${normalized % 12 === 0 ? 12 : normalized % 12} ${suffix}`;
}

export function formatBookedMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} h` : '', rest > 0 || hours === 0 ? `${rest} min` : ''].filter(Boolean).join(' ');
}

/** The step for a booking count, relative to the busiest cell of the period. Null for no bookings. */
export function intensityStep(bookings: number, maxBookings: number): number | null {
  if (bookings <= 0 || maxBookings <= 0) return null;
  return Math.min(STEPS.length - 1, Math.floor((bookings / maxBookings) * STEPS.length - 1e-9));
}

/** The hours worth showing: from the first to the last with any booking activity. */
export function activeHours(cells: readonly TimeSlotCell[]): number[] {
  const hours = cells.filter((cell) => cell.bookings > 0 || cell.bookedMinutes > 0).map((cell) => cell.hour);
  if (hours.length === 0) return [];
  const first = Math.min(...hours);
  return Array.from({ length: Math.max(...hours) - first + 1 }, (_, index) => first + index);
}

const countText = (bookings: number) => `${bookings} ${bookings === 1 ? 'booking' : 'bookings'}`;

/**
 * Days across, local hours down. Colour is relative to the busiest cell of the period; every cell shows its count.
 * Scrolls sideways on narrow screens with the hour labels pinned.
 */
export function TimeSlotHeatmap({ data, periodText }: { data: BookingTimeSlotPerformanceDto; periodText: string }) {
  const hours = activeHours(data.cells);
  const cellAt = (day: HeatmapDay, hour: number) => data.cells.find((cell) => cell.day === day && cell.hour === hour);

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] border-separate border-spacing-1 text-xs" aria-label="Bookings by weekday and hour">
          <thead>
            <tr>
              <td className="sticky left-0 bg-white" />
              {HEATMAP_DAYS.map((day) => (
                <th key={day} scope="col" className="pb-1 font-medium text-slate-500" abbr={HEATMAP_DAY_LABELS[day]}>
                  {DAY_SHORT[day]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hours.map((hour) => (
              <tr key={hour}>
                <th scope="row" className="sticky left-0 z-10 w-20 bg-white pr-2 text-right font-medium whitespace-nowrap text-slate-500">
                  {formatHour(hour)}
                </th>
                {HEATMAP_DAYS.map((day) => {
                  const cell = cellAt(day, hour);
                  const bookings = cell?.bookings ?? 0;
                  const step = intensityStep(bookings, data.maxBookings);
                  const detail = `${HEATMAP_DAY_LABELS[day]}, ${formatHour(hour)} – ${formatHour(hour + 1)}`;
                  return (
                    <td key={day} className="group relative p-0">
                      <div
                        tabIndex={0}
                        role="img"
                        aria-label={`${detail}: ${countText(bookings)}, ${formatBookedMinutes(cell?.bookedMinutes ?? 0)} booked`}
                        className={`flex h-9 items-center justify-center rounded font-medium tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                          step === null ? 'border border-slate-200 bg-slate-50 text-slate-400' : (STEPS[step]?.className ?? '')
                        }`}
                      >
                        {bookings}
                      </div>
                      <div
                        role="presentation"
                        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden w-max -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 shadow-md group-focus-within:block group-hover:block"
                      >
                        <p className="font-semibold text-slate-900">{detail}</p>
                        <p>{countText(bookings)}</p>
                        <p>{formatBookedMinutes(cell?.bookedMinutes ?? 0)} booked</p>
                        <p className="text-slate-500">{periodText}</p>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>Low</span>
        <span className="flex gap-0.5" aria-hidden="true">
          <span className="size-4 rounded border border-slate-200 bg-slate-50" />
          {STEPS.map((step) => (
            <span key={step.swatch} className="size-4 rounded" style={{ backgroundColor: step.swatch }} />
          ))}
        </span>
        <span>High</span>
        <span className="ml-auto">Colour is relative to the busiest slot ({countText(data.maxBookings)}). Hours are in {data.timeZone}.</span>
      </div>
    </div>
  );
}
