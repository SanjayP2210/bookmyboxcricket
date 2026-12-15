import { describe, expect, it } from 'vitest';
import { parseImportMobileNumber } from './booking-import/values.js';
import { formatMobileNumber, normalizeMobileNumber, optionalMobileNumberSchema } from './phone.js';

describe('normalizeMobileNumber', () => {
  it('gives every format of the same Indian mobile the same value', () => {
    const formats = [
      '9876543210',
      '98765 43210',
      '98765-43210',
      '+91 98765 43210',
      '+91-98765-43210',
      '+919876543210',
      '919876543210',
      '91 98765 43210',
      '09876543210',
      '0091 98765 43210',
      '(+91) 98765 43210',
      ' +91 (98765) 43210 ',
    ];
    for (const format of formats) expect(normalizeMobileNumber(format)).toBe('9876543210');
  });

  it('keeps international and other numbers in one form', () => {
    expect(normalizeMobileNumber('+44 7911 123456')).toBe('+447911123456');
    expect(normalizeMobileNumber('0044 7911 123456')).toBe('+447911123456');
    expect(normalizeMobileNumber('0261-2345678')).toBe('02612345678');
  });

  it('rejects blanks, letters and numbers that are too short or long', () => {
    for (const input of ['', '   ', '12345', '98765abc10', '+1234567', '1234567890123456', '+91+9876543210']) {
      expect(normalizeMobileNumber(input)).toBeNull();
    }
  });

  it('is the same rule the booking import uses', () => {
    for (const input of ['+91 98765 43210', '0044 7911 123456', '0261-2345678', 'abc']) {
      const imported = parseImportMobileNumber(input);
      expect(imported.ok ? imported.value : null).toBe(normalizeMobileNumber(input));
    }
  });
});

describe('formatMobileNumber', () => {
  it('shows Indian mobiles with the country code and others as stored', () => {
    expect(formatMobileNumber('9876543210')).toBe('+91 98765 43210');
    expect(formatMobileNumber('+447911123456')).toBe('+447911123456');
  });
});

describe('optionalMobileNumberSchema', () => {
  it('treats blank as none and normalises the rest', () => {
    expect(optionalMobileNumberSchema.parse('')).toBeNull();
    expect(optionalMobileNumberSchema.parse(null)).toBeNull();
    expect(optionalMobileNumberSchema.parse('+91 98765 43210')).toBe('9876543210');
    expect(optionalMobileNumberSchema.safeParse('12').success).toBe(false);
  });
});
