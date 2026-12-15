import { describe, expect, it } from 'vitest';
import { checkImportFile, checkRowState, errorReportFileName, filterCheckRows, formatDuration, newIdempotencyKey } from './import-helpers';

describe('checkImportFile', () => {
  it('accepts .xlsx and .csv files within the size limit', () => {
    expect(checkImportFile({ name: 'Bookings.XLSX', size: 10 })).toEqual({ fileType: 'xlsx' });
    expect(checkImportFile({ name: 'old.data.csv', size: 10 })).toEqual({ fileType: 'csv' });
  });

  it('rejects other types, empty files and files over 2 MB', () => {
    expect(checkImportFile({ name: 'old.xls', size: 10 })).toEqual({ error: expect.stringMatching(/\.xls/) });
    expect(checkImportFile({ name: 'notes.txt', size: 10 })).toEqual({ error: expect.stringMatching(/xlsx\) or CSV/) });
    expect(checkImportFile({ name: 'a.csv', size: 0 })).toEqual({ error: 'This file is empty.' });
    expect(checkImportFile({ name: 'a.csv', size: 2 * 1024 * 1024 + 1 })).toEqual({ error: expect.stringMatching(/2 MB/) });
  });
});

describe('formatDuration', () => {
  it('formats hours and minutes', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(150)).toBe('2 h 30 min');
  });
});

describe('filterCheckRows', () => {
  const row = (rowNumber: number, status: 'ready' | 'invalid', warnings = 0) => ({
    rowNumber,
    status,
    issues: Array.from({ length: warnings }, () => ({ field: null, code: 'customer_match' as const, severity: 'warning' as const, message: 'x' })),
  });
  const rows = [row(2, 'ready'), row(3, 'invalid'), row(4, 'ready', 1)];

  it('filters by what will happen to each row', () => {
    expect(filterCheckRows(rows, 'all').map((r) => r.rowNumber)).toEqual([2, 3, 4]);
    expect(filterCheckRows(rows, 'invalid').map((r) => r.rowNumber)).toEqual([3]);
    expect(filterCheckRows(rows, 'warning').map((r) => r.rowNumber)).toEqual([4]);
    expect(filterCheckRows(rows, 'ready').map((r) => r.rowNumber)).toEqual([2]);
    expect(rows.map(checkRowState)).toEqual(['ready', 'invalid', 'warning']);
  });
});

describe('newIdempotencyKey', () => {
  it('is unique and accepted by the API', () => {
    const [a, b] = [newIdempotencyKey(), newIdempotencyKey()];
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{16,100}$/);
  });
});

describe('errorReportFileName', () => {
  it('derives the report name from the uploaded file', () => {
    expect(errorReportFileName('December.xlsx')).toBe('December-problems.csv');
    expect(errorReportFileName('.csv')).toBe('bookings-problems.csv');
  });
});
