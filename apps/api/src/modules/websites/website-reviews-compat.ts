/**
 * Making stored websites readable by the release before Customer reviews, and putting the review settings back.
 *
 * That release validates a website's draft and its published snapshot with strict schemas that know neither the
 * `reviews` setting nor the `REVIEWS` section, so it refuses any stored document that has either: the admin page fails to
 * load and a published website answers 404. This release writes those two things only for a business that uses reviews
 * (`toStoredWebsiteConfig`), so only those websites need this module, and only before the application is rolled back.
 *
 * Everything here is pure: values in, values out. Nothing reads or writes a database; the script that does is
 * `scripts/website-reviews-compat.ts`. Values are `unknown` because they come straight from the database (the draft and
 * the snapshot are stored as untyped documents) and may be in any shape an older release wrote.
 */

const REVIEWS = 'REVIEWS';

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The three places a website keeps configuration: the draft, and the live snapshot's content and source configuration. */
export type ConfigPart = 'draft' | 'liveContent' | 'liveSource';

export interface ConfigParts {
  draft: unknown;
  liveContent: unknown;
  liveSource: unknown;
}

const isReviewsEntry = (entry: unknown): boolean => isRecord(entry) && entry.section === REVIEWS;

/** A draft or source configuration that the previous release would refuse: it has review settings or the section. */
export function configUsesReviews(config: unknown): boolean {
  if (!isRecord(config)) return false;
  return 'reviews' in config || (Array.isArray(config.sections) && config.sections.some(isReviewsEntry));
}

/** A published snapshot's content that the previous release would refuse. */
export function contentUsesReviews(content: unknown): boolean {
  if (!isRecord(content)) return false;
  return 'reviews' in content || (Array.isArray(content.sections) && content.sections.includes(REVIEWS));
}

/** Which of a website's stored parts the previous release could not read. Empty: it can read the whole website. */
export function incompatibleParts(parts: ConfigParts): ConfigPart[] {
  const found: ConfigPart[] = [];
  if (configUsesReviews(parts.draft)) found.push('draft');
  if (contentUsesReviews(parts.liveContent)) found.push('liveContent');
  if (configUsesReviews(parts.liveSource)) found.push('liveSource');
  return found;
}

/** A configuration without the review settings and without the Customer reviews section. Everything else is untouched. */
function stripConfig(config: Json): Json {
  const { reviews: _removed, ...rest } = config;
  return Array.isArray(rest.sections) ? { ...rest, sections: rest.sections.filter((entry) => !isReviewsEntry(entry)) } : rest;
}

function stripContent(content: Json): Json {
  const { reviews: _removed, ...rest } = content;
  return Array.isArray(rest.sections) ? { ...rest, sections: rest.sections.filter((entry) => entry !== REVIEWS) } : rest;
}

/**
 * What to write so the previous release can read this website: only the parts that need it, each with the review
 * settings and the section removed. Nothing else in them changes. Empty when there is nothing to do.
 */
export function downgradeParts(parts: ConfigParts): Partial<ConfigParts> {
  const changes: Partial<ConfigParts> = {};
  if (configUsesReviews(parts.draft) && isRecord(parts.draft)) changes.draft = stripConfig(parts.draft);
  if (contentUsesReviews(parts.liveContent) && isRecord(parts.liveContent)) changes.liveContent = stripContent(parts.liveContent);
  if (configUsesReviews(parts.liveSource) && isRecord(parts.liveSource)) changes.liveSource = stripConfig(parts.liveSource);
  return changes;
}

/**
 * Where to insert a section that went missing: right after the nearest section before it in the original order that the
 * current list still has, or first if there is none. The same place a website editor puts a missing section.
 */
function insertionIndex(current: readonly unknown[], original: readonly unknown[], originalIndex: number, same: (a: unknown, b: unknown) => boolean): number {
  for (let index = originalIndex - 1; index >= 0; index -= 1) {
    const found = current.findIndex((entry) => same(entry, original[index]));
    if (found !== -1) return found + 1;
  }
  return 0;
}

/** The result's keys in the order the original had them (new keys last), so a restored document is exactly what it was. */
function inOrderOf(original: Json, result: Json): Json {
  const ordered: Json = {};
  for (const key of Object.keys(original)) if (key in result) ordered[key] = result[key];
  for (const key of Object.keys(result)) if (!(key in ordered)) ordered[key] = result[key];
  return ordered;
}

/**
 * The review settings put back on a draft or a source configuration, from the original taken before the downgrade, onto
 * whatever the website holds now. Only the two review pieces are added, each only if the website does not already have
 * it, so anything edited in the meantime is kept. Null when there is nothing to put back.
 */
export function restoreConfig(current: unknown, original: unknown): Json | null {
  if (!isRecord(current) || !isRecord(original)) return null;
  let result: Json = current;
  if ('reviews' in original && !('reviews' in current)) result = { ...result, reviews: original.reviews };

  const originalSections = Array.isArray(original.sections) ? original.sections : [];
  const at = originalSections.findIndex(isReviewsEntry);
  const currentSections = Array.isArray(current.sections) ? current.sections : null;
  if (at !== -1 && currentSections && !currentSections.some(isReviewsEntry)) {
    const sections = [...currentSections];
    const sameSection = (a: unknown, b: unknown) => isRecord(a) && isRecord(b) && a.section === b.section;
    sections.splice(insertionIndex(sections, originalSections, at, sameSection), 0, originalSections[at]);
    result = { ...result, sections };
  }
  return result === current ? null : inOrderOf(original, result);
}

/** The same for a published snapshot's content (its `sections` are plain names, only those switched on). */
export function restoreContent(current: unknown, original: unknown): Json | null {
  if (!isRecord(current) || !isRecord(original)) return null;
  let result: Json = current;
  if ('reviews' in original && !('reviews' in current)) result = { ...result, reviews: original.reviews };

  const originalSections = Array.isArray(original.sections) ? original.sections : [];
  const at = originalSections.indexOf(REVIEWS);
  const currentSections = Array.isArray(current.sections) ? current.sections : null;
  if (at !== -1 && currentSections && !currentSections.includes(REVIEWS)) {
    const sections = [...currentSections];
    sections.splice(insertionIndex(sections, originalSections, at, (a, b) => a === b), 0, REVIEWS);
    result = { ...result, sections };
  }
  return result === current ? null : inOrderOf(original, result);
}
