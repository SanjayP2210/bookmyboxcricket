import type { Request } from 'express';
import { getRequestContext } from '../../utils/request-context.js';
import { requestHost } from '../../utils/request-host.js';
import { consumeRateLimits } from '../rate-limits/rate-limits.service.js';

const HOUR_MS = 60 * 60_000;

/**
 * Limits on posting a review, on top of the public API's general per-IP limit. Platform-wide abuse settings, not
 * per-business configuration. Generous enough for a group of customers sharing one venue network, tight enough that one
 * source cannot fill a business's inbox.
 */
export const REVIEW_SUBMIT_RATE_LIMITS = {
  /** One client address, one website. */
  perIpPerWebsite: { limit: 10, windowMs: HOUR_MS },
  /** One client address, every website. */
  perIp: { limit: 30, windowMs: HOUR_MS },
  /** Everyone together, one website: a coordinated flood from many addresses. */
  perWebsite: { limit: 100, windowMs: HOUR_MS },
} as const;

/** Where a review is going, named without looking it up: the slug from the path, or the host on a site's own domain. */
export type ReviewTarget = { kind: 'slug'; slug: string } | { kind: 'host' };

/**
 * Counts one submission against the client's and the website's budgets and answers 429 (Retry-After) when one is spent.
 * Called after the body has been validated, so a mistyped form costs nothing, and before any database lookup, so even
 * unknown addresses are throttled.
 */
export async function consumeReviewSubmitLimits(req: Request, target: ReviewTarget): Promise<void> {
  const ip = getRequestContext(req).ip ?? 'unknown';
  const site = (target.kind === 'slug' ? `slug:${target.slug}` : `host:${requestHost(req) ?? ''}`).slice(0, 253).toLowerCase();
  const { perIpPerWebsite, perIp, perWebsite } = REVIEW_SUBMIT_RATE_LIMITS;
  await consumeRateLimits([
    { key: `review-submit:site:${site}:ip:${ip}`, ...perIpPerWebsite },
    { key: `review-submit:ip:${ip}`, ...perIp },
    { key: `review-submit:site:${site}`, ...perWebsite },
  ]);
}
