import { MAX_AMOUNT_PAISE } from '../bookings.js';
import { formatPaise, sumPaise, type Paise } from '../money.js';
import {
  BOOKING_IMPORT_AMOUNT_FIELDS,
  BOOKING_IMPORT_COLUMN_BY_FIELD,
  BOOKING_IMPORT_FIELDS,
  BOOKING_IMPORT_LIMITS,
  BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS,
  type BookingImportAmountField,
  type BookingImportField,
  type BookingImportFileType,
} from './columns.js';
import type { BookingImportColumnMapping } from './mapping.js';
import {
  calculateBookingDuration,
  formatMinutesAsTime,
  cellToText,
  isBlankCell,
  isoDateToDayNumber,
  parseImportAmount,
  parseImportDate,
  parseImportMobileNumber,
  parseImportText,
  parseImportTime,
  type BookingImportCell,
  type ParseResult,
  type SpreadsheetDateSystem,
} from './values.js';

export interface BookingImportSheetRow {
  /** The row number as the spreadsheet shows it (the header is usually row 1). */
  rowNumber: number;
  cells: BookingImportCell[];
}

/** A spreadsheet read from an upload: its header row and the non-empty rows below it. */
export interface BookingImportSheet {
  fileName: string;
  fileType: BookingImportFileType;
  /** The worksheet read, for XLSX files. */
  sheetName: string | null;
  headers: string[];
  rows: BookingImportSheetRow[];
  dateSystem: SpreadsheetDateSystem;
}

export type BookingImportIssueCode =
  | 'required'
  | 'invalid_date'
  | 'invalid_time'
  | 'invalid_duration'
  | 'invalid_amount'
  | 'invalid_mobile'
  | 'too_long'
  | 'duplicate_in_file'
  | 'overlap_in_file'
  | 'template_example'
  /** Advance + Cash + Online is more than the Price. */
  | 'payments_exceed_price'
  // Found when the API checks the row against the business's data (see `BookingImportCheckRow`).
  | 'unknown_facility'
  | 'inactive_facility'
  | 'archived_customer'
  | 'invalid_customer'
  | 'invalid_slot'
  | 'booking_conflict'
  | 'conflict_in_file'
  | 'customer_match';

export interface BookingImportIssue {
  /** Null for problems with the row as a whole. */
  field: BookingImportField | null;
  code: BookingImportIssueCode;
  /** Errors make a row unusable; warnings flag it for review. */
  severity: 'error' | 'warning';
  message: string;
  /** Other rows involved, for duplicates and overlaps. */
  relatedRowNumbers?: number[];
}

/** A row's values after parsing. Null where a value is blank or could not be read. */
export interface PreparedBookingValues {
  /** YYYY-MM-DD, the date the booking starts. No time zone is applied yet. */
  bookingDate: string | null;
  groundName: string | null;
  customerName: string | null;
  /** 10 digits. */
  mobileNumber: string | null;
  /** HH:mm, 24-hour. */
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number | null;
  crossesMidnight: boolean;
  /** Each amount exactly as recorded in the file, in paise. Null when the cell was blank. */
  amounts: Record<BookingImportAmountField, Paise | null>;
  /** Sum of the amounts recorded in the row: what is recorded as paid. */
  totalRecordedPaise: Paise;
  notes: string | null;
  /** The Price column, in paise. Null when blank: the price is then the total recorded (see `resolveImportPrice`). */
  pricePaise: Paise | null;
}

export type PreparedBookingRowStatus = 'valid' | 'warning' | 'invalid';

export interface PreparedBookingRow {
  rowNumber: number;
  status: PreparedBookingRowStatus;
  values: PreparedBookingValues;
  issues: BookingImportIssue[];
}

export interface BookingImportSummary {
  totalRows: number;
  /** Rows without errors, including rows with warnings. */
  validRows: number;
  invalidRows: number;
  /** Valid rows with warnings to review. */
  warningRows: number;
  duplicateRows: number;
  overlappingRows: number;
  overnightRows: number;
  rowsWithMobileNumber: number;
  /** Totals of the amount columns over valid rows, in paise. */
  amountTotals: Record<BookingImportAmountField, Paise>;
  totalRecordedPaise: Paise;
}

export interface BookingImportValidation {
  rows: PreparedBookingRow[];
  summary: BookingImportSummary;
}

const MAX_RELATED_ROWS_IN_MESSAGE = 5;

/** An amount cell, refused above the largest amount a booking or payment may have. */
function parseBoundedAmount(cell: BookingImportCell): ParseResult<Paise | null> {
  const result = parseImportAmount(cell);
  if (result.ok && result.value !== null && result.value > MAX_AMOUNT_PAISE) {
    return { ok: false, message: `The amount is too large (at most ${formatPaise(MAX_AMOUNT_PAISE, { showDecimals: false })})` };
  }
  return result;
}

const exampleKey = (cells: readonly string[]) => cells.map((cell) => cell.trim().toLowerCase()).join('\u0000');
const TEMPLATE_EXAMPLE_KEYS = new Set(BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS.map(exampleKey));

