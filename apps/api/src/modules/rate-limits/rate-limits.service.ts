import { AppError } from '../../utils/app-error.js';
import { RateLimit } from './rate-limits.model.js';

export interface RateLimitRule {
  key: string;
  limit: number;
  windowMs: number;
}

interface CounterDocument {
  count: number;
  expiresAt: Date;
}

/**
 * Counts one attempt against a fixed window, atomically: the window starts on the first attempt and the counter
 * resets once it has expired. Uses the driver directly because this is an aggregation-pipeline update.
 */
async function increment(rule: RateLimitRule, now: Date): Promise<CounterDocument> {
  const windowOpen = { $gt: ['$expiresAt', now] };
  const document = await RateLimit.collection.findOneAndUpdate(
    { key: rule.key },
    [
      {
        $set: {
          count: { $cond: [windowOpen, { $add: ['$count', 1] }, 1] },
          expiresAt: { $cond: [windowOpen, '$expiresAt', new Date(now.getTime() + rule.windowMs)] },
        },
      },
    ],
    { upsert: true, returnDocument: 'after', projection: { count: 1, expiresAt: 1 } },
  );
  if (!document) throw AppError.internal('Rate limit counter unavailable');
  return { count: Number(document.count), expiresAt: new Date(document.expiresAt as Date) };
}

/**
 * Records an attempt under every rule, then throws RATE_LIMITED if any limit is exceeded. Counting before the
 * attempt is processed means parallel requests cannot slip past the limit.
 */
export async function consumeRateLimits(rules: RateLimitRule[]): Promise<void> {
  const now = new Date();
  const counters = await Promise.all(rules.map((rule) => increment(rule, now)));

  let retryAfterMs = 0;
  counters.forEach((counter, index) => {
    const rule = rules[index];
    if (rule && counter.count > rule.limit) {
      retryAfterMs = Math.max(retryAfterMs, counter.expiresAt.getTime() - now.getTime());
    }
  });
  if (retryAfterMs > 0) {
    throw AppError.rateLimited(Math.max(1, Math.ceil(retryAfterMs / 1000)));
  }
}

export async function resetRateLimit(key: string): Promise<void> {
  await RateLimit.deleteOne({ key });
}
