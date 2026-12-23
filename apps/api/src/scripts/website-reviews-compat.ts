/**
 * Rolling the application back past the Customer reviews release, and forward again.
 *
 * The release before reviews cannot read a website that uses them (its strict schemas refuse the `reviews` setting and the
 * `REVIEWS` section): the Website Builder page fails to load and the public website answers 404. This tool makes those
 * websites readable by that release, and afterwards puts the review settings back. It never runs by itself: a deploy, a
 * rollback and the application never call it.
 *
 *   npm run db:website-reviews-compat -w @bookmyboxcricket/api -- <command> --confirm --expect <host/database> [options]
 *
 * The commands (check, export, downgrade, restore) are the shared ones described in `website-compat-tool.ts`. It never
 * touches `website_reviews` (the reviews themselves), users, businesses, bookings or any index.
 */
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';
import { env } from '../config/env.js';
import { WebsiteReview } from '../modules/website-reviews/website-reviews.model.js';
import { downgradeParts, incompatibleParts, restoreConfig, restoreContent } from '../modules/websites/website-reviews-compat.js';
import { runCompat, type CompatFeature, type CompatOptions } from './website-compat-tool.js';

export type { CompatOptions } from './website-compat-tool.js';

const USAGE = `
Makes websites that use Customer reviews readable by the release before them (for a rollback), and puts the review
settings back afterwards. Nothing runs unless you ask for it, and nothing changes without --apply.

Usage (set MONGODB_URI to the target database in the environment or the root .env):
  npm run db:website-reviews-compat -w @bookmyboxcricket/api -- check     --confirm --expect <host/database> [--require-compatible]
  npm run db:website-reviews-compat -w @bookmyboxcricket/api -- export    --confirm --expect <host/database> --out <backup.json>
  npm run db:website-reviews-compat -w @bookmyboxcricket/api -- downgrade --confirm --expect <host/database> --backup <backup.json> [--apply]
  npm run db:website-reviews-compat -w @bookmyboxcricket/api -- restore   --confirm --expect <host/database> --backup <backup.json> [--apply]

--expect is required: copy host/database from Atlas, and the command stops unless the connection string points exactly
there. The backup file holds website content (not secrets): keep it private and never commit it.
`;

const REVIEWS_FEATURE: CompatFeature = {
  tag: 'reviews-compat',
  backupFormat: 'website-reviews-compat-backup',
  usage: USAGE,
  name: 'Customer reviews',
  removes: 'the review settings and section',
  settings: 'the review settings',
  shows: 'reviews',
  docs: 'docs/website-reviews.md',
  incompatibleParts,
  downgradeParts,
  restoreConfig,
  restoreContent,
  countExtra: () => WebsiteReview.collection.countDocuments({}),
  extraLabel: 'stored review(s) in website_reviews',
  extraStat: 'Stored reviews',
};

/** Runs one command and returns the process exit code (0 done, 1 refused, failed, or something still needs attention). */
export const runReviewsCompat = (
  argv: readonly string[],
  environment: { mongodbUri: string | undefined; vercel: string | undefined },
  options: CompatOptions = {},
): Promise<number> => runCompat(REVIEWS_FEATURE, argv, environment, options);

// Only when run as a command (npm run db:website-reviews-compat), never when imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runReviewsCompat(process.argv.slice(2), { mongodbUri: env.MONGODB_URI, vercel: process.env.VERCEL })
    .then((code) => {
      process.exitCode = code;
    })
    .finally(() => {
      mongoose.disconnect().catch(() => undefined);
    });
}