function readCell(row: BookingImportSheetRow, mapping: BookingImportColumnMapping, field: BookingImportField) {
  const column = mapping[field];
  return column === null ? null : (row.cells[column] ?? null);
}

function prepareRow(
  row: BookingImportSheetRow,
  mapping: BookingImportColumnMapping,
  dateSystem: SpreadsheetDateSystem,
): PreparedBookingRow {
  const issues: BookingImportIssue[] = [];

  const take = <TValue>(
    field: BookingImportField,
    code: BookingImportIssueCode,
    parse: (cell: BookingImportCell) => ParseResult<TValue>,
  ): TValue | null => {
    const cell = readCell(row, mapping, field);
    const column = BOOKING_IMPORT_COLUMN_BY_FIELD[field];
    if (column.required && isBlankCell(cell)) {
      issues.push({ field, code: 'required', severity: 'error', message: `${column.header} is required` });
      return null;
    }
    const result = parse(cell);
    if (!result.ok) {
      issues.push({ field, code, severity: 'error', message: result.message });
      return null;
    }
    return result.value;
  };

  const limits = BOOKING_IMPORT_LIMITS.maxTextLength;
  const bookingDate = take('bookingDate', 'invalid_date', (cell) => parseImportDate(cell, dateSystem));
  const groundName = take('groundName', 'too_long', (cell) =>
    parseImportText(cell, limits.groundName, { singleLine: true }),
  );
  const customerName = take('customerName', 'too_long', (cell) =>
    parseImportText(cell, limits.customerName, { singleLine: true }),
  );
  const mobileNumber = take('mobileNumber', 'invalid_mobile', parseImportMobileNumber);
  const startMinutes = take('startTime', 'invalid_time', parseImportTime);
  const endMinutes = take('endTime', 'invalid_time', parseImportTime);
  const amounts = Object.fromEntries(
    BOOKING_IMPORT_AMOUNT_FIELDS.map((field) => [field, take(field, 'invalid_amount', parseBoundedAmount)]),
  ) as Record<BookingImportAmountField, Paise | null>;
  const notes = take('notes', 'too_long', (cell) => parseImportText(cell, limits.notes, { singleLine: false }));
  const pricePaise = take('price', 'invalid_amount', parseBoundedAmount);
  const totalRecordedPaise = sumPaise(BOOKING_IMPORT_AMOUNT_FIELDS.map((field) => amounts[field] ?? 0));

  const amountsReadable = BOOKING_IMPORT_AMOUNT_FIELDS.every((field) => isBlankCell(readCell(row, mapping, field)) || amounts[field] !== null);
  if (pricePaise !== null && amountsReadable && totalRecordedPaise > pricePaise) {
    issues.push({
      field: 'price',
      code: 'payments_exceed_price',
      severity: 'error',
      message: `Advance + Cash + Online (${formatPaise(totalRecordedPaise)}) is more than the price (${formatPaise(pricePaise)})`,
    });
  } else if (pricePaise === null && totalRecordedPaise > MAX_AMOUNT_PAISE) {
    issues.push({ field: 'price', code: 'invalid_amount', severity: 'error', message: 'The price is too large' });
  }

  let durationMinutes: number | null = null;
  let crossesMidnight = false;
  if (startMinutes !== null && endMinutes !== null) {
    const duration = calculateBookingDuration(startMinutes, endMinutes);
    if (duration.ok) {
      ({ durationMinutes, crossesMidnight } = duration.value);
    } else {
      issues.push({ field: 'endTime', code: 'invalid_duration', severity: 'error', message: duration.message });
    }
  }

  // Rows left over from the template's examples (an XLSX may store their amounts as numbers, hence cellToText).
  const asTemplateRow = BOOKING_IMPORT_FIELDS.map((field) => cellToText(readCell(row, mapping, field)));
  if (TEMPLATE_EXAMPLE_KEYS.has(exampleKey(asTemplateRow))) {
    issues.push({
      field: null,
      code: 'template_example',
      severity: 'warning',
      message: 'This is an example row from the template. Delete it unless it is a real booking',
    });
  }

  return {
    rowNumber: row.rowNumber,
    status: issues.some((issue) => issue.severity === 'error') ? 'invalid' : issues.length > 0 ? 'warning' : 'valid',
    values: {
      bookingDate,
      groundName,
      customerName,
      mobileNumber,
      startTime: startMinutes === null ? null : formatMinutesAsTime(startMinutes),
      endTime: endMinutes === null ? null : formatMinutesAsTime(endMinutes),
      durationMinutes,
      crossesMidnight,
      amounts,
      totalRecordedPaise,
      notes,
      pricePaise,
    },
    issues,
  };
}

interface Interval {
  row: PreparedBookingRow;
  /** Minutes since 1970-01-01 in wall-clock time, so bookings that cross midnight compare correctly. */
  start: number;
  end: number;
  customerKey: string;
}

const groupKey = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

