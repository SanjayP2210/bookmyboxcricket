import {
  addDaysToIsoDate,
  BOOKING_TIME_MARK_MINUTES,
  localDateTimeToUtc,
  localSlotToUtc,
  minutesToTime,
  timeOptions,
  timeToMinutes,
  type BookingDto,
  type SlotRules,
} from '@bookmyboxcricket/shared';

/**
 * Availability of one facility for one local day. A booking may start on any 30-minute mark, so there is one slot per
 * mark, each one of the business's booking intervals long: with 90 minutes, 10:00–11:30, 10:30–12:00, 11:00–12:30, …
 * Slots therefore overlap when the interval is longer than 30 minutes; they are the possible starts, not a partition of
 * the day. Which bookings occupy the day comes from the API (`GET /bookings/schedule`, slot-holding bookings only, so
 * cancelled ones never block); this only lays them out. The API checks every new booking again when it is created.
 */

const MINUTES_PER_DAY = 24 * 60;

/**
 * - `available`: one interval can be booked from this start.
 * - `booked`: a booking is under way at this start.
 * - `too-short`: free at this start, but a booking begins before one interval has passed.
 * - `unavailable`: the local time does not exist that day (skipped by a clock change).
 */
export type SlotState = 'available' | 'booked' | 'too-short' | 'unavailable';

export interface DaySlot {
  /** Minutes after local midnight. The end is past 1440 for a slot that ends the next day. */
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
  state: SlotState;
  /** The booking under way at the start (`booked`) or the next one, in the way (`too-short`). */
  booking: BookingDto | null;
  /** Minutes free from the start until that next booking, when `too-short`. */
  freeMinutes: number;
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
  /** The section's own times; slots are placed by their start, so the last ones may end later. */
  fromTime: string;
  toTime: string;
  /** Slots starting in the section. A booking appears once, not once per mark it covers. */
  slots: DaySlot[];
  availableCount: number;
  /** Bookings cover every start in the section. */
  fullyBooked: boolean;
}

function overlaps(booking: BookingDto, start: Date, end: Date): boolean {
  return new Date(booking.startAt).getTime() < end.getTime() && new Date(booking.endAt).getTime() > start.getTime();
}

/** Whether the day's last slots run past midnight, so their state also depends on the next day's bookings. */
export function slotsReachNextDay(stepMinutes: number): boolean {
  return stepMinutes > BOOKING_TIME_MARK_MINUTES;
}

/** Two days' schedules as one list. A booking past midnight is in both; it is kept once. */
export function mergeSchedules(day: readonly BookingDto[], nextDay: readonly BookingDto[]): BookingDto[] {
  const ids = new Set(day.map((booking) => booking.id));
  return [...day, ...nextDay.filter((booking) => !ids.has(booking.id))];
}

/**
 * The slots starting on a day, for a facility: one per 30-minute mark, each one interval long. Bookings count whether
 * they started that day or the night before. When `slotsReachNextDay`, `bookings` must include the next day's.
 */
export function buildDaySlots({
  date,
  rules,
  facilityId,
  bookings,
}: {
  date: string;
  rules: SlotRules;
  facilityId: string;
  bookings: readonly BookingDto[];
}): DaySlot[] {
  const own = bookings
    .filter((booking) => booking.facility.id === facilityId)
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  return timeOptions().map((startTime) => {
    const startMinutes = timeToMinutes(startTime) ?? 0;
    const endMinutes = startMinutes + rules.stepMinutes;
    const endTime = minutesToTime(endMinutes);
    const base = { startMinutes, endMinutes, startTime, endTime, booking: null, freeMinutes: 0 };

    const startAt = localDateTimeToUtc(date, startTime, rules.timeZone);
    if (!startAt) return { ...base, state: 'unavailable' };
    const current = own.find((booking) => new Date(booking.startAt) <= startAt && new Date(booking.endAt) > startAt);
    if (current) return { ...base, state: 'booked', booking: current };

    // The same check the API makes, so every available slot can be booked as it is.
    const span = localSlotToUtc({ date, startTime, endTime }, rules);
    if (!span.ok) return { ...base, state: 'unavailable' };
    const next = own.find((booking) => overlaps(booking, span.startAt, span.endAt));
    if (!next) return { ...base, state: 'available' };
    const freeMinutes = Math.round((new Date(next.startAt).getTime() - startAt.getTime()) / 60_000);
    return { ...base, state: 'too-short', booking: next, freeMinutes };
  });
}

