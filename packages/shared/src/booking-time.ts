import { TZDate } from '@date-fns/tz';

/**
 * Booking times. Instants are stored in UTC; people enter and read them as wall-clock times in the business's
 * timezone. Rules (approved 2026-12-15):
 * - New bookings and reschedules take one or more of the business's slots in a row (`bookingSlots`). Slots are back to
 *   back, each one booking interval long (30, 60, 90, 120, 150 or 180 minutes), counted from the business's first slot
 *   time.
 * - Imports are not held to the slots (`localSlotToUtc` alone): start and end fall on 30-minute marks and the booking
 *   lasts a whole number of intervals, from any start.
 * - An end at or before the start means the booking ends the next day (22:00 → 01:00 is 3 hours), as in imports.
 *   Equal times are rejected: a 0- or 24-hour booking is ambiguous. So a booking lasts less than 24 hours.
 * - Past dates are allowed.
 * - Local times that do not exist (skipped by a daylight-saving change) are rejected.
 */

export const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
export const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 24 * 60;

/**
 * The marks every booking time falls on. A platform granularity (the shortest interval a business can choose), not the
 * length of a slot: that is the business's interval.
 */
export const BOOKING_TIME_MARK_MINUTES = 30;

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Minutes after midnight for HH:mm, or null. */
export function timeToMinutes(time: string): number | null {
  const match = TIME_OF_DAY_PATTERN.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** "30 minutes", "1 hour", "1 hour 30 minutes", "2 hours". */
export function formatBookingInterval(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  if (rest > 0 || hours === 0) parts.push(`${rest} ${rest === 1 ? 'minute' : 'minutes'}`);
  return parts.join(' ');
}

export function minutesToTime(minutes: number): string {
  const normalized = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

/** The calendar date `days` after a YYYY-MM-DD date. */
export function addDaysToIsoDate(date: string, days: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * The UTC instant of a local date and time in a timezone, or null when that local time does not exist there
 * (skipped by a daylight-saving change). Expects a valid date and HH:mm.
 */
export function localDateTimeToUtc(date: string, time: string, timeZone: string): Date | null {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const minutes = timeToMinutes(time);
  if (minutes === null) return null;
  const local = new TZDate(year, month - 1, day, Math.floor(minutes / 60), minutes % 60, timeZone);
  // A skipped local time comes back shifted (e.g. 02:30 → 03:30): it does not exist.
  if (local.getFullYear() !== year || local.getMonth() !== month - 1 || local.getDate() !== day) return null;
  if (local.getHours() * 60 + local.getMinutes() !== minutes) return null;
  return new Date(local.getTime());
}

/** An instant as a local date (YYYY-MM-DD) and time (HH:mm) in a timezone. */
export function toLocalDateTime(instant: Date | string, timeZone: string): { date: string; time: string } {
  const local = new TZDate(new Date(instant).getTime(), timeZone);
  const date = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
  return { date, time: minutesToTime(local.getHours() * 60 + local.getMinutes()) };
}

/** Today's date in a timezone. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  return toLocalDateTime(now, timeZone).date;
}

/** The UTC instants where a local day starts and the next one starts: [start, end). */
export function localDayRange(date: string, timeZone: string): { start: Date; end: Date } {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const start = new Date(new TZDate(year, month - 1, day, 0, 0, timeZone).getTime());
  const next = addDaysToIsoDate(date, 1).split('-').map(Number);
  const end = new Date(new TZDate(next[0] ?? 0, (next[1] ?? 1) - 1, next[2] ?? 1, 0, 0, timeZone).getTime());
  return { start, end };
}

export interface LocalSlot {
  /** The date the booking starts, YYYY-MM-DD. */
  date: string;
  startTime: string;
  endTime: string;
}

/** The rules every booking of a business meets, imported ones included. */
export interface SlotRules {
  timeZone: string;
  /** The business's booking interval. A booking lasts a whole number of these. */
  stepMinutes: number;
}

/** The rules for new bookings and reschedules. The calendar, the forms and the API all use these, so they agree. */
export interface BookingSlotRules extends SlotRules {
  /** When the business's first slot of the day starts, HH:mm. The other slots are counted from it. */
  firstSlotTime: string;
}

/** A time a business can be booked, the same every day: one slot, or several in a row. */
export interface BookingSlot {
  /** Minutes after local midnight. The end is past 1440 when it is on the next day. */
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
}

export type SlotResult =
  | { ok: true; startAt: Date; endAt: Date; endsNextDay: boolean; durationMinutes: number }
  | { ok: false; field: keyof LocalSlot; message: string };

/**
 * A business's slots, by start time: back to back from the first slot time for 24 hours, each one interval long. With
 * 90 minutes from 10:00: 10:00–11:30, 11:30–13:00, … Slots after midnight are listed by the time they start. Only whole
 * slots are offered, so when the interval does not divide 24 hours (150 minutes) the time left before the next day's
 * first slot cannot be booked.
 */
export function bookingSlots({ stepMinutes, firstSlotTime }: Pick<BookingSlotRules, 'stepMinutes' | 'firstSlotTime'>): BookingSlot[] {
  const first = timeToMinutes(firstSlotTime);
  if (first === null || stepMinutes <= 0) return [];
  return Array.from({ length: Math.floor(MINUTES_PER_DAY / stepMinutes) }, (_, index) => {
    const startMinutes = (first + index * stepMinutes) % MINUTES_PER_DAY;
    const endMinutes = startMinutes + stepMinutes;
    return { startMinutes, endMinutes, startTime: minutesToTime(startMinutes), endTime: minutesToTime(endMinutes) };
  }).sort((a, b) => a.startMinutes - b.startMinutes);
}

/**
 * Every booking that can start at `startTime`, shortest first: the slot starting then, then that slot with the next one,
 * and so on while each follows the last without a gap and the booking stays under 24 hours. Empty when no slot starts
 * then.
 */
export function bookingSlotRuns(rules: Pick<BookingSlotRules, 'stepMinutes' | 'firstSlotTime'>, startTime: string): BookingSlot[] {
  const byStart = new Map(bookingSlots(rules).map((slot) => [slot.startTime, slot]));
  const first = byStart.get(startTime);
  const runs: BookingSlot[] = [];
  for (let last = first; first && last; last = byStart.get(last.endTime)) {
    const length = (runs.length + 1) * rules.stepMinutes;
    if (length >= MINUTES_PER_DAY) break;
    runs.push({ ...first, endMinutes: first.startMinutes + length, endTime: last.endTime });
  }
  return runs;
}

/**
 * Validates the times of a new or moved booking, which must be one or more of the business's slots in a row. Returns its
 * UTC times.
 */
export function bookingSlotsToUtc(slot: LocalSlot, rules: BookingSlotRules): SlotResult {
  if (slot.startTime === slot.endTime && timeToMinutes(slot.startTime) !== null) {
    return { ok: false, field: 'endTime', message: 'A booking must be shorter than 24 hours and cannot end when it starts' };
  }
  const result = localSlotToUtc(slot, { timeZone: rules.timeZone, stepMinutes: BOOKING_TIME_MARK_MINUTES });
  if (!result.ok) return result;

  const length = formatBookingInterval(rules.stepMinutes);
  const examples = (slots: BookingSlot[]) => slots.slice(0, 2).map(({ startTime, endTime }) => `${startTime}–${endTime}`).join(' or ');
  const runs = bookingSlotRuns(rules, slot.startTime);
  if (runs.length === 0) {
    return {
      ok: false,
      field: 'startTime',
      message: `No booking slot starts at ${slot.startTime}. Slots last ${length}, e.g. ${examples(bookingSlots(rules))}`,
    };
  }
  if (!runs.some((run) => run.endTime === slot.endTime)) {
    return { ok: false, field: 'endTime', message: `Bookings take whole slots of ${length}, e.g. ${examples(runs)}` };
  }
  return result;
}

/**
 * Validates local times against the rules every booking meets and returns their UTC start and end. Imports use this;
 * new bookings and reschedules use `bookingSlotsToUtc`, which also requires the business's slots.
 */
export function localSlotToUtc(slot: LocalSlot, rules: SlotRules): SlotResult {
  if (!isIsoDate(slot.date)) return { ok: false, field: 'date', message: 'Enter a valid date' };
  const startMinutes = timeToMinutes(slot.startTime);
  if (startMinutes === null) return { ok: false, field: 'startTime', message: 'Enter the start time as HH:mm' };
  const endMinutes = timeToMinutes(slot.endTime);
  if (endMinutes === null) return { ok: false, field: 'endTime', message: 'Enter the end time as HH:mm' };

  if (startMinutes % BOOKING_TIME_MARK_MINUTES !== 0) {
    return { ok: false, field: 'startTime', message: 'Start times are on the hour or half hour, e.g. 20:00 or 20:30' };
  }
  if (endMinutes % BOOKING_TIME_MARK_MINUTES !== 0) {
    return { ok: false, field: 'endTime', message: 'End times are on the hour or half hour, e.g. 22:00 or 22:30' };
  }
  if (startMinutes === endMinutes) {
    return { ok: false, field: 'endTime', message: 'The end time must differ from the start time' };
  }
  // The length as read on the clock, which is what people choose (and what imports give).
  const interval = rules.stepMinutes;
  const clockMinutes = endMinutes > startMinutes ? endMinutes - startMinutes : endMinutes + MINUTES_PER_DAY - startMinutes;
  if (clockMinutes % interval !== 0) {
    return {
      ok: false,
      field: 'endTime',
      message:
        `Bookings last a multiple of ${formatBookingInterval(interval)} (the business's booking interval), ` +
        `e.g. ${slot.startTime}–${minutesToTime(startMinutes + interval)} or ${slot.startTime}–${minutesToTime(startMinutes + 2 * interval)}`,
    };
  }

  const endsNextDay = endMinutes < startMinutes;
  const startAt = localDateTimeToUtc(slot.date, slot.startTime, rules.timeZone);
  if (!startAt) return { ok: false, field: 'startTime', message: 'This time does not exist on that date (clock change)' };
  const endAt = localDateTimeToUtc(endsNextDay ? addDaysToIsoDate(slot.date, 1) : slot.date, slot.endTime, rules.timeZone);
  if (!endAt) return { ok: false, field: 'endTime', message: 'This time does not exist on that date (clock change)' };

  return {
    ok: true,
    startAt,
    endAt,
    endsNextDay,
    durationMinutes: Math.round((endAt.getTime() - startAt.getTime()) / MS_PER_MINUTE),
  };
}

export interface LocalSlotView extends LocalSlot {
  /** The end is on the day after the start date. */
  endsNextDay: boolean;
}

/** How a stored booking reads in the business's timezone. */
export function describeSlot(startAt: Date | string, endAt: Date | string, timeZone: string): LocalSlotView {
  const start = toLocalDateTime(startAt, timeZone);
  const end = toLocalDateTime(endAt, timeZone);
  return { date: start.date, startTime: start.time, endTime: end.time, endsNextDay: end.date !== start.date };
}

/** The 30-minute marks of a day: 00:00, 00:30, … 23:30. A business chooses its first slot time from these. */
export function timeOptions(): string[] {
  const options: string[] = [];
  for (let minutes = 0; minutes < MINUTES_PER_DAY; minutes += BOOKING_TIME_MARK_MINUTES) options.push(minutesToTime(minutes));
  return options;
}
