import { describe, expect, it } from 'vitest';
import { formatDate, formatRelativeTime, getInitials, NO_VALUE } from './format';

describe('format helpers', () => {
  it('formats missing dates as a dash', () => {
    expect(formatDate(null)).toBe(NO_VALUE);
  });

  it('formats relative times', () => {
    const now = new Date('2026-01-10T12:00:00Z');
    expect(formatRelativeTime('2026-01-10T11:59:30Z', now)).toBe('just now');
    expect(formatRelativeTime('2026-01-10T11:55:00Z', now)).toMatch(/5 minutes ago/);
  });

  it('builds initials', () => {
    expect(getInitials('Priya Sharma')).toBe('PS');
    expect(getInitials(' madonna ')).toBe('M');
    expect(getInitials('')).toBe('?');
  });
});
