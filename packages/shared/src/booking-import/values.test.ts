import { describe, expect, it } from 'vitest';
import {
  calculateBookingDuration,
  cellToText,
  formatMinutesAsTime,
  parseImportAmount,
  parseImportDate,
  parseImportMobileNumber,
  parseImportText,
  parseImportTime,
} from './values.js';

const value = <T>(result: { ok: true; value: T } | { ok: false; message: string }) => {
  if (!result.ok) throw new Error(`Expected ok, got: ${result.message}`);
  return result.value;
};

describe('parseImportDate', () => {
  it('accepts YYYY-MM-DD, including past dates', () => {
    expect(value(parseImportDate('2026-12-13', '1900'))).toBe('2026-12-13');
    expect(value(parseImportDate(' 2019-01-05 ', '1900'))).toBe('2019-01-05');
    expect(value(parseImportDate('2024-02-29', '1900'))).toBe('2024-02-29');
  });

  it('rejects other formats and impossible dates', () => {
    for (const input of ['13/12/2026', '12/13/2026', '2026-12-1', '2026-13-01', '2026-02-30', '2025-02-29', 'Sunday', '']) {
      expect(parseImportDate(input, '1900').ok).toBe(false);
    }
    expect(parseImportDate(true, '1900').ok).toBe(false);
    expect(parseImportDate(null, '1900').ok).toBe(false);
  });

  it('reads Excel date serials in both date systems', () => {
    expect(value(parseImportDate(46004, '1900'))).toBe('2025-12-13');
    expect(value(parseImportDate(46369, '1900'))).toBe('2026-12-13');
    expect(value(parseImportDate(61, '1900'))).toBe('1900-03-01');
    expect(value(parseImportDate(44907, '1904'))).toBe('2026-12-13');
  });

  it('rejects serials that carry a time or fall in the fictitious 1900 leap day range', () => {
    expect(parseImportDate(46369.5, '1900').ok).toBe(false);
    expect(parseImportDate(60, '1900').ok).toBe(false);
    expect(parseImportDate(-1, '1904').ok).toBe(false);
  });
});

describe('parseImportTime', () => {
  it('accepts 24-hour times as text', () => {
    expect(value(parseImportTime('20:00'))).toBe(1200);
    expect(value(parseImportTime('7:05'))).toBe(425);
    expect(value(parseImportTime('00:00'))).toBe(0);
    expect(value(parseImportTime('23:59'))).toBe(1439);
    expect(value(parseImportTime('22:00:00'))).toBe(1320);
  });

  it('rejects invalid times', () => {
    for (const input of ['24:00', '12:60', '8pm', '8:00 PM', '2000', '20.00', '20:00:30', '']) {
      expect(parseImportTime(input).ok).toBe(false);
    }
  });

  it('reads Excel time fractions and rejects date-times and partial minutes', () => {
    expect(value(parseImportTime(20 / 24))).toBe(1200);
    expect(value(parseImportTime(0.9375))).toBe(1350);
    expect(parseImportTime(46369.5).ok).toBe(false);
    expect(parseImportTime(30 / 86400).ok).toBe(false);
    expect(parseImportTime(-0.1).ok).toBe(false);
  });

  it('formats minutes as HH:mm', () => {
    expect(formatMinutesAsTime(0)).toBe('00:00');
    expect(formatMinutesAsTime(1325)).toBe('22:05');
  });
});

describe('calculateBookingDuration', () => {
  it('handles same-day bookings', () => {
    expect(value(calculateBookingDuration(1200, 1320))).toEqual({ durationMinutes: 120, crossesMidnight: false });
  });

  it('handles bookings that cross midnight', () => {
    expect(value(calculateBookingDuration(1320, 60))).toEqual({ durationMinutes: 180, crossesMidnight: true });
    expect(value(calculateBookingDuration(1380, 0))).toEqual({ durationMinutes: 60, crossesMidnight: true });
  });

  it('rejects equal start and end times', () => {
    expect(calculateBookingDuration(1200, 1200).ok).toBe(false);
  });
});

