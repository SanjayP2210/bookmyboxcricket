import { addDaysToIsoDate, dashboardQuerySchema } from '@bookmyboxcricket/shared';

/** The dashboard's period: a preset relative to today (the business's date), or a custom range, kept in the URL. */
export const DASHBOARD_PERIODS = ['today', '7d', 'month', '30d', 'custom'] as const;

export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

export const DASHBOARD_PERIOD_LABELS: Record<DashboardPeriod, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  month: 'This month',
  '30d': 'Last 30 days',
  custom: 'Custom range',
};

export type PresetPeriod = Exclude<DashboardPeriod, 'custom'>;

export const DEFAULT_DASHBOARD_PERIOD: PresetPeriod = 'month';

export interface ResolvedPeriod {
  period: DashboardPeriod;
  from: string;
  to: string;
}

export function presetRange(period: PresetPeriod, today: string): ResolvedPeriod {
  switch (period) {
    case 'today':
      return { period, from: today, to: today };
    case '7d':
      return { period, from: addDaysToIsoDate(today, -6), to: today };
    case '30d':
      return { period, from: addDaysToIsoDate(today, -29), to: today };
    case 'month':
      return { period, from: `${today.slice(0, 8)}01`, to: today };
  }
}

/** The period in the URL; a missing, unknown or invalid one falls back to this month. */
export function parseDashboardPeriod(params: URLSearchParams, today: string): ResolvedPeriod {
  const period = DASHBOARD_PERIODS.find((value) => value === params.get('period')) ?? DEFAULT_DASHBOARD_PERIOD;
  if (period !== 'custom') return presetRange(period, today);
  const custom = dashboardQuerySchema.safeParse({ from: params.get('from') ?? '', to: params.get('to') ?? '' });
  return custom.success ? { period, ...custom.data } : presetRange(DEFAULT_DASHBOARD_PERIOD, today);
}

export function toDashboardSearchParams(resolved: ResolvedPeriod): URLSearchParams {
  const params = new URLSearchParams();
  if (resolved.period === DEFAULT_DASHBOARD_PERIOD) return params;
  params.set('period', resolved.period);
  if (resolved.period === 'custom') {
    params.set('from', resolved.from);
    params.set('to', resolved.to);
  }
  return params;
}
