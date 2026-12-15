import { describe, expect, it } from 'vitest';
import { BOOKING_IMPORT_COLUMNS, BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS } from './columns.js';
import { reviewBookingImportMapping, suggestBookingImportMapping } from './mapping.js';
import { buildBookingImportErrorReport, neutralizeSpreadsheetFormula, toCsv } from './report.js';
import { validateBookingImportRows, type BookingImportSheetRow } from './validate.js';
import type { BookingImportCell } from './values.js';

const HEADERS = BOOKING_IMPORT_COLUMNS.map((column) => column.header);
const MAPPING = suggestBookingImportMapping(HEADERS);

/** A row in template column order; row numbers start at 2 under the header. */
function rows(...cells: BookingImportCell[][]): BookingImportSheetRow[] {
  return cells.map((row, index) => ({ rowNumber: index + 2, cells: row }));
}

function validate(...cells: BookingImportCell[][]) {
  return validateBookingImportRows({ rows: rows(...cells), dateSystem: '1900' }, MAPPING);
}

describe('column mapping', () => {
  it('recognises the template headers whatever their order, case or spacing', () => {
    const mapping = suggestBookingImportMapping(['notes', 'END TIME', 'start_time', 'Booking Date', 'Ground Name', 'Customer  Name', 'Extra']);
    expect(mapping).toMatchObject({ notes: 0, endTime: 1, startTime: 2, bookingDate: 3, groundName: 4, customerName: 5 });
    expect(mapping.mobileNumber).toBeNull();

    const review = reviewBookingImportMapping(mapping, ['notes', 'END TIME', 'start_time', 'Booking Date', 'Ground Name', 'Customer  Name', 'Extra']);
    expect(review.isComplete).toBe(true);
    expect(review.unmatchedColumns).toEqual([6]);
    expect(review.missingOptional).toEqual(['mobileNumber', 'advance', 'cash', 'online', 'price']);
  });

  it('reports missing required columns when headers differ', () => {
    const headers = ['Date', 'Box', 'Name', 'From', 'To'];
    const review = reviewBookingImportMapping(suggestBookingImportMapping(headers), headers);
    expect(review.isComplete).toBe(false);
    expect(review.missingRequired).toEqual(['bookingDate', 'groundName', 'customerName', 'startTime', 'endTime']);
    expect(review.unmatchedColumns).toEqual([0, 1, 2, 3, 4]);
  });

  it('accepts a manual mapping and rejects a column used twice or out of range', () => {
    const headers = ['Date', 'Box', 'Name', 'From', 'To'];
    const manual = { ...suggestBookingImportMapping(headers), bookingDate: 0, groundName: 1, customerName: 2, startTime: 3, endTime: 4 };
    expect(reviewBookingImportMapping(manual, headers).isComplete).toBe(true);

    const twice = reviewBookingImportMapping({ ...manual, notes: 2 }, headers);
    expect(twice.isComplete).toBe(false);
    expect(twice.duplicateColumns).toEqual([{ column: 2, fields: ['customerName', 'notes'] }]);

    expect(reviewBookingImportMapping({ ...manual, notes: 9 }, headers).invalidFields).toEqual(['notes']);
  });

  it('matches only the first column with a repeated header', () => {
    expect(suggestBookingImportMapping(['Notes', 'Notes']).notes).toBe(0);
  });
});

