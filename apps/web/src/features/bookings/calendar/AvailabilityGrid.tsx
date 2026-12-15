import { cn } from '@/lib/cn';
import { formatDuration } from '../import/import-helpers';
import {
  extendsSelection,
  groupIntoSections,
  isSlotSelected,
  type DaySection,
  type DaySlot,
  type SlotSelection,
} from './availability';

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
const timeText = 'text-xs font-semibold tabular-nums';

interface AvailabilitySlotProps {
  date: string;
  slot: DaySlot;
  selected: boolean;
  /** Clicking it makes the current selection longer. */
  extendsCurrent: boolean;
  onSelect: (slot: DaySlot) => void;
}

/**
 * One entry of the day: a button for a start that can be booked, or plain text for a booking (with its own times) and
 * for a start that cannot be used.
 */
export function AvailabilitySlot({ date, slot, selected, extendsCurrent, onSelect }: AvailabilitySlotProps) {
  const { booking } = slot;
  if (slot.state === 'booked' && booking) {
    const { local } = booking;
    const range = `${local.startTime}–${local.endTime}`;
    return (
      <div
        className={cn(slotBase, 'bg-rose-50 text-rose-900 ring-1 ring-rose-200 ring-inset')}
        title={`${booking.reference} · ${booking.customer.name} · ${range}`}
      >
        <span className={timeText}>{range}</span>
        <span className="truncate text-[11px] font-medium">{booking.customer.name}</span>
        <span className="truncate text-[11px] text-rose-700/80">Booked · {booking.reference}</span>
        {local.date < date && <span className="truncate text-[11px] text-rose-700/80">Previous day</span>}
      </div>
    );
  }

  if (slot.state !== 'available') {
    return (
      <div
        className={cn(slotBase, 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 ring-inset')}
        title={
          booking
            ? `Too short for a booking: ${booking.reference} starts at ${booking.local.startTime}`
            : 'This time does not exist on this date'
        }
      >
        <span className={timeText}>{slot.startTime}</span>
        <span className="text-[11px]">{booking ? `Only ${formatDuration(slot.freeMinutes)} free` : 'Unavailable'}</span>
      </div>
    );
  }

  const state = selected ? 'selected' : extendsCurrent ? 'available, extends the booking' : 'available';
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${slot.startTime} to ${slot.endTime}, ${state}`}
      onClick={() => onSelect(slot)}
      className={cn(
        slotBase,
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600',
        selected
          ? 'bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-600 ring-inset'
          : 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 ring-inset hover:bg-emerald-100 hover:ring-emerald-400',
      )}
    >
      <span className={timeText}>
        {slot.startTime}–{slot.endTime}
      </span>
      <span className={cn('text-[11px] font-medium', selected ? 'text-emerald-100' : 'text-emerald-700')}>
        {selected ? 'Selected' : extendsCurrent ? `Extend to ${slot.endTime}` : 'Available'}
      </span>
    </button>
  );
}

function availabilityText(section: DaySection): string {
  if (section.fullyBooked) return 'Fully booked';
  if (section.availableCount === 0) return 'No free start times';
  return `${section.availableCount} free start ${section.availableCount === 1 ? 'time' : 'times'}`;
}

interface AvailabilityGridProps {
  date: string;
  slots: readonly DaySlot[];
  selection: SlotSelection | null;
  onSelect: (slot: DaySlot) => void;
}

/** The day's slots and bookings by section, each section with its number of free starts. */
export function AvailabilityGrid({ date, slots, selection, onSelect }: AvailabilityGridProps) {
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
            <span className="text-xs text-slate-500">{availabilityText(section)}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-3 sm:grid-cols-4 xl:grid-cols-6">
            {section.slots.map((slot) => (
              <AvailabilitySlot
                key={slot.startMinutes}
                date={date}
                slot={slot}
                selected={isSlotSelected(slot, selection)}
                extendsCurrent={extendsSelection(slot, selection, slots)}
                onSelect={onSelect}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
