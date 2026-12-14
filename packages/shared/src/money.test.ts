import { describe, expect, it } from 'vitest';
import {
  formatPaise,
  isValidPaise,
  paiseToRupees,
  parseRupeesToPaise,
  rupeesToPaise,
  sumPaise,
} from './money.js';

describe('rupeesToPaise', () => {
  it('converts whole and fractional rupees', () => {
    expect(rupeesToPaise(1200)).toBe(120000);
    expect(rupeesToPaise(19.99)).toBe(1999);
  });

  it('corrects floating-point artefacts', () => {
    expect(rupeesToPaise(1.005)).toBe(101);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
  });

  it('rounds negatives symmetrically', () => {
    expect(rupeesToPaise(-12.505)).toBe(-1251);
    expect(Object.is(rupeesToPaise(-0.001), 0)).toBe(true);
  });

  it('rejects non-finite values', () => {
    expect(() => rupeesToPaise(Number.NaN)).toThrow(RangeError);
    expect(() => rupeesToPaise(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('parseRupeesToPaise', () => {
  it('parses valid input exactly', () => {
    expect(parseRupeesToPaise('1250')).toBe(125000);
    expect(parseRupeesToPaise(' 1250.5 ')).toBe(125050);
    expect(parseRupeesToPaise('0.07')).toBe(7);
    expect(parseRupeesToPaise('-10.25')).toBe(-1025);
  });

  it('rejects invalid input', () => {
    for (const input of ['', 'abc', '1,250', '12.345', '.5', '1e3']) {
      expect(() => parseRupeesToPaise(input)).toThrow(RangeError);
    }
  });
});

describe('paise helpers', () => {
  it('validates integer paise', () => {
    expect(isValidPaise(100)).toBe(true);
    expect(isValidPaise(10.5)).toBe(false);
    expect(isValidPaise('100')).toBe(false);
  });

  it('converts paise to rupees', () => {
    expect(paiseToRupees(125050)).toBe(1250.5);
    expect(() => paiseToRupees(1.5)).toThrow(RangeError);
  });

  it('sums paise and rejects fractional amounts', () => {
    expect(sumPaise([100, 250, 1])).toBe(351);
    expect(sumPaise([])).toBe(0);
    expect(() => sumPaise([100, 0.5])).toThrow(RangeError);
  });

  it('formats INR with Indian digit grouping', () => {
    expect(formatPaise(12345678)).toBe('₹1,23,456.78');
    expect(formatPaise(120000, { showDecimals: false })).toBe('₹1,200');
  });
});
