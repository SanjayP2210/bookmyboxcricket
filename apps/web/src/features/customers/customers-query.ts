import { listCustomersQuerySchema, type ListCustomersQuery } from '@bookmyboxcricket/shared';

const DEFAULT_QUERY: ListCustomersQuery = listCustomersQuerySchema.parse({});

/** The customers list query from the URL. Invalid or tampered values fall back to defaults. */
export function parseCustomersQuery(params: URLSearchParams): ListCustomersQuery {
  const parsed = listCustomersQuerySchema.safeParse(Object.fromEntries(params));
  return parsed.success ? parsed.data : DEFAULT_QUERY;
}

/** URL search params for a query, omitting defaults to keep URLs short. */
export function toCustomersSearchParams(query: ListCustomersQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== DEFAULT_QUERY[key as keyof ListCustomersQuery]) params.set(key, String(value));
  }
  return params;
}
