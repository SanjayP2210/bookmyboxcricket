import {
  addDaysToIsoDate,
  localDateTimeToUtc,
  localDayRange,
  minutesToTime,
  timeToMinutes,
  type BookingDto,
} from '@bookmyboxcricket/shared';

/**
 * Availability of one facility for one local day, as cells of the business's time step. Which bookings occupy the
 * day comes from the API (`GET /bookings/schedule`, slot-holding bookings only, so cancelled ones never block); this
 * only lays them out. The API still checks every new booking for overlaps when it is created.
 */

const MINUTES_PER_DAY = 24 * 60;

export type SlotState = 'available' | 'booked' | 'unavailable';

export interface DaySlot {
  /** Minutes after local midnight. */
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
  state: SlotState;
  /** The booking occupying this cell, when booked. */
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
  slots: DaySlot[];
}

function overlaps(booking: BookingDto, start: Date, end: Date): boolean {
  return new Date(booking.startAt).getTime() < end.getTime() && new Date(booking.endAt).getTime() > start.getTime();
}

/**
 * The day's cells for a facility. A cell is booked when a booking of that facility overlaps it (including one that
 * started the night before), and unavailable when its local time does not exist (skipped by a clock change).
 */
export function buildDaySlots({
  date,
  timeZone,
  stepMinutes,
  facilityId,
  bookings,
}: {
  date: string;
  timeZone: string;
  stepMinutes: number;
  facilityId: string;
  bookings: readonly BookingDto[];
}): DaySlot[] {
  const own = bookings.filter((booking) => booking.facility.id === facilityId);
  const dayEnd = localDayRange(date, timeZone).end;
  const slots: DaySlot[] = [];
  for (let start = 0; start < MINUTES_PER_DAY; start += stepMinutes) {
    const end = Math.min(start + stepMinutes, MINUTES_PER_DAY);
    const startAt = localDateTimeToUtc(date, minutesToTime(start), timeZone);
    const endAt = end === MINUTES_PER_DAY ? dayEnd : localDateTimeToUtc(date, minutesToTime(end), timeZone);
    const base = { startMinutes: start, endMinutes: end, startTime: minutesToTime(start), endTime: minutesToTime(end) };
    if (!startAt || !endAt) {
      slots.push({ ...base, state: 'unavailable', booking: null });
      continue;
    }
    const booking = own.find((candidate) => overlaps(candidate, startAt, endAt)) ?? null;
    slots.push({ ...base, state: booking ? 'booked' : 'available', booking });
  }
  return slots;
}

/** Cells grouped into the display sections; empty sections are dropped. */
export function groupIntoSections(slots: readonly DaySlot[]): DaySection[] {
  return DAY_SECTIONS.map((section) => ({
    key: section.key,
    label: section.label,
    slots: slots.filter((slot) => slot.startMinutes >= section.fromMinutes && slot.startMinutes < section.toMinutes),
  })).filter((section) => section.slots.length > 0);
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

export function isSlotSelected(slot: DaySlot, selection: SlotSelection | null): boolean {
  return selection !== null && slot.startMinutes >= selection.start && slot.startMinutes < selection.end;
}

/**
 * The selection after clicking an available cell: the first click picks one cell; a later cell extends the range
 * when every cell between is available; an earlier cell or a gap starts again; clicking the only selected cell clears
 * it, and clicking inside a range shortens it to end there.
 */
export function nextSelection(
  current: SlotSelection | null,
  clicked: DaySlot,
  slots: readonly DaySlot[],
): SlotSelection | null {
  const single = { start: clicked.startMinutes, end: clicked.endMinutes };
  if (clicked.state !== 'available') return current;
  if (!current) return single;
  if (clicked.startMinutes === current.start && current.end === clicked.endMinutes) return null;
  if (clicked.startMinutes < current.start) return single;
  const between = slots.filter((slot) => slot.startMinutes >= current.start && slot.startMinutes <= clicked.startMinutes);
  const contiguous = between.every((slot) => slot.state === 'available');
  return contiguous ? { start: current.start, end: clicked.endMinutes } : single;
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
