import { listBookingsQuerySchema, type ListBookingsQuery } from '@bookmyboxcricket/shared';

/**
 * The bookings list query in the URL. The list starts at `today` (the business's date) unless the URL says
 * otherwise: an explicit `from`, or `dates=all` for no lower bound. Invalid or tampered values fall back to defaults.
 */
const ALL_DATES = 'all';

function defaults(today: string): ListBookingsQuery {
  return listBookingsQuerySchema.parse({ from: today });
}

export function parseBookingsQuery(params: URLSearchParams, today: string): ListBookingsQuery {
  const raw: Record<string, string> = Object.fromEntries(params);
  const allDates = raw.dates === ALL_DATES;
  delete raw.dates;
  if (!allDates && raw.from === undefined) raw.from = today;
  const parsed = listBookingsQuerySchema.safeParse(raw);
  return parsed.success ? parsed.data : defaults(today);
}

/**
 * The list for one day with no other filters, first page, earliest first. Where to send someone after a booking is made,
 * so no earlier filter, search or page can hide it.
 */
export function bookingsDayPath(date: string, today: string): string {
  const params = toBookingsSearchParams({ ...defaults(today), from: date, to: date }, today);
  return `/bookings?${params.toString()}`;
}

export function toBookingsSearchParams(query: ListBookingsQuery, today: string): URLSearchParams {
  const base = defaults(today);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === 'from') continue;
    if (value !== undefined && value !== base[key as keyof ListBookingsQuery]) params.set(key, String(value));
  }
  if (query.from === undefined) params.set('dates', ALL_DATES);
  else if (query.from !== today) params.set('from', query.from);
  return params;
}
