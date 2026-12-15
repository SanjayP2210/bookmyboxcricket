import {
  BOOKING_IMPORT_COLUMNS,
  BOOKING_IMPORT_INSTRUCTIONS,
  BOOKING_IMPORT_INSTRUCTIONS_SHEET_NAME,
  BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS,
  BOOKING_IMPORT_TEMPLATE_SHEET_NAME,
  toCsv,
  type BookingImportField,
} from '@bookmyboxcricket/shared';
import { buildXlsx, type XlsxCell, type XlsxColumn } from './file-parsers/xlsx-writer.js';

/** Columns Excel must keep as typed text: dates, times and phone numbers would otherwise be reformatted. */
const TEXT_FIELDS = new Set<BookingImportField>(['bookingDate', 'mobileNumber', 'startTime', 'endTime']);
const NUMBER_FIELDS = new Set<BookingImportField>(['advance', 'cash', 'online', 'price']);
const COLUMN_WIDTHS: Record<BookingImportField, number> = {
  bookingDate: 14,
  groundName: 18,
  customerName: 22,
  mobileNumber: 16,
  startTime: 11,
  endTime: 11,
  advance: 11,
  cash: 11,
  online: 11,
  notes: 32,
  price: 11,
};

const EXAMPLE_ROWS_NOTE = `The ${BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS.length} rows in the ${BOOKING_IMPORT_TEMPLATE_SHEET_NAME} sheet are examples. Delete them before adding your bookings.`;
const AMOUNTS_NOTE =
  'Each Advance, Cash and Online amount is recorded as a payment of the booking. Past bookings are dated on the ' +
  'booking date and marked completed once they have ended; future bookings stay confirmed and their payments are ' +
  'dated on the import date.';

const text = (value: string, style?: XlsxCell['style']): XlsxCell => (style ? { value, style } : { value });

function bookingsSheetRows(): XlsxCell[][] {
  const header = BOOKING_IMPORT_COLUMNS.map((column) => text(column.header, 'header'));
  const examples = BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS.map((row) =>
    BOOKING_IMPORT_COLUMNS.map((column, index): XlsxCell => {
      const value = row[index] ?? '';
      if (NUMBER_FIELDS.has(column.field) && value !== '') return { value: Number(value) };
      return text(value, TEXT_FIELDS.has(column.field) ? 'text' : undefined);
    }),
  );
  return [header, ...examples];
}

function instructionsSheetRows(): XlsxCell[][] {
  return [
    [text('How to fill in the Bookings sheet', 'header')],
    ...BOOKING_IMPORT_INSTRUCTIONS.map((line) => [text(line)]),
    [text(EXAMPLE_ROWS_NOTE)],
    [text(AMOUNTS_NOTE)],
    [],
    ['Column', 'Required', 'Format', 'Description'].map((heading) => text(heading, 'header')),
    ...BOOKING_IMPORT_COLUMNS.map((column) => [
      text(column.header),
      text(column.required ? 'Yes' : 'No'),
      text(column.format, 'wrap'),
      text(column.description, 'wrap'),
    ]),
  ];
}

export function buildXlsxTemplate(): Uint8Array {
  const bookingColumns: XlsxColumn[] = BOOKING_IMPORT_COLUMNS.map((column) =>
    TEXT_FIELDS.has(column.field)
      ? { width: COLUMN_WIDTHS[column.field], style: 'text' }
      : { width: COLUMN_WIDTHS[column.field] },
  );
  return buildXlsx([
    { name: BOOKING_IMPORT_TEMPLATE_SHEET_NAME, columns: bookingColumns, rows: bookingsSheetRows(), freezeHeaderRow: true },
    {
      name: BOOKING_IMPORT_INSTRUCTIONS_SHEET_NAME,
      columns: [{ width: 18 }, { width: 10 }, { width: 40 }, { width: 70 }],
      rows: instructionsSheetRows(),
    },
  ]);
}

/** UTF-8 with a byte-order mark so Excel shows non-English text correctly. */
export function buildCsvTemplate(): string {
  return `﻿${toCsv([BOOKING_IMPORT_COLUMNS.map((column) => column.header), ...BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS])}`;
}
