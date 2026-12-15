import { TZDate } from '@date-fns/tz';

/**
 * Booking times. Instants are stored in UTC; people enter and read them as wall-clock times in the business's
 * timezone. Rules (approved 2026-12-15):
 * - Start and end fall on 30-minute marks (:00 or :30), in local time, and the booking lasts a whole number of the
 *   business's booking interval (30 minutes by default; 60, 90, 120, 150 or 180). With 90: 10:00–11:30 or
 *   10:00–13:00, not 10:00–11:00.
 * - The interval is counted from the booking's own start, never from midnight or another fixed time. With 90, 10:30–12:00
 *   and 11:00–12:30 are as valid as 10:00–11:30.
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
 * The marks booking times fall on: a booking may start on any of them, whatever the business's interval. A platform
 * granularity (the shortest interval a business can choose), not a business setting.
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

/** The rules for one business. The calendar, the API and imports all use these, so they always agree. */
export interface SlotRules {
  timeZone: string;
  /** The business's booking interval. A booking lasts a whole number of these. */
  stepMinutes: number;
}

export type SlotResult =
  | { ok: true; startAt: Date; endAt: Date; endsNextDay: boolean; durationMinutes: number }
  | { ok: false; field: keyof LocalSlot; message: string };

/** Validates a local slot against the business's rules and returns its UTC start and end. */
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

/** Every time of day a booking can start: 00:00, 00:30, … 23:30. */
export function timeOptions(): string[] {
  const options: string[] = [];
  for (let minutes = 0; minutes < MINUTES_PER_DAY; minutes += BOOKING_TIME_MARK_MINUTES) options.push(minutesToTime(minutes));
  return options;
}

/**
 * End times a booking starting at `startTime` may have: one interval later, two, … while it stays under 24 hours.
 * Ends past midnight come after the same-day ones. Empty without a valid start.
 */
export function endTimeOptions(startTime: string, intervalMinutes: number): string[] {
  const start = timeToMinutes(startTime);
  if (start === null || intervalMinutes <= 0) return [];
  const options: string[] = [];
  for (let length = intervalMinutes; length < MINUTES_PER_DAY; length += intervalMinutes) {
    options.push(minutesToTime(start + length));
  }
  return options;
}
