import type { BookingSlot } from '@bookmyboxcricket/shared';
import { cn } from '@/lib/cn';
import { groupIntoSections, isSlotSelected, type DaySlot } from './availability';

const LEGEND = [
  { label: 'Available', swatch: 'bg-emerald-50 ring-emerald-300' },
  { label: 'Selected', swatch: 'bg-emerald-600 ring-emerald-600' },
  { label: 'Booked', swatch: 'bg-rose-50 ring-rose-200' },
  { label: 'Unavailable', swatch: 'bg-slate-100 ring-slate-200' },
] as const;

export function AvailabilityLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Legend">
      {LEGEND.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={cn('size-3 rounded ring-1 ring-inset', item.swatch)} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const slotBase = 'flex min-h-14 min-w-0 flex-col justify-center rounded-lg px-2.5 py-1.5 text-left';

interface AvailabilitySlotProps {
  slot: DaySlot;
  selected: boolean;
  onSelect: (slot: DaySlot) => void;
}

/** One slot of the day: a button when it can be booked, plain text when booked or unavailable. */
export function AvailabilitySlot({ slot, selected, onSelect }: AvailabilitySlotProps) {
  const time = (
    <span className="text-xs font-semibold tabular-nums mobile-app:text-sm">
      {slot.startTime}–{slot.endTime}
    </span>
  );

  // The smallest text of the calendar is a little larger on phones.
  const note = 'text-[11px] mobile-app:text-xs';

  if (slot.state === 'booked' && slot.booking) {
    const { booking } = slot;
    return (
      <div
        className={cn(slotBase, 'bg-rose-50 text-rose-900 ring-1 ring-rose-200 ring-inset')}
        title={`${booking.reference} · ${booking.customer.name} · ${booking.local.startTime}–${booking.local.endTime}`}
      >
        {time}
        <span className={cn(note, 'line-clamp-2 font-medium wrap-anywhere lg:line-clamp-1')}>{booking.customer.name}</span>
        <span className={cn(note, 'break-keep text-rose-700/80 lg:truncate')}>Booked · {booking.reference}</span>
      </div>
    );
  }

  if (slot.state !== 'available') {
    return (
      <div
        className={cn(slotBase, 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 ring-inset')}
        title="This time does not exist on this date"
      >
        {time}
        <span className={note}>Unavailable</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${slot.startTime} to ${slot.endTime}, ${selected ? 'selected' : 'available'}`}
      onClick={() => onSelect(slot)}
      className={cn(
        slotBase,
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600',
        selected
          ? 'bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-600 ring-inset'
          : 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 ring-inset hover:bg-emerald-100 hover:ring-emerald-400',
      )}
    >
      {time}
      <span className={cn(note, 'font-medium', selected ? 'text-emerald-100' : 'text-emerald-700')}>
        {selected ? 'Selected' : 'Available'}
      </span>
    </button>
  );
}

function availabilityText(slots: readonly DaySlot[]): string {
  const free = slots.filter((slot) => slot.state === 'available').length;
  if (free > 0) return `${free} free`;
  return slots.every((slot) => slot.state === 'booked') ? 'Fully booked' : 'None free';
}

interface AvailabilityGridProps {
  slots: readonly DaySlot[];
  /** The times picked: one slot, or several in a row. */
  selection: BookingSlot | null;
  onSelect: (slot: DaySlot) => void;
}

/** The day's slots by section, each section with its number of free slots. */
export function AvailabilityGrid({ slots, selection, onSelect }: AvailabilityGridProps) {
  return (
    <div className="space-y-5">
      {groupIntoSections(slots).map((section) => (
        <section key={section.key} aria-labelledby={`section-${section.key}`}>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h3 id={`section-${section.key}`} className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {section.label}
              <span className="ml-2 font-normal tracking-normal normal-case">
                {section.fromTime}–{section.toTime}
              </span>
            </h3>
            <span className="text-xs text-slate-500">{availabilityText(section.slots)}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-3 sm:grid-cols-4 xl:grid-cols-6">
            {section.slots.map((slot) => (
              <AvailabilitySlot
                key={slot.startMinutes}
                slot={slot}
                selected={isSlotSelected(slot, selection)}
                onSelect={onSelect}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
