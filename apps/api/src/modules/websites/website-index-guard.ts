import { compareIndex, expectedIndexes, listIndexes, type IndexedModel } from '../../config/index-plan.js';
import { AppError } from '../../utils/app-error.js';
import { logEvent } from '../../utils/logger.js';
import { WebsiteMedia } from './website-media.model.js';
import { BusinessWebsite } from './websites.model.js';

/**
 * The Website Builder's duplicate protection is its unique indexes: one website per business (`tenantId`), one per
 * address (`slug`), one per hostname, one record per uploaded image. The service code checks first, but only the index
 * closes the race between two simultaneous requests. Production never builds indexes by itself (`npm run db:indexes`
 * does, after approval), so a release deployed before them would silently lose that guarantee.
 *
 * This guard fails closed instead: a write that relies on a unique index is refused with 503 while any of them is not
 * in place, and nothing is written. It is read on every such write (one `listIndexes` per collection, read-only); those
 * writes are rare (first visit, address, hostname and image changes) and an index that later disappears is noticed.
 * It never creates or changes an index.
 */

const WEBSITE_MODELS: readonly IndexedModel[] = [BusinessWebsite, WebsiteMedia];

/** `collection.index` labels of the declared unique website indexes that are not in place exactly as declared. */
export async function missingWebsiteUniqueIndexes(models: readonly IndexedModel[] = WEBSITE_MODELS): Promise<string[]> {
  const missing: string[] = [];
  for (const model of models) {
    const existing = await listIndexes(model.collection);
    for (const spec of expectedIndexes(model)) {
      if (spec.unique && compareIndex(spec, existing).status !== 'present') {
        missing.push(`${model.collection.collectionName}.${spec.name}`);
      }
    }
  }
  return missing;
}

export const WEBSITE_INDEXES_NOT_READY = 'The Website Builder is not available yet because the server setup is not complete. Please try again later.';

/** Refuses (503) unless every unique website index is in place. Call before any write that relies on one. */
export async function assertWebsiteUniqueIndexes(models: readonly IndexedModel[] = WEBSITE_MODELS): Promise<void> {
  const missing = await missingWebsiteUniqueIndexes(models);
  if (missing.length === 0) return;
  logEvent('error', 'website.unique_indexes_missing', {
    missing,
    action: 'Run db:check-indexes, then db:indexes (see "Website Builder Release Gate" in DEPLOYMENT.md).',
  });
  throw AppError.serviceUnavailable(WEBSITE_INDEXES_NOT_READY);
}
