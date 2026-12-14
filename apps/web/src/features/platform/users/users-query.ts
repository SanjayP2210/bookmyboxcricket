import { listUsersQuerySchema, type ListUsersQuery } from '@bookmyboxcricket/shared';

const DEFAULT_QUERY: ListUsersQuery = listUsersQuerySchema.parse({});

/** The users list query from the URL. Invalid or tampered values fall back to defaults. */
export function parseUsersQuery(params: URLSearchParams): ListUsersQuery {
  const parsed = listUsersQuerySchema.safeParse(Object.fromEntries(params));
  return parsed.success ? parsed.data : DEFAULT_QUERY;
}

/** URL search params for a query, omitting defaults to keep URLs short. */
export function toUsersSearchParams(query: ListUsersQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== DEFAULT_QUERY[key as keyof ListUsersQuery]) params.set(key, String(value));
  }
  return params;
}
