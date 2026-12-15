import { describe, expect, it } from 'vitest';
import { parseDashboardPeriod, presetRange, toDashboardSearchParams } from './dashboard-period';

const TODAY = '2026-12-15';
const parse = (search: string) => parseDashboardPeriod(new URLSearchParams(search), TODAY);

describe('dashboard period', () => {
  it('turns presets into local date ranges ending today', () => {
    expect(presetRange('today', TODAY)).toEqual({ period: 'today', from: TODAY, to: TODAY });
    expect(presetRange('7d', TODAY)).toEqual({ period: '7d', from: '2026-12-09', to: TODAY });
    expect(presetRange('30d', TODAY)).toEqual({ period: '30d', from: '2026-11-16', to: TODAY });
    expect(presetRange('month', TODAY)).toEqual({ period: 'month', from: '2026-12-01', to: TODAY });
    expect(presetRange('7d', '2026-01-03')).toMatchObject({ from: '2025-12-28' });
  });

  it('defaults to this month, and falls back to it for unknown or invalid periods', () => {
    expect(parse('')).toEqual({ period: 'month', from: '2026-12-01', to: TODAY });
    expect(parse('period=year')).toMatchObject({ period: 'month' });
    expect(parse('period=custom&from=2026-12-10&to=2026-12-01')).toMatchObject({ period: 'month' });
    expect(parse('period=custom&from=2020-01-01&to=2026-12-01')).toMatchObject({ period: 'month' });
  });

  it('round-trips custom ranges and keeps the default out of the URL', () => {
    const custom = parse('period=custom&from=2026-11-01&to=2026-11-30');
    expect(custom).toEqual({ period: 'custom', from: '2026-11-01', to: '2026-11-30' });
    expect(toDashboardSearchParams(custom).toString()).toBe('period=custom&from=2026-11-01&to=2026-11-30');
    expect(toDashboardSearchParams(parse('period=7d')).toString()).toBe('period=7d');
    expect(toDashboardSearchParams(parse('')).toString()).toBe('');
  });
});