describe('validateBookingImportRows', () => {
  it('parses the template example rows but flags them as examples', () => {
    const { rows: prepared, summary } = validate(...BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS.map((row) => [...row]));
    expect(prepared.map((row) => row.status)).toEqual(['warning', 'warning', 'warning']);
    expect(prepared[0]?.issues).toEqual([expect.objectContaining({ code: 'template_example', severity: 'warning' })]);
    expect(prepared[0]?.values).toEqual({
      bookingDate: '2026-12-13',
      groundName: 'Box No. 1',
      customerName: 'Vishal',
      mobileNumber: '9876543210',
      startTime: '20:00',
      endTime: '22:00',
      durationMinutes: 120,
      crossesMidnight: false,
      amounts: { advance: 30000, cash: 0, online: 100000 },
      totalRecordedPaise: 130000,
      notes: 'Old booking',
      pricePaise: null,
    });
    expect(summary).toMatchObject({
      totalRows: 3,
      validRows: 3,
      invalidRows: 0,
      warningRows: 3,
      amountTotals: { advance: 100000, cash: 50000, online: 150000 },
      totalRecordedPaise: 300000,
    });
  });

  it('reports every row-level problem with its column', () => {
    const { rows: prepared, summary } = validate(
      ['', 'Box No. 1', '', 'abc', '25:00', '22:00', '-5', '1.234', 'x', ''],
      ['13/12/2026', 'Box No. 1', 'Ravi', '', '20:00', '20:00', '', '', '', ''],
    );
    const [first, second] = prepared;
    expect(first?.status).toBe('invalid');
    expect(first?.issues.map((issue) => [issue.field, issue.code])).toEqual([
      ['bookingDate', 'required'],
      ['customerName', 'required'],
      ['mobileNumber', 'invalid_mobile'],
      ['startTime', 'invalid_time'],
      ['advance', 'invalid_amount'],
      ['cash', 'invalid_amount'],
      ['online', 'invalid_amount'],
    ]);
    expect(second?.issues.map((issue) => [issue.field, issue.code])).toEqual([
      ['bookingDate', 'invalid_date'],
      ['endTime', 'invalid_duration'],
    ]);
    expect(summary).toMatchObject({ totalRows: 2, validRows: 0, invalidRows: 2, totalRecordedPaise: 0 });
  });

  it('treats missing optional columns as blank', () => {
    const headers = ['Booking Date', 'Ground Name', 'Customer Name', 'Start Time', 'End Time'];
    const result = validateBookingImportRows(
      { rows: [{ rowNumber: 2, cells: ['2026-12-13', 'Box 1', 'Asha', '18:00', '19:30'] }], dateSystem: '1900' },
      suggestBookingImportMapping(headers),
    );
    expect(result.rows[0]?.status).toBe('valid');
    expect(result.rows[0]?.values).toMatchObject({
      durationMinutes: 90,
      mobileNumber: null,
      amounts: { advance: null, cash: null, online: null },
      totalRecordedPaise: 0,
    });
  });

  it('calculates overnight bookings', () => {
    const { rows: prepared, summary } = validate(['2026-12-13', 'Box 1', 'Asha', '', '23:00', '01:30', '', '', '', '']);
    expect(prepared[0]?.values).toMatchObject({ durationMinutes: 150, crossesMidnight: true });
    expect(summary.overnightRows).toBe(1);
  });

  it('flags exact repeats as possible duplicates and other clashes as overlaps', () => {
    const { rows: prepared, summary } = validate(
      ['2026-12-13', 'Box No. 1', 'Vishal', '', '20:00', '22:00', '', '', '', ''],
      ['2026-12-13', 'box no.  1', ' vishal ', '', '20:00', '22:00', '', '', '', ''],
      ['2026-12-13', 'Box No. 1', 'Sandip', '', '21:00', '23:00', '', '', '', ''],
      ['2026-12-13', 'Box No. 1', 'Asha', '', '23:00', '00:00', '', '', '', ''],
      ['2026-12-13', 'Box No. 2', 'Ravi', '', '20:00', '22:00', '', '', '', ''],
    );
    expect(prepared.map((row) => row.status)).toEqual(['warning', 'warning', 'warning', 'valid', 'valid']);
    expect(prepared[0]?.issues.map((issue) => [issue.code, issue.relatedRowNumbers])).toEqual([
      ['duplicate_in_file', [3]],
      ['overlap_in_file', [4]],
    ]);
    expect(prepared[2]?.issues).toEqual([
      expect.objectContaining({ code: 'overlap_in_file', severity: 'warning', relatedRowNumbers: [2, 3] }),
    ]);
    expect(summary).toMatchObject({ validRows: 5, warningRows: 3, duplicateRows: 2, overlappingRows: 3 });
  });

  it('detects overlaps across midnight into the next day', () => {
    const { rows: prepared } = validate(
      ['2026-12-13', 'Box 1', 'Asha', '', '23:00', '01:00', '', '', '', ''],
      ['2026-12-14', 'Box 1', 'Ravi', '', '00:30', '02:00', '', '', '', ''],
      ['2026-12-14', 'Box 1', 'Mina', '', '01:00', '02:00', '', '', '', ''],
    );
    expect(prepared[0]?.issues.map((issue) => issue.relatedRowNumbers)).toEqual([[3]]);
    expect(prepared[2]?.issues.map((issue) => issue.relatedRowNumbers)).toEqual([[3]]);
  });

  it('does not compare invalid rows for overlaps', () => {
    const { rows: prepared } = validate(
      ['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '', '', '', ''],
      ['2026-12-13', 'Box 1', 'Ravi', 'bad', '20:00', '22:00', '', '', '', ''],
    );
    expect(prepared.map((row) => row.status)).toEqual(['valid', 'invalid']);
  });
});

describe('error report', () => {
  it('neutralises spreadsheet formulas', () => {
    expect(neutralizeSpreadsheetFormula('=HYPERLINK("http://x")')).toBe(`'=HYPERLINK("http://x")`);
    for (const prefix of ['+', '-', '@', '\t', '\r']) expect(neutralizeSpreadsheetFormula(`${prefix}1`)).toBe(`'${prefix}1`);
    expect(neutralizeSpreadsheetFormula('Box No. 1')).toBe('Box No. 1');
  });

  it('quotes fields and escapes quotes', () => {
    expect(toCsv([['a,b', 'say "hi"', 'line\nbreak']])).toBe('"a,b","say ""hi""","line\nbreak"\r\n');
  });

  it('lists each problem with the original cells, neutralised', () => {
    const sheetRows = rows(
      ['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '', '', '', ''],
      ['2026-12-13', 'Box 1', '=1+2', '', '25:00', '22:00', '', '', '', '@SUM(A1)'],
    );
    const validation = validateBookingImportRows({ rows: sheetRows, dateSystem: '1900' }, MAPPING);
    const report = buildBookingImportErrorReport({ headers: HEADERS, rows: sheetRows }, validation);
    const lines = report.trimEnd().split('\r\n');

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(`"Row","Severity","Column","Problem",${HEADERS.map((header) => `"${header}"`).join(',')}`);
    expect(lines[1]).toContain('"3","Error","Start Time"');
    expect(lines[1]).toContain(`"'=1+2"`);
    expect(lines[1]).toContain(`"'@SUM(A1)"`);
    expect(lines[1]).not.toMatch(/(^|,)"[=+\-@]/);
  });
});

describe('template example rows', () => {
  it('are recognised when an XLSX stores their amounts as numbers', () => {
    const [first = []] = BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS;
    const numeric = first.map((cell, index) => (index >= 6 && index <= 8 ? Number(cell) : cell));
    expect(validate(numeric).rows[0]?.issues.map((issue) => issue.code)).toEqual(['template_example']);
  });

  it('are not confused with a real row that differs', () => {
    const [first = []] = BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS;
    expect(validate([...first.slice(0, 9), 'Real']).rows[0]?.status).toBe('valid');
  });
});
