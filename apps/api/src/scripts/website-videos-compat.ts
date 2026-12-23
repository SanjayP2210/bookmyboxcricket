/**
 * Rolling the application back past the Website videos release, and forward again.
 *
 * The release before videos cannot read a website that uses them (its strict schemas refuse the `videos` setting and the
 * `VIDEO_SHOWCASE` and `VIDEO_GALLERY` sections): the Website Builder page fails to load and the public website answers
 * 404. This tool makes those websites readable by that release, and afterwards puts the video settings back. It never runs
 * by itself, and it never removes video configuration on its own: nothing changes without `--apply`, and `--apply` needs a
 * backup made by `export` that still matches the database.
 *
 *   npm run db:website-videos-compat -w @bookmyboxcricket/api -- <command> --confirm --expect <host/database> [options]
 *
 * The commands (check, export, downgrade, restore) are the shared ones described in `website-compat-tool.ts`. It never
 * touches `website_media` (the videos and images), the Cloudinary assets, users, businesses, bookings or any index. To go
 * back past both videos and Customer reviews, run both tools: each only touches its own settings, in either order.
 */
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { WebsiteMedia } from '../modules/websites/website-media.model.js';
import { downgradeParts, incompatibleParts, restoreConfig, restoreContent } from '../modules/websites/website-videos-compat.js';
import { runCompat, type CompatFeature, type CompatOptions } from './website-compat-tool.js';

export type { CompatOptions } from './website-compat-tool.js';

const USAGE = `
Makes websites that use Website videos readable by the release before them (for a rollback), and puts the video settings
back afterwards. Nothing runs unless you ask for it, nothing changes without --apply, and video settings are never
removed without a backup that matches the database.

Usage (set MONGODB_URI to the target database in the environment or the root .env):
  npm run db:website-videos-compat -w @bookmyboxcricket/api -- check     --confirm --expect <host/database> [--require-compatible]
  npm run db:website-videos-compat -w @bookmyboxcricket/api -- export    --confirm --expect <host/database> --out <backup.json>
  npm run db:website-videos-compat -w @bookmyboxcricket/api -- downgrade --confirm --expect <host/database> --backup <backup.json> [--apply]
  npm run db:website-videos-compat -w @bookmyboxcricket/api -- restore   --confirm --expect <host/database> --backup <backup.json> [--apply]

--expect is required: copy host/database from Atlas, and the command stops unless the connection string points exactly
there. The backup file holds website content (not secrets): keep it private and never commit it.
`;

const VIDEOS_FEATURE: CompatFeature = {
  tag: 'videos-compat',
  backupFormat: 'website-videos-compat-backup',
  usage: USAGE,
  name: 'Website videos',
  removes: 'the video settings and sections',
  settings: 'the video settings and sections',
  shows: 'the videos',
  docs: 'docs/website-videos.md ("Rolling back")',
  incompatibleParts,
  downgradeParts,
  restoreConfig,
  restoreContent,
  countExtra: () => WebsiteMedia.collection.countDocuments({ type: 'VIDEO' }),
  extraLabel: 'video record(s) in website_media',
  extraStat: 'Video records',
};

/** Runs one command and returns the process exit code (0 done, 1 refused, failed, or something still needs attention). */
export const runVideosCompat = (
  argv: readonly string[],
  environment: { mongodbUri: string | undefined; vercel: string | undefined },
  options: CompatOptions = {},
): Promise<number> => runCompat(VIDEOS_FEATURE, argv, environment, options);

// Only when run as a command (npm run db:website-videos-compat), never when imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runVideosCompat(process.argv.slice(2), { mongodbUri: env.MONGODB_URI, vercel: process.env.VERCEL })
    .then((code) => {
      process.exitCode = code;
    })
    .finally(() => {
      mongoose.disconnect().catch(() => undefined);
    });
}
