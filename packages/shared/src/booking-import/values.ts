import { parseRupeesToPaise, rupeesToPaise, type Paise } from '../money.js';

/** A cell as read from a spreadsheet. XLSX cells keep their type; CSV cells are always strings. */
export type BookingImportCell = string | number | boolean | null;

/** How a workbook numbers its dates. Excel for Windows uses 1900; some older Mac workbooks use 1904. */
export type SpreadsheetDateSystem = '1900' | '1904';

export type ParseResult<TValue> = { ok: true; value: TValue } | { ok: false; message: string };

const ok = <TValue>(value: TValue): ParseResult<TValue> => ({ ok: true, value });
const fail = <TValue>(message: string): ParseResult<TValue> => ({ ok: false, message });

const MINUTES_PER_DAY = 24 * 60;
const SECONDS_PER_DAY = MINUTES_PER_DAY * 60;
const MS_PER_DAY = SECONDS_PER_DAY * 1000;
/** Tolerance for floating-point noise in spreadsheet numbers (dates, times, amounts). */
const EPSILON = 1e-6;
/** Excel's 1900 system counts a 29 February 1900 that never existed, so serials from 61 on count from 1899-12-30. */
const EXCEL_1900_EPOCH_MS = Date.UTC(1899, 11, 30);
const EXCEL_1904_EPOCH_MS = Date.UTC(1904, 0, 1);
const MIN_YEAR = 1900;

export function isBlankCell(cell: BookingImportCell | undefined): boolean {
  return cell === null || cell === undefined || (typeof cell === 'string' && cell.trim() === '');
}

/** The cell as plain text, e.g. for an error report. */
export function cellToText(cell: BookingImportCell | undefined): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
  return String(cell);
}

function isWholeNumber(value: number): boolean {
  return Math.abs(value - Math.round(value)) < EPSILON;
}

// ── Dates ──────────────────────────────────────────────────────

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_FORMAT_MESSAGE = 'Enter the date as YYYY-MM-DD, e.g. 2026-12-13';

function isoDateFromUtcMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Days since 1970-01-01 for a valid YYYY-MM-DD date. */
export function isoDateToDayNumber(isoDate: string): number {
  const [year = 0, month = 1, day = 1] = isoDate.split('-').map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/** A calendar date (no time zone) as YYYY-MM-DD. Accepts that text or an Excel date serial. */
export function parseImportDate(cell: BookingImportCell, dateSystem: SpreadsheetDateSystem): ParseResult<string> {
  if (typeof cell === 'number') {
    if (!Number.isFinite(cell) || !isWholeNumber(cell)) {
      return fail('The date also contains a time. Enter the date only, as YYYY-MM-DD');
    }
    const serial = Math.round(cell);
    if (dateSystem === '1900' ? serial < 61 : serial < 0) return fail(DATE_FORMAT_MESSAGE);
    const epoch = dateSystem === '1900' ? EXCEL_1900_EPOCH_MS : EXCEL_1904_EPOCH_MS;
    const ms = epoch + serial * MS_PER_DAY;
    if (!Number.isFinite(ms) || new Date(ms).getUTCFullYear() > 9999) return fail(DATE_FORMAT_MESSAGE);
    return ok(isoDateFromUtcMs(ms));
  }
  if (typeof cell !== 'string') return fail(DATE_FORMAT_MESSAGE);

  const match = ISO_DATE_PATTERN.exec(cell.trim());
  if (!match) return fail(DATE_FORMAT_MESSAGE);
  const [, yearText = '', monthText = '', dayText = ''] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return fail(`${cell.trim()} is not a real calendar date`);
  }
  if (year < MIN_YEAR) return fail(DATE_FORMAT_MESSAGE);
  return ok(isoDateFromUtcMs(date.getTime()));
}

// ── Times ──────────────────────────────────────────────────────

const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;
const TIME_FORMAT_MESSAGE = 'Enter the time in 24-hour HH:mm format, e.g. 20:00';

/** Minutes after midnight as HH:mm. */
export function formatMinutesAsTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** A time of day as minutes after midnight (0–1439). Accepts HH:mm (or H:mm, or HH:mm:00) or an Excel time. */
export function parseImportTime(cell: BookingImportCell): ParseResult<number> {
  if (typeof cell === 'number') {
    if (!Number.isFinite(cell) || cell < 0) return fail(TIME_FORMAT_MESSAGE);
    if (cell >= 1) return fail('The time also contains a date. Enter the time only, as HH:mm');
    const seconds = Math.round(cell * SECONDS_PER_DAY);
    if (seconds % 60 !== 0) return fail('Times must be whole minutes, e.g. 20:00');
    const minutes = seconds / 60;
    return minutes < MINUTES_PER_DAY ? ok(minutes) : fail(TIME_FORMAT_MESSAGE);
  }
  if (typeof cell !== 'string') return fail(TIME_FORMAT_MESSAGE);

  const match = TIME_PATTERN.exec(cell.trim());
  if (!match) return fail(TIME_FORMAT_MESSAGE);
  const [, hoursText = '', minutesText = '', secondsText] = match;
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (hours > 23 || minutes > 59) return fail(`${cell.trim()} is not a valid 24-hour time`);
  if (secondsText !== undefined && Number(secondsText) !== 0) return fail('Times must be whole minutes, e.g. 20:00');
  return ok(hours * 60 + minutes);
}

