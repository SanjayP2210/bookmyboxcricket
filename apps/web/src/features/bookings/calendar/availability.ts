import {
  bookingSlotRuns,
  bookingSlots,
  bookingSlotsToUtc,
  minutesToTime,
  timeToMinutes,
  type BookingDto,
  type BookingSlot,
  type BookingSlotRules,
} from '@bookmyboxcricket/shared';

/**
 * Availability of one facility for one local day: the business's booking slots, back to back, each marked with what
 * occupies it, and the slots picked for a booking. Which bookings occupy the day comes from the API
 * (`GET /bookings/schedule`, slot-holding bookings only, so cancelled ones never block); this only lays them out. The
 * API checks every new booking again when it is created.
 */

const MINUTES_PER_DAY = 24 * 60;

/** `unavailable`: the local time does not exist that day (skipped by a clock change). */
export type SlotState = 'available' | 'booked' | 'unavailable';

export interface DaySlot extends BookingSlot {
  state: SlotState;
  /** The booking occupying the slot, or part of it, when booked. */
  booking: BookingDto | null;
}

/** Display groups for a day. Labels only: they never restrict when a booking may start or end. */
export const DAY_SECTIONS = [
  { key: 'late-night', label: 'Late night', fromMinutes: 0, toMinutes: 6 * 60 },
  { key: 'morning', label: 'Morning', fromMinutes: 6 * 60, toMinutes: 12 * 60 },
  { key: 'afternoon', label: 'Afternoon', fromMinutes: 12 * 60, toMinutes: 17 * 60 },
  { key: 'evening', label: 'Evening', fromMinutes: 17 * 60, toMinutes: 21 * 60 },
  { key: 'night', label: 'Night', fromMinutes: 21 * 60, toMinutes: MINUTES_PER_DAY },
] as const;

export interface DaySection {
  key: string;
  label: string;
  /** From the first slot's start to the last one's end. */
  fromTime: string;
  toTime: string;
  slots: DaySlot[];
}

function overlaps(booking: BookingDto, start: Date, end: Date): boolean {
  return new Date(booking.startAt).getTime() < end.getTime() && new Date(booking.endAt).getTime() > start.getTime();
}

/** Whether a slot of the day runs past midnight, so its state also depends on the next day's bookings. */
export function slotsReachNextDay(rules: BookingSlotRules): boolean {
  return bookingSlots(rules).some((slot) => slot.endMinutes > MINUTES_PER_DAY);
}

/** Two days' schedules as one list. A booking past midnight is in both; it is kept once. */
export function mergeSchedules(day: readonly BookingDto[], nextDay: readonly BookingDto[]): BookingDto[] {
  const ids = new Set(day.map((booking) => booking.id));
  return [...day, ...nextDay.filter((booking) => !ids.has(booking.id))];
}

/** A day of a facility, with the bookings known for it. They must include the next day's for times past midnight. */
interface FacilityDay {
  date: string;
  rules: BookingSlotRules;
  facilityId: string;
  bookings: readonly BookingDto[];
}

/**
 * The slots starting on a day, for a facility. A slot is booked when any booking of the facility overlaps it: one from
 * the night before, or an older one that covers only part of it.
 */
export function buildDaySlots({ date, rules, facilityId, bookings }: FacilityDay): DaySlot[] {
  const own = bookings.filter((booking) => booking.facility.id === facilityId);
  return bookingSlots(rules).map((slot) => {
    // The same check the API makes, so every available slot can be booked as it is.
    const span = bookingSlotsToUtc({ date, startTime: slot.startTime, endTime: slot.endTime }, rules);
    if (!span.ok) return { ...slot, state: 'unavailable', booking: null };
    const booking = own.find((candidate) => overlaps(candidate, span.startAt, span.endAt)) ?? null;
    return { ...slot, state: booking ? 'booked' : 'available', booking };
  });
}

/** The first known booking in the way of the picked times. A hint before submitting; the API makes the final check. */
export function findConflict(selection: BookingSlot, { date, rules, facilityId, bookings }: FacilityDay): BookingDto | null {
  const span = bookingSlotsToUtc({ date, startTime: selection.startTime, endTime: selection.endTime }, rules);
  if (!span.ok) return null;
  return bookings.find((booking) => booking.facility.id === facilityId && overlaps(booking, span.startAt, span.endAt)) ?? null;
}

// ── Picking slots ──────────────────────────────────────────────

const timesBetween = (startMinutes: number, endMinutes: number): BookingSlot => ({
  startMinutes,
  endMinutes,
  startTime: minutesToTime(startMinutes),
  endTime: minutesToTime(endMinutes),
});

/** Whether a slot of the day is one of those picked. */
export function isSlotSelected(slot: BookingSlot, selection: BookingSlot | null): boolean {
  return selection !== null && slot.startMinutes >= selection.startMinutes && slot.endMinutes <= selection.endMinutes;
}

/**
 * The picked times after clicking a free slot. They are always slots in a row:
 * - a slot right before or after the picked ones is added;
 * - a picked slot is removed. In the middle, the ones after it go too, so no gap is left;
 * - any other slot starts again from there.
 */
export function toggleSlot(selection: BookingSlot | null, slot: BookingSlot): BookingSlot | null {
  const alone = timesBetween(slot.startMinutes, slot.endMinutes);
  if (!selection) return alone;
  const { startMinutes, endMinutes } = selection;
  if (isSlotSelected(slot, selection)) {
    if (slot.startMinutes > startMinutes) return timesBetween(startMinutes, slot.startMinutes);
    return slot.endMinutes < endMinutes ? timesBetween(slot.endMinutes, endMinutes) : null;
  }
  if (slot.startMinutes === endMinutes) return timesBetween(startMinutes, slot.endMinutes);
  if (slot.endMinutes === startMinutes) return timesBetween(slot.startMinutes, endMinutes);
  return alone;
}

/**
 * The times after choosing another start in a form: the booking keeps its length when that is still whole slots, and
 * otherwise becomes one slot. Null when no slot starts then.
 */
export function timesFromStart(
  rules: BookingSlotRules,
  startTime: string,
  current: Pick<BookingSlot, 'startTime' | 'endTime'> | null,
): BookingSlot | null {
  const runs = bookingSlotRuns(rules, startTime);
  if (!current) return runs[0] ?? null;
  // As read on the clock: an end at or before the start is on the next day.
  const minutes = (timeToMinutes(current.endTime) ?? 0) - (timeToMinutes(current.startTime) ?? 0);
  const length = minutes > 0 ? minutes : minutes + MINUTES_PER_DAY;
  return runs.find((run) => run.endMinutes - run.startMinutes === length) ?? runs[0] ?? null;
}

// ── Display ────────────────────────────────────────────────────

/** Slots grouped into the display sections by their start; sections without any are dropped. */
export function groupIntoSections(slots: readonly DaySlot[]): DaySection[] {
  return DAY_SECTIONS.flatMap(({ key, label, fromMinutes, toMinutes }) => {
    const own = slots.filter((slot) => slot.startMinutes >= fromMinutes && slot.startMinutes < toMinutes);
    const [first] = own;
    const last = own.at(-1);
    return first && last ? [{ key, label, fromTime: first.startTime, toTime: minutesToTime(last.endMinutes), slots: own }] : [];
  });
}
