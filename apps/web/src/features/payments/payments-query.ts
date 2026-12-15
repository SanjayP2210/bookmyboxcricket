import { listPaymentsQuerySchema, type ListPaymentsQuery } from '@bookmyboxcricket/shared';

/** The payments list query in the URL: only values that differ from the defaults. Invalid values fall back to them. */
const DEFAULTS: ListPaymentsQuery = listPaymentsQuerySchema.parse({});

export function parsePaymentsQuery(params: URLSearchParams): ListPaymentsQuery {
  const parsed = listPaymentsQuerySchema.safeParse(Object.fromEntries(params));
  return parsed.success ? parsed.data : DEFAULTS;
}

export function toPaymentsSearchParams(query: ListPaymentsQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== DEFAULTS[key as keyof ListPaymentsQuery]) params.set(key, String(value));
  }
  return params;
}
