import { BOOKING_IMPORT_COLUMN_BY_FIELD } from './columns.js';
import type { BookingImportSheet, BookingImportValidation } from './validate.js';
import { cellToText } from './values.js';

/** Characters that make Excel, LibreOffice or Google Sheets treat a cell as a formula (OWASP CSV injection). */
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

/** Prefixes a single quote to text a spreadsheet would otherwise run as a formula, e.g. "=HYPERLINK(...)". */
export function neutralizeSpreadsheetFormula(value: string): string {
  return FORMULA_TRIGGER.test(value) ? `'${value}` : value;
}

/** One CSV field: formula-neutralised, then quoted (RFC 4180). */
export function toCsvField(value: string): string {
  return `"${neutralizeSpreadsheetFormula(value).replaceAll('"', '""')}"`;
}

/** CSV text with CRLF line endings. Prefix "﻿" when Excel must detect UTF-8. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(toCsvField).join(',')).join('\r\n') + '\r\n';
}

/**
 * A CSV with one line per problem (errors and warnings), followed by the row's original cells so it can be fixed
 * and re-uploaded. Every cell is neutralised against formula injection.
 */
export function buildBookingImportErrorReport(
  sheet: Pick<BookingImportSheet, 'headers' | 'rows'>,
  validation: BookingImportValidation,
): string {
  const cellsByRow = new Map(sheet.rows.map((row) => [row.rowNumber, row.cells]));
  const lines: string[][] = [['Row', 'Severity', 'Column', 'Problem', ...sheet.headers]];

  for (const row of validation.rows) {
    const cells = cellsByRow.get(row.rowNumber) ?? [];
    const original = sheet.headers.map((_header, column) => cellToText(cells[column]));
    for (const issue of row.issues) {
      lines.push([
        String(row.rowNumber),
        issue.severity === 'error' ? 'Error' : 'Warning',
        issue.field ? BOOKING_IMPORT_COLUMN_BY_FIELD[issue.field].header : 'Whole row',
        issue.message,
        ...original,
      ]);
    }
  }
  return toCsv(lines);
}