function describeRows(rowNumbers: number[]): string {
  const shown = rowNumbers.slice(0, MAX_RELATED_ROWS_IN_MESSAGE).join(', ');
  const more = rowNumbers.length - MAX_RELATED_ROWS_IN_MESSAGE;
  return `${rowNumbers.length === 1 ? 'row' : 'rows'} ${shown}${more > 0 ? ` and ${more} more` : ''}`;
}

/**
 * Flags rows that repeat or overlap another row at the same ground. Grounds are compared by name only: matching
 * names to facilities (and so overlaps with existing bookings) needs the Facilities module.
 */
function flagDuplicatesAndOverlaps(rows: PreparedBookingRow[]): void {
  const byGround = new Map<string, Interval[]>();
  for (const row of rows) {
    const { bookingDate, groundName, customerName, startTime, durationMinutes } = row.values;
    if (row.status === 'invalid' || !bookingDate || !groundName || !startTime || durationMinutes === null) continue;
    const [hours = 0, minutes = 0] = startTime.split(':').map(Number);
    const start = isoDateToDayNumber(bookingDate) * 24 * 60 + hours * 60 + minutes;
    const key = groupKey(groundName);
    byGround.set(key, [
      ...(byGround.get(key) ?? []),
      { row, start, end: start + durationMinutes, customerKey: groupKey(customerName ?? '') },
    ]);
  }

  const duplicates = new Map<PreparedBookingRow, number[]>();
  const overlaps = new Map<PreparedBookingRow, number[]>();
  const link = (target: Map<PreparedBookingRow, number[]>, a: Interval, b: Interval) => {
    target.set(a.row, [...(target.get(a.row) ?? []), b.row.rowNumber]);
    target.set(b.row, [...(target.get(b.row) ?? []), a.row.rowNumber]);
  };

  for (const intervals of byGround.values()) {
    intervals.sort((a, b) => a.start - b.start || a.row.rowNumber - b.row.rowNumber);
    for (let i = 0; i < intervals.length; i += 1) {
      const current = intervals[i];
      if (!current) continue;
      // Sorted by start, so every later interval that starts before this one ends overlaps it.
      for (let j = i + 1; j < intervals.length; j += 1) {
        const other = intervals[j];
        if (!other || other.start >= current.end) break;
        const isDuplicate =
          other.start === current.start && other.end === current.end && other.customerKey === current.customerKey;
        link(isDuplicate ? duplicates : overlaps, current, other);
      }
    }
  }

  for (const [row, related] of duplicates) {
    const sorted = [...related].sort((a, b) => a - b);
    row.issues.push({
      field: null,
      code: 'duplicate_in_file',
      severity: 'warning',
      message: `Possible duplicate: same ground, customer, date and time as ${describeRows(sorted)}`,
      relatedRowNumbers: sorted,
    });
  }
  for (const [row, related] of overlaps) {
    const sorted = [...related].sort((a, b) => a - b);
    row.issues.push({
      field: null,
      code: 'overlap_in_file',
      severity: 'warning',
      message: `Overlaps ${describeRows(sorted)} at the same ground`,
      relatedRowNumbers: sorted,
    });
  }
  for (const row of [...duplicates.keys(), ...overlaps.keys()]) row.status = 'warning';
}

function summarize(rows: PreparedBookingRow[]): BookingImportSummary {
  const valid = rows.filter((row) => row.status !== 'invalid');
  const hasIssue = (row: PreparedBookingRow, code: BookingImportIssueCode) =>
    row.issues.some((issue) => issue.code === code);
  const amountTotals = Object.fromEntries(
    BOOKING_IMPORT_AMOUNT_FIELDS.map((field) => [field, sumPaise(valid.map((row) => row.values.amounts[field] ?? 0))]),
  ) as Record<BookingImportAmountField, Paise>;

  return {
    totalRows: rows.length,
    validRows: valid.length,
    invalidRows: rows.length - valid.length,
    warningRows: rows.filter((row) => row.status === 'warning').length,
    duplicateRows: rows.filter((row) => hasIssue(row, 'duplicate_in_file')).length,
    overlappingRows: rows.filter((row) => hasIssue(row, 'overlap_in_file')).length,
    overnightRows: valid.filter((row) => row.values.crossesMidnight).length,
    rowsWithMobileNumber: valid.filter((row) => row.values.mobileNumber !== null).length,
    amountTotals,
    totalRecordedPaise: sumPaise(Object.values(amountTotals)),
  };
}

/**
 * Parses and checks every row with the given column mapping. Pure and deterministic, so the API and the browser
 * reach the same result. Nothing here decides prices, payments, customers or facilities.
 */
export function validateBookingImportRows(
  sheet: Pick<BookingImportSheet, 'rows' | 'dateSystem'>,
  mapping: BookingImportColumnMapping,
): BookingImportValidation {
  const rows = sheet.rows.map((row) => prepareRow(row, mapping, sheet.dateSystem));
  flagDuplicatesAndOverlaps(rows);
  return { rows, summary: summarize(rows) };
}
