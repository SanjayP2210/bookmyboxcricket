import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { consumeRateLimits } from '../rate-limits/rate-limits.service.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * Limits on the two image endpoints that talk to Cloudinary, so a signed-in Owner or Admin cannot use them to run up
 * signatures, uploads or Admin API calls. Platform-wide security settings, like the sign-in limits, not per-business
 * configuration. A website holds at most 40 images, so even a full bulk upload with retries stays well inside them.
 */
export const WEBSITE_MEDIA_RATE_LIMITS = {
  /** Per person, so one user's burst is stopped soon. */
  perUser: { limit: 60, windowMs: 10 * MINUTE_MS },
  /** Per business across all its users, so several users cannot multiply the allowance. */
  perTenant: { limit: 200, windowMs: HOUR_MS },
} as const;

/** Which endpoint is counted: each has its own budget. */
export type WebsiteMediaAction = 'sign' | 'register' | 'check';

/**
 * Counts one request against the person's and the business's budgets for `action`, and answers 429 with Retry-After
 * when either is spent. Runs after authentication and the permission check, so only allowed callers consume it.
 */
export function websiteMediaRateLimit(action: WebsiteMediaAction): RequestHandler {
  return async (req, _res, next) => {
    const userId = getAuth(req).user.id;
    const tenantId = getTenant(req).tenantId.toString();
    const { perUser, perTenant } = WEBSITE_MEDIA_RATE_LIMITS;
    await consumeRateLimits([
      { key: `website-media:${action}:user:${userId}`, ...perUser },
      { key: `website-media:${action}:tenant:${tenantId}`, ...perTenant },
    ]);
    next();
  };
}