describe('parseImportAmount', () => {
  it('treats blank as not recorded, and 0 as zero', () => {
    expect(value(parseImportAmount(null))).toBeNull();
    expect(value(parseImportAmount('  '))).toBeNull();
    expect(value(parseImportAmount('0'))).toBe(0);
    expect(value(parseImportAmount(0))).toBe(0);
  });

  it('converts rupees to integer paise exactly', () => {
    expect(value(parseImportAmount('1000'))).toBe(100000);
    expect(value(parseImportAmount('1250.5'))).toBe(125050);
    expect(value(parseImportAmount(19.99))).toBe(1999);
    expect(value(parseImportAmount(0.1 + 0.2))).toBe(30);
    expect(value(parseImportAmount('₹ 1500'))).toBe(150000);
  });

  it('accepts Indian and international digit grouping only when well formed', () => {
    expect(value(parseImportAmount('1,000'))).toBe(100000);
    expect(value(parseImportAmount('1,00,000'))).toBe(10000000);
    expect(value(parseImportAmount('100,000.50'))).toBe(10000050);
    expect(parseImportAmount('1,0').ok).toBe(false);
    expect(parseImportAmount('10,00').ok).toBe(false);
  });

  it('rejects negative, fractional-paise and non-numeric amounts', () => {
    for (const input of ['-500', '12.345', 'abc', '1e3', '500 INR']) {
      expect(parseImportAmount(input).ok).toBe(false);
    }
    expect(parseImportAmount(-1).ok).toBe(false);
    expect(parseImportAmount(12.345).ok).toBe(false);
    expect(parseImportAmount(true).ok).toBe(false);
    expect(parseImportAmount(Number.MAX_VALUE).ok).toBe(false);
  });
});

describe('parseImportMobileNumber', () => {
  it('normalises Indian mobile numbers to 10 digits', () => {
    expect(value(parseImportMobileNumber('9876543210'))).toBe('9876543210');
    expect(value(parseImportMobileNumber('+91 98765-43210'))).toBe('9876543210');
    expect(value(parseImportMobileNumber('09876543210'))).toBe('9876543210');
    expect(value(parseImportMobileNumber(919876543210))).toBe('9876543210');
    expect(value(parseImportMobileNumber(9876543210))).toBe('9876543210');
    expect(value(parseImportMobileNumber(''))).toBeNull();
  });

  it('accepts international and other numbers', () => {
    expect(value(parseImportMobileNumber('+44 7911 123456'))).toBe('+447911123456');
    expect(value(parseImportMobileNumber('0044 7911 123456'))).toBe('+447911123456');
    expect(value(parseImportMobileNumber('0091 98765 43210'))).toBe('9876543210');
    expect(value(parseImportMobileNumber('0261-2345678'))).toBe('02612345678');
    expect(value(parseImportMobileNumber('5876543210'))).toBe('5876543210');
    expect(value(parseImportMobileNumber(2612345))).toBe('2612345');
  });

  it('rejects numbers that are too short, too long or not numbers', () => {
    for (const input of ['12345', '+1234567', '1234567890123456', '+1234567890123456', '98765abc10', '+91+9876543210']) {
      expect(parseImportMobileNumber(input).ok).toBe(false);
    }
    expect(parseImportMobileNumber(true).ok).toBe(false);
    expect(parseImportMobileNumber(9876543210.5).ok).toBe(false);
    const scientific = parseImportMobileNumber('9.87654E+09');
    expect(scientific.ok).toBe(false);
    expect(scientific.ok ? '' : scientific.message).toMatch(/scientific notation/);
  });
});

describe('parseImportText', () => {
  it('trims, collapses single-line whitespace and enforces length', () => {
    expect(value(parseImportText('  Box   No. 1 ', 100, { singleLine: true }))).toBe('Box No. 1');
    expect(value(parseImportText('line 1\nline 2', 100, { singleLine: false }))).toBe('line 1\nline 2');
    expect(value(parseImportText(42, 100, { singleLine: true }))).toBe('42');
    expect(value(parseImportText(' ', 100, { singleLine: true }))).toBeNull();
    expect(parseImportText('x'.repeat(101), 100, { singleLine: true }).ok).toBe(false);
  });

  it('renders cells as text', () => {
    expect(cellToText(null)).toBe('');
    expect(cellToText(false)).toBe('FALSE');
    expect(cellToText(12.5)).toBe('12.5');
  });
});