export interface BookingDuration {
  durationMinutes: number;
  /** True when the booking ends on the next day. */
  crossesMidnight: boolean;
}

/**
 * The length of a booking from wall-clock start and end times. An end at or before the start means the booking
 * ends the next day (22:00 → 01:00 is 3 hours). Equal times are rejected: a 0- or 24-hour booking is ambiguous.
 */
export function calculateBookingDuration(startMinutes: number, endMinutes: number): ParseResult<BookingDuration> {
  if (startMinutes === endMinutes) return fail('The start and end times are the same');
  const crossesMidnight = endMinutes < startMinutes;
  return ok({
    durationMinutes: crossesMidnight ? endMinutes + MINUTES_PER_DAY - startMinutes : endMinutes - startMinutes,
    crossesMidnight,
  });
}

// ── Amounts ────────────────────────────────────────────────────

const AMOUNT_FORMAT_MESSAGE = 'Enter an amount in rupees with at most 2 decimal places, e.g. 1500 or 1500.50';
/** 1,00,000 (Indian grouping) or 100,000 (international grouping), with optional decimals. */
const GROUPED_AMOUNT_PATTERN = /^(?:\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;

/** A rupee amount as integer paise. Blank is null (not recorded), which is different from 0. */
export function parseImportAmount(cell: BookingImportCell): ParseResult<Paise | null> {
  if (isBlankCell(cell)) return ok(null);

  if (typeof cell === 'number') {
    if (!Number.isFinite(cell)) return fail(AMOUNT_FORMAT_MESSAGE);
    if (cell < 0) return fail('The amount cannot be negative');
    if (!isWholeNumber(cell * 100)) return fail(AMOUNT_FORMAT_MESSAGE);
    try {
      return ok(rupeesToPaise(cell));
    } catch {
      return fail('The amount is too large');
    }
  }
  if (typeof cell !== 'string') return fail(AMOUNT_FORMAT_MESSAGE);

  let text = cell.trim().replace(/^₹\s*/, '');
  if (text.startsWith('-')) return fail('The amount cannot be negative');
  if (text.includes(',')) {
    if (!GROUPED_AMOUNT_PATTERN.test(text)) return fail(AMOUNT_FORMAT_MESSAGE);
    text = text.replaceAll(',', '');
  }
  try {
    return ok(parseRupeesToPaise(text));
  } catch {
    return fail(AMOUNT_FORMAT_MESSAGE);
  }
}

// ── Mobile numbers ─────────────────────────────────────────────

const INDIAN_MOBILE_PATTERN = /^(?:\+91|91|0)?([6-9]\d{9})$/;
/** International numbers: + and up to 15 digits (E.164). */
const INTERNATIONAL_PATTERN = /^\+(\d{8,15})$/;
/** Any other number (landlines, numbers saved without a country code). */
const OTHER_NUMBER_PATTERN = /^\d{6,15}$/;
const MOBILE_FORMAT_MESSAGE = 'Enter a phone number of 6 to 15 digits, e.g. 9876543210 or +44 7911 123456';

/**
 * A phone number, or null when blank. Indian mobile numbers are normalised to their 10 digits, so "+91 98765 43210"
 * and "09876543210" are the same number. International numbers become "+" and digits ("00" counts as "+"); any
 * other number keeps its digits as written.
 */
export function parseImportMobileNumber(cell: BookingImportCell): ParseResult<string | null> {
  if (isBlankCell(cell)) return ok(null);
  if (typeof cell === 'boolean') return fail(MOBILE_FORMAT_MESSAGE);
  if (typeof cell === 'number' && !Number.isSafeInteger(cell)) return fail(MOBILE_FORMAT_MESSAGE);

  const text = String(cell).trim();
  if (/^\d(?:\.\d+)?e\+?\d+$/i.test(text)) {
    return fail('The number was saved in scientific notation (e.g. 9.88E+09). Format the column as Text and re-enter it');
  }
  const compact = text.replace(/[\s\-().]/g, '').replace(/^00/, '+');
  const indian = INDIAN_MOBILE_PATTERN.exec(compact)?.[1];
  if (indian) return ok(indian);
  const international = INTERNATIONAL_PATTERN.exec(compact)?.[1];
  if (international) return ok(`+${international}`);
  return OTHER_NUMBER_PATTERN.test(compact) ? ok(compact) : fail(MOBILE_FORMAT_MESSAGE);
}

// ── Text ───────────────────────────────────────────────────────

/** Trimmed text, with runs of whitespace collapsed for single-line values such as names. Null when blank. */
export function parseImportText(
  cell: BookingImportCell,
  maxLength: number,
  { singleLine }: { singleLine: boolean },
): ParseResult<string | null> {
  if (isBlankCell(cell)) return ok(null);
  const raw = cellToText(cell).trim();
  const text = singleLine ? raw.replace(/\s+/g, ' ') : raw;
  return text.length > maxLength ? fail(`Use at most ${maxLength} characters`) : ok(text);
}
