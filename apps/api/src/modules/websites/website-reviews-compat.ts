/**
 * Making stored websites readable by the release before Customer reviews, and putting the review settings back.
 *
 * That release validates a website's draft and its published snapshot with strict schemas that know neither the
 * `reviews` setting nor the `REVIEWS` section, so it refuses any stored document that has either: the admin page fails to
 * load and a published website answers 404. This release writes those two things only for a business that uses reviews
 * (`toStoredWebsiteConfig`), so only those websites need this module, and only before the application is rolled back.
 *
 * The rules are the shared ones in `website-feature-compat.ts`, described here by what reviews add. Everything is pure:
 * values in, values out. Nothing reads or writes a database; the script that does is `scripts/website-reviews-compat.ts`.
 */
import { createFeatureCompat } from './website-feature-compat.js';

export type { ConfigPart, ConfigParts } from './website-feature-compat.js';

const compat = createFeatureCompat({ key: 'reviews', sections: ['REVIEWS'] });

/** A draft or source configuration that the previous release would refuse: it has review settings or the section. */
export const configUsesReviews = compat.configUses;

/** A published snapshot's content that the previous release would refuse. */
export const contentUsesReviews = compat.contentUses;

export const { incompatibleParts, downgradeParts, restoreConfig, restoreContent } = compat;