/** Slots grouped into the display sections by their start, with each booking shown once in every section it covers. */
export function groupIntoSections(slots: readonly DaySlot[]): DaySection[] {
  return DAY_SECTIONS.map(({ key, label, fromMinutes, toMinutes }) => {
    const own = slots.filter((slot) => slot.startMinutes >= fromMinutes && slot.startMinutes < toMinutes);
    const isFirstOfBooking = (slot: DaySlot) =>
      own.find((other) => other.state === 'booked' && other.booking?.id === slot.booking?.id) === slot;
    return {
      key,
      label,
      fromTime: minutesToTime(fromMinutes),
      toTime: minutesToTime(toMinutes),
      slots: own.filter((slot) => slot.state !== 'booked' || isFirstOfBooking(slot)),
      availableCount: own.filter((slot) => slot.state === 'available').length,
      fullyBooked: own.every((slot) => slot.state === 'booked'),
    };
  });
}

/** A chosen time range in minutes after the booking date's midnight; `end` past 1440 means the next day. */
export interface SlotSelection {
  start: number;
  end: number;
}

/** The selection described by HH:mm start and end fields; an end at or before the start ends the next day. */
export function selectionFromTimes(startTime: string, endTime: string): SlotSelection | null {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start === null || end === null || start === end) return null;
  return { start, end: end < start ? end + MINUTES_PER_DAY : end };
}

export function selectionToTimes(selection: SlotSelection): { startTime: string; endTime: string } {
  return { startTime: minutesToTime(selection.start), endTime: minutesToTime(selection.end) };
}

/** Whether a slot begins a whole number of intervals after the selection's start (or at it). */
function isInStep(slot: DaySlot, selection: SlotSelection): boolean {
  const offset = slot.startMinutes - selection.start;
  return offset >= 0 && offset % (slot.endMinutes - slot.startMinutes) === 0;
}

/** Whether a slot is one of the intervals making up the selection. Others may overlap it without being part of it. */
export function isSlotSelected(slot: DaySlot, selection: SlotSelection | null): boolean {
  return selection !== null && slot.endMinutes <= selection.end && isInStep(slot, selection);
}

/** Whether clicking a slot would make the selection longer, rather than start a new one. */
export function extendsSelection(slot: DaySlot, selection: SlotSelection | null, slots: readonly DaySlot[]): boolean {
  return selection !== null && slot.endMinutes > selection.end && nextSelection(selection, slot, slots)?.start === selection.start;
}

/**
 * The selection after clicking an available slot. It always lasts a whole number of the business's booking intervals.
 * The first click picks that slot. A slot a whole number of intervals later extends the range to its end when all the
 * time between is free. Clicking the only selected slot clears it, and clicking one inside a longer range shortens it
 * to end with that slot. Any other slot starts again from there, so every 30-minute start stays one click away.
 */
export function nextSelection(
  current: SlotSelection | null,
  clicked: DaySlot,
  slots: readonly DaySlot[],
): SlotSelection | null {
  if (clicked.state !== 'available') return current;
  const single = { start: clicked.startMinutes, end: clicked.endMinutes };
  if (!current || !isInStep(clicked, current)) return single;
  if (single.start === current.start && single.end === current.end) return null;
  const upToClicked = slots.filter((slot) => slot.startMinutes <= clicked.startMinutes && isInStep(slot, current));
  return upToClicked.every((slot) => slot.state === 'available') ? { start: current.start, end: single.end } : single;
}

/**
 * The times after choosing another start in the form: the chosen end stays while it is still a whole number of
 * intervals later; otherwise (or if the new start is at or past it) the booking becomes one interval.
 */
export function timesFromStart(
  startTime: string,
  current: SlotSelection | null,
  stepMinutes: number,
): { startTime: string; endTime: string } {
  const start = timeToMinutes(startTime);
  if (start === null) return { startTime, endTime: '' };
  const length = current ? current.end - start : 0;
  const keepsEnd = length > 0 && length < MINUTES_PER_DAY && length % stepMinutes === 0;
  return { startTime, endTime: minutesToTime(start + (keepsEnd ? length : stepMinutes)) };
}

/**
 * The first known booking of a facility that overlaps a selection on a date, from the schedules of that day and the
 * next (for a range past midnight). A hint before submitting; the API makes the final check.
 */
export function findConflict({
  date,
  selection,
  timeZone,
  facilityId,
  bookings,
}: {
  date: string;
  selection: SlotSelection;
  timeZone: string;
  facilityId: string;
  bookings: readonly BookingDto[];
}): BookingDto | null {
  const at = (minutes: number) =>
    localDateTimeToUtc(minutes >= MINUTES_PER_DAY ? addDaysToIsoDate(date, 1) : date, minutesToTime(minutes), timeZone);
  const start = at(selection.start);
  const end = at(selection.end);
  if (!start || !end) return null;
  return bookings.find((booking) => booking.facility.id === facilityId && overlaps(booking, start, end)) ?? null;
}
