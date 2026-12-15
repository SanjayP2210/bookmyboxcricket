import { parseDashboardPeriod, toDashboardSearchParams, type ResolvedPeriod } from '@/features/dashboard/dashboard-period';

/**
 * Report filters live in the URL, so a report can be bookmarked or shared. The period uses the dashboard's presets
 * (default: this month); other values are dropped when missing, unknown or invalid.
 */

const PERIOD_KEYS = ['period', 'from', 'to'];
const OBJECT_ID = /^[a-f\d]{24}$/i;

export const readPeriod = (params: URLSearchParams, today: string): ResolvedPeriod => parseDashboardPeriod(params, today);

/** The params with a new period, back on the first page. */
export function withPeriod(params: URLSearchParams, period: ResolvedPeriod): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of [...PERIOD_KEYS, 'page']) next.delete(key);
  for (const [key, value] of toDashboardSearchParams(period)) next.set(key, value);
  return next;
}

/** The params with one value changed (removed when empty), back on the first page unless the page itself changed. */
export function withParam(params: URLSearchParams, key: string, value: string | number | undefined): URLSearchParams {
  const next = new URLSearchParams(params);
  if (value === undefined || value === '') next.delete(key);
  else next.set(key, String(value));
  if (key !== 'page') next.delete('page');
  return next;
}

export function readOption<TOption extends string>(params: URLSearchParams, key: string, options: readonly TOption[]): TOption | undefined {
  return options.find((option) => option === params.get(key));
}

export function readPage(params: URLSearchParams): number {
  const page = Number(params.get('page'));
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

export function readFacilityId(params: URLSearchParams): string | undefined {
  const id = params.get('facilityId') ?? '';
  return OBJECT_ID.test(id) ? id : undefined;
}
