import { BOOKING_IMPORT_LIMITS } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';
import { ImportFileError } from './sheet.js';

const encode = (text: string) => new TextEncoder().encode(text);
const parse = (text: string) => parseCsv(encode(text));

describe('parseCsv', () => {
  it('reads the header and rows, numbering rows as a spreadsheet does', () => {
    expect(parse('Booking Date,Ground Name\r\n2026-12-13,Box No. 1\r\n2026-12-14,Box No. 2\r\n')).toEqual({
      headers: ['Booking Date', 'Ground Name'],
      rows: [
        { rowNumber: 2, cells: ['2026-12-13', 'Box No. 1'] },
        { rowNumber: 3, cells: ['2026-12-14', 'Box No. 2'] },
      ],
    });
  });

  it('handles quoted commas, escaped quotes, line breaks, LF endings and a missing final newline', () => {
    const { rows } = parse('A,B,C\n"Box, 1","He said ""hi""","line 1\nline 2"\nx,y,z');
    expect(rows).toEqual([
      { rowNumber: 2, cells: ['Box, 1', 'He said "hi"', 'line 1\nline 2'] },
      { rowNumber: 3, cells: ['x', 'y', 'z'] },
    ]);
  });

  it('strips the UTF-8 byte-order mark and keeps non-English text', () => {
    const { headers, rows } = parse('﻿Name\nनंदिका');
    expect(headers).toEqual(['Name']);
    expect(rows[0]?.cells).toEqual(['नंदिका']);
  });

  it('skips blank lines and pads or cuts rows to the header width', () => {
    const { rows } = parse('A,B,C\n\n,,\n1\n1,2,3,4\n');
    expect(rows).toEqual([
      { rowNumber: 4, cells: ['1', null, null] },
      { rowNumber: 5, cells: ['1', '2', '3'] },
    ]);
  });

  it('trims unquoted cells but keeps spaces inside quotes', () => {
    expect(parse('A,B\n  x  ," y "').rows[0]?.cells).toEqual(['x', ' y ']);
  });

  it('keeps a quote inside an unquoted value', () => {
    expect(parse('A\n5" box').rows[0]?.cells).toEqual(['5" box']);
  });

  it('rejects malformed and unsupported files with a clear message', () => {
    expect(() => parse('')).toThrow(new ImportFileError('The file is empty'));
    expect(() => parse('A,B\n')).toThrow(/no bookings/);
    expect(() => parse('A,B\n"open,1\n')).toThrow(/Row 2 has a quote that is never closed/);
    expect(() => parse('A\n"abc"def')).toThrow(/text after a closing quote/);
    expect(() => parseCsv(new Uint8Array([0x41, 0x0a, 0xe9, 0x0a]))).toThrow(/UTF-8/);
    expect(() => parseCsv(new Uint8Array([0x41, 0x00, 0x42]))).toThrow(/not a CSV/);
  });

  it('enforces the row and column limits', () => {
    const tooManyRows = `A\n${'x\n'.repeat(BOOKING_IMPORT_LIMITS.maxDataRows + 1)}`;
    expect(() => parse(tooManyRows)).toThrow(/more than 5,000 bookings/);
    expect(parse(`A\n${'x\n'.repeat(BOOKING_IMPORT_LIMITS.maxDataRows)}`).rows).toHaveLength(BOOKING_IMPORT_LIMITS.maxDataRows);

    const wide = Array.from({ length: BOOKING_IMPORT_LIMITS.maxColumns + 1 }, (_, index) => `C${index}`).join(',');
    expect(() => parse(`${wide}\n1`)).toThrow(/more than 50 columns/);
  });

  it('cuts very long cells so validation can report them', () => {
    const { rows } = parse(`A\n${'x'.repeat(10_000)}`);
    expect(rows[0]?.cells[0]).toHaveLength(BOOKING_IMPORT_LIMITS.maxCellLength);
  });
});
