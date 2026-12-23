import type { RequestHandler } from 'express';
import { consumeRateLimits } from '../modules/rate-limits/rate-limits.service.js';
import { getRequestContext } from '../utils/request-context.js';

/** Requests one client address may make to the public API per window. Reads only, so generous; abuse is still capped. */
export const PUBLIC_API_RATE_LIMIT = { limit: 120, windowMs: 60_000 } as const;

/**
 * Public routes: no session, so the limit is per client IP (`TRUST_PROXY` makes that the real visitor behind Vercel).
 * Counted before anything else runs, using the same store as the sign-in limits. Every request counts, found or not,
 * so enumerating slugs is throttled too.
 */
export const publicRateLimit: RequestHandler = async (req, _res, next) => {
  const { ip } = getRequestContext(req);
  await consumeRateLimits([{ key: `public-api:ip:${ip ?? 'unknown'}`, ...PUBLIC_API_RATE_LIMIT }]);
  next();
};
