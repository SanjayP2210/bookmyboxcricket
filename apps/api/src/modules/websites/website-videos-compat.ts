/**
 * Making stored websites readable by the release before Website videos, and putting the video settings back.
 *
 * That release validates a website's draft and its published snapshot with strict schemas that know neither the `videos`
 * setting nor the `VIDEO_SHOWCASE` and `VIDEO_GALLERY` sections, so it refuses any stored document that has any of them:
 * the admin page fails to load and a published website answers 404. This release writes those only for a business that
 * uses video (`toStoredWebsiteConfig`), so only those websites need this module, and only before the application is
 * rolled back.
 *
 * The rules are the shared ones in `website-feature-compat.ts`, described here by what videos add. Everything is pure:
 * values in, values out. Nothing reads or writes a database; the script that does is `scripts/website-videos-compat.ts`.
 * The videos themselves (`website_media` records and Cloudinary assets) are never touched: only the choice of which
 * video appears where is taken out of the website, and put back from the backup.
 */
import { createFeatureCompat } from './website-feature-compat.js';

export type { ConfigPart, ConfigParts } from './website-feature-compat.js';

export const VIDEO_SECTIONS = ['VIDEO_SHOWCASE', 'VIDEO_GALLERY'] as const;

const compat = createFeatureCompat({ key: 'videos', sections: VIDEO_SECTIONS });

/** A draft or source configuration that the previous release would refuse: it has video settings or a video section. */
export const configUsesVideos = compat.configUses;

/** A published snapshot's content that the previous release would refuse. */
export const contentUsesVideos = compat.contentUses;

export const { incompatibleParts, downgradeParts, restoreConfig, restoreContent } = compat;
