import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  defaultWebsiteSections,
  publishedWebsiteContentSchema,
  toStoredPublishedContent,
  toStoredWebsiteConfig,
  websiteConfigSchema,
  type WebsiteConfig,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { afterAll, describe, expect, it } from 'vitest';
import { useTestApp } from '../test/helpers.js';
import { AuditLog } from '../modules/audit-logs/audit-logs.model.js';
import { WebsiteReview } from '../modules/website-reviews/website-reviews.model.js';
import { BusinessWebsite } from '../modules/websites/websites.model.js';
import { runReviewsCompat } from './website-reviews-compat.js';

/**
 * The tool that makes websites readable by the release before Customer reviews, and puts the review settings back. Runs
 * on a throwaway in-memory database through the real command function; the connection is the test's own, never a
 * remote one.
 */
useTestApp();

const DATABASE = 'bookmyboxcricket-test';
const ENV = { mongodbUri: `mongodb://127.0.0.1:27017/${DATABASE}`, vercel: undefined };
const TARGET = `127.0.0.1:27017/${DATABASE}`;
const connect = async () => undefined;

const dir = mkdtempSync(path.join(tmpdir(), 'reviews-compat-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let fileCounter = 0;
const nextFile = () => path.join(dir, `backup-${(fileCounter += 1)}.json`);

function recorder() {
  const lines: string[] = [];
  return { lines, log: { info: (m: string) => lines.push(m), error: (m: string) => lines.push(`ERR ${m}`) }, text: () => lines.join('\n') };
}

type Env = { mongodbUri: string | undefined; vercel: string | undefined };
async function run(args: string[], overrides: { env?: Env; beforeWrite?: (slug: string) => Promise<void> } = {}) {
  const r = recorder();
  const code = await runReviewsCompat(args, overrides.env ?? ENV, { connect, log: r.log, now: () => new Date('2030-01-01T00:00:00.000Z'), ...(overrides.beforeWrite ? { beforeWrite: overrides.beforeWrite } : {}) });
  return { code, text: r.text() };
}
const gated = (command: string, ...rest: string[]) => [command, '--confirm', '--expect', TARGET, ...rest];

// ── data ──────────────────────────────────────────────────────

const REVIEW_TEXT = { heading: 'Player feedback', description: 'Played here? Tell us.' };
const withReviewsSection = (enabled: boolean) => defaultWebsiteSections().map((entry) => (entry.section === 'REVIEWS' ? { ...entry, enabled } : entry));

const usingReviews = (overrides: Partial<WebsiteConfig> = {}): WebsiteConfig =>
  websiteConfigSchema.parse({ about: 'About us', tagline: 'Floodlit', sections: withReviewsSection(true), reviews: REVIEW_TEXT, ...overrides });
const notUsingReviews = (): WebsiteConfig => websiteConfigSchema.parse({ about: 'About us', tagline: 'Floodlit' });

function contentFor(config: WebsiteConfig) {
  return publishedWebsiteContentSchema.parse({
    businessName: 'Boundary Box',
    theme: config.theme,
    primaryColor: null,
    secondaryColor: null,
    tagline: config.tagline,
    about: config.about,
    logo: null,
    favicon: null,
    hero: { heading: 'Boundary Box', description: null, image: null },
    contact: { phone: null, whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null },
    facilities: [],
    gallery: [],
    whyChooseUs: [],
    sections: config.sections.filter((entry) => entry.enabled).map((entry) => entry.section),
    seo: { title: null, description: null },
    reviews: config.reviews,
    bookingUrl: null,
  });
}

interface SeedOptions {
  slug: string;
  draft: WebsiteConfig;
  /** What the live copy was built from. Omit for a website that was never published. */
  live?: WebsiteConfig;
  status?: string;
}
const T0 = new Date('2030-02-01T10:00:00.000Z');
const PUBLISHED_AT = new Date('2030-02-01T11:00:00.000Z');

async function seed({ slug, draft, live, status }: SeedOptions) {
  const _id = new Types.ObjectId();
  const tenantId = new Types.ObjectId();
  await BusinessWebsite.collection.insertOne({
    _id,
    tenantId,
    slug,
    hostname: null,
    status: status ?? (live ? 'PUBLISHED' : 'DRAFT'),
    draft: toStoredWebsiteConfig(draft),
    published: live ? { version: 1, content: toStoredPublishedContent(contentFor(live)), sourceConfig: toStoredWebsiteConfig(live), mediaIds: [], galleryMediaIds: [] } : null,
    publishedAt: live ? PUBLISHED_AT : null,
    mediaLock: 0,
    createdAt: T0,
    updatedAt: T0,
  });
  return { _id, tenantId };
}

/** Every website as stored, by slug. */
async function stored() {
  const docs = await BusinessWebsite.collection.find({}).toArray();
  return Object.fromEntries(docs.map((doc) => [String(doc.slug), doc]));
}
const jsonOf = (value: unknown) => JSON.stringify(value);

/** Four websites: one that needs everything downgraded, one draft only, one live only, and one the old release reads already. */
async function seedMix() {
  await seed({ slug: 'all-parts', draft: usingReviews(), live: usingReviews() });
  await seed({ slug: 'draft-only', draft: usingReviews({ reviews: { heading: 'Draft heading', description: null } }) });
  await seed({ slug: 'live-only', draft: notUsingReviews(), live: usingReviews() });
  await seed({ slug: 'plain', draft: notUsingReviews(), live: notUsingReviews() });
  await WebsiteReview.collection.insertMany([
    { tenantId: new Types.ObjectId(), businessWebsiteId: new Types.ObjectId(), customerName: 'Asha', rating: 5, review: 'Great', status: 'APPROVED', createdAt: T0, updatedAt: T0 },
    { tenantId: new Types.ObjectId(), businessWebsiteId: new Types.ObjectId(), customerName: 'Rohan', rating: 4, review: 'Good', status: 'PENDING', createdAt: T0, updatedAt: T0 },
  ]);
}

// ── refusals ──────────────────────────────────────────────────

describe('refuses before reading or changing anything', () => {
  it.each([
    ['no command', ['--confirm', '--expect', TARGET], /Say what to do/],
    ['no --confirm', ['check', '--expect', TARGET], /without --confirm/],
    ['no --expect', ['check', '--confirm'], /--expect <host\/database> is required/],
    ['the wrong target', ['check', '--confirm', '--expect', '127.0.0.1:27017/another-database'], /points at/],
    ['export without --out', gated('export'), /needs --out/],
    ['downgrade --apply without a backup', gated('downgrade', '--apply'), /needs --backup/],
    ['restore without a backup', gated('restore'), /needs --backup/],
    ['--apply on a read-only command', gated('check', '--apply'), /--apply means nothing for check/],
  ])('%s', async (_name, args, message) => {
    await seedMix();
    const before = jsonOf(await stored());
    const result = await run(args);
    expect(result.code).toBe(1);
    expect(result.text).toMatch(message);
    expect(jsonOf(await stored())).toBe(before);
  });

  it('inside a Vercel deployment, and without a database address', async () => {
    await seedMix();
    expect((await run(gated('check'), { env: { ...ENV, vercel: '1' } })).code).toBe(1);
    expect((await run(gated('check'), { env: { mongodbUri: undefined, vercel: undefined } })).code).toBe(1);
  });

  it('a backup file that is missing, altered, not a backup, or from another database', async () => {
    await seedMix();
    const good = nextFile();
    expect((await run(gated('export', '--out', good))).code).toBe(0);

    const missing = await run(gated('downgrade', '--backup', path.join(dir, 'nope.json'), '--apply'));
    expect(missing.code).toBe(1);
    expect(missing.text).toMatch(/does not exist/);

    const altered = nextFile();
    writeFileSync(altered, readFileSync(good, 'utf8').replace('all-parts', 'tampered'));
    const alteredRun = await run(gated('downgrade', '--backup', altered, '--apply'));
    expect(alteredRun.code).toBe(1);
    expect(alteredRun.text).toMatch(/checksum/);

    const notBackup = nextFile();
    writeFileSync(notBackup, JSON.stringify({ hello: 'world' }));
    expect((await run(gated('restore', '--backup', notBackup))).text).toMatch(/not a backup made by this tool/);

    const garbage = nextFile();
    writeFileSync(garbage, 'not json at all');
    expect((await run(gated('restore', '--backup', garbage))).text).toMatch(/not valid JSON/);

    const other = JSON.parse(readFileSync(good, 'utf8')) as { target: string };
    other.target = 'cluster0.example.mongodb.net/production';
    const foreign = nextFile();
    writeFileSync(foreign, JSON.stringify(other));
    expect((await run(gated('downgrade', '--backup', foreign, '--apply'))).text).toMatch(/was taken from cluster0\.example\.mongodb\.net\/production/);
  });
});

// ── check ─────────────────────────────────────────────────────

describe('check', () => {
  it('lists exactly the websites the previous release cannot read, and changes nothing', async () => {
    await seedMix();
    const before = jsonOf(await stored());
    const result = await run(gated('check'));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/4 website\(s\) in total\. 3 cannot be read/);
    expect(result.text).toMatch(/all-parts \(PUBLISHED\): draft, live content, live source configuration/);
    expect(result.text).toMatch(/draft-only \(DRAFT\): draft/);
    expect(result.text).toMatch(/live-only \(PUBLISHED\): live content, live source configuration/);
    expect(result.text).not.toMatch(/plain \(/);
    expect(result.text).toMatch(/2 stored review\(s\)/);
    expect(jsonOf(await stored())).toBe(before);
  });

  it('is the gate with --require-compatible: exit 1 while any remain, 0 when none', async () => {
    await seedMix();
    expect((await run(gated('check', '--require-compatible'))).code).toBe(1);
    await BusinessWebsite.collection.deleteMany({ slug: { $in: ['all-parts', 'draft-only', 'live-only'] } });
    const clean = await run(gated('check', '--require-compatible'));
    expect(clean.code).toBe(0);
    expect(clean.text).toMatch(/Every website is readable by the previous release/);
  });

  it('finds a website that uses reviews however it got there (an older build wrote the full form)', async () => {
    const draft = usingReviews();
    const _id = new Types.ObjectId();
    await BusinessWebsite.collection.insertOne({ _id, tenantId: new Types.ObjectId(), slug: 'written-in-full', status: 'DRAFT', draft: { ...draft, reviews: { heading: null, description: null }, sections: withReviewsSection(false) }, published: null, publishedAt: null, createdAt: T0, updatedAt: T0 });
    const result = await run(gated('check', '--require-compatible'));
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/written-in-full \(DRAFT\): draft/);
  });
});

// ── export ────────────────────────────────────────────────────

describe('export', () => {
  it('writes only the websites that need attention, exactly as stored, and never overwrites', async () => {
    await seedMix();
    const before = jsonOf(await stored());
    const file = nextFile();
    const result = await run(gated('export', '--out', file));
    expect(result.code).toBe(0);
    expect(jsonOf(await stored())).toBe(before);

    const backup = JSON.parse(readFileSync(file, 'utf8')) as { format: string; version: number; target: string; checksum: string; websites: { slug: string; draft: unknown; liveContent: unknown; liveSource: unknown }[] };
    expect(backup.format).toBe('website-reviews-compat-backup');
    expect(backup.version).toBe(1);
    expect(backup.target).toBe(TARGET);
    expect(backup.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(backup.websites.map((site) => site.slug).sort()).toEqual(['all-parts', 'draft-only', 'live-only']);

    const docs = await stored();
    const allParts = backup.websites.find((site) => site.slug === 'all-parts');
    const doc = docs['all-parts'] as unknown as { draft: unknown; published: { content: unknown; sourceConfig: unknown } };
    expect(isDeepStrictEqual(allParts?.draft, JSON.parse(JSON.stringify(doc.draft)))).toBe(true);
    expect(isDeepStrictEqual(allParts?.liveContent, JSON.parse(JSON.stringify(doc.published.content)))).toBe(true);
    expect(isDeepStrictEqual(allParts?.liveSource, JSON.parse(JSON.stringify(doc.published.sourceConfig)))).toBe(true);

    const again = await run(gated('export', '--out', file));
    expect(again.code).toBe(1);
    expect(again.text).toMatch(/never overwritten/);
    expect(readFileSync(file, 'utf8')).toContain(backup.checksum);
  });

  it('writes an empty but valid backup when nothing needs attention', async () => {
    await seed({ slug: 'plain', draft: notUsingReviews(), live: notUsingReviews() });
    const file = nextFile();
    expect((await run(gated('export', '--out', file))).code).toBe(0);
    expect((JSON.parse(readFileSync(file, 'utf8')) as { websites: unknown[] }).websites).toEqual([]);
  });
});

// ── downgrade ─────────────────────────────────────────────────

describe('downgrade', () => {
  it('shows what it would do and changes nothing without --apply', async () => {
    await seedMix();
    const before = jsonOf(await stored());
    const result = await run(gated('downgrade'));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/Would downgrade all-parts/);
    expect(result.text).toMatch(/3 website\(s\) would change\. Nothing was changed/);
    expect(jsonOf(await stored())).toBe(before);
  });

  it('with --apply removes only the review settings and section, and leaves everything else exactly as it was', async () => {
    await seedMix();
    const file = nextFile();
    await run(gated('export', '--out', file));
    const before = await stored();
    const reviewsBefore = jsonOf(await WebsiteReview.collection.find({}).sort({ customerName: 1 }).toArray());

    const result = await run(gated('downgrade', '--backup', file, '--apply'));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/Downgraded 3 website\(s\), skipped 0\. 0 website\(s\) still need attention\. Stored reviews: 2 \(was 2\)/);

    const after = await stored();
    for (const slug of ['all-parts', 'draft-only', 'live-only']) {
      const doc = after[slug] as unknown as { draft: Record<string, unknown>; published: { content: Record<string, unknown>; sourceConfig: Record<string, unknown> } | null };
      expect(doc.draft).not.toHaveProperty('reviews');
      expect((doc.draft.sections as { section: string }[]).some((entry) => entry.section === 'REVIEWS')).toBe(false);
      if (doc.published) {
        expect(doc.published.content).not.toHaveProperty('reviews');
        expect(doc.published.content.sections).not.toContain('REVIEWS');
        expect(doc.published.sourceConfig).not.toHaveProperty('reviews');
        expect((doc.published.sourceConfig.sections as { section: string }[]).some((entry) => entry.section === 'REVIEWS')).toBe(false);
      }
      // Everything outside those three parts is byte for byte what it was, including updatedAt.
      const { draft: _d1, published: _p1, ...restBefore } = before[slug] as unknown as Record<string, unknown>;
      const { draft: _d2, published: _p2, ...restAfter } = doc as unknown as Record<string, unknown>;
      expect(jsonOf(restAfter)).toBe(jsonOf(restBefore));
      // And what remains of the three parts is the original minus the review pieces.
      const original = before[slug] as unknown as { draft: { sections: { section: string }[]; tagline: string } };
      expect(doc.draft.tagline).toBe(original.draft.tagline);
      expect(doc.draft.sections).toEqual(original.draft.sections.filter((entry) => entry.section !== 'REVIEWS'));
    }
    // A website the previous release already read is not touched at all.
    expect(jsonOf(after.plain)).toBe(jsonOf(before.plain));
    // The reviews themselves are never touched.
    expect(jsonOf(await WebsiteReview.collection.find({}).sort({ customerName: 1 }).toArray())).toBe(reviewsBefore);
    expect((await run(gated('check', '--require-compatible'))).code).toBe(0);
  });

  it('does nothing the second time', async () => {
    await seedMix();
    const file = nextFile();
    await run(gated('export', '--out', file));
    await run(gated('downgrade', '--backup', file, '--apply'));
    const settled = jsonOf(await stored());
    const again = await run(gated('downgrade', '--backup', file, '--apply'));
    expect(again.code).toBe(0);
    expect(again.text).toMatch(/Downgraded 0 website\(s\)/);
    expect(jsonOf(await stored())).toBe(settled);
  });

  it('refuses a backup that no longer matches the database, and changes nothing', async () => {
    await seedMix();
    const file = nextFile();
    await run(gated('export', '--out', file));
    // The business saved its draft after the backup was taken.
    await BusinessWebsite.collection.updateOne({ slug: 'all-parts' }, { $set: { 'draft.tagline': 'Changed after the backup' } });
    const before = jsonOf(await stored());
    const result = await run(gated('downgrade', '--backup', file, '--apply'));
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/does not match all-parts as it is now/);
    expect(jsonOf(await stored())).toBe(before);
  });

  it('refuses when a website that needs it is missing from the backup', async () => {
    await seed({ slug: 'first', draft: usingReviews() });
    const file = nextFile();
    await run(gated('export', '--out', file));
    await seed({ slug: 'second', draft: usingReviews() });
    const before = jsonOf(await stored());
    const result = await run(gated('downgrade', '--backup', file, '--apply'));
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/does not match second/);
    expect(jsonOf(await stored())).toBe(before);
  });

  it('leaves a website that is edited while it runs, says so, and finishes it on the next run', async () => {
    await seedMix();
    const file = nextFile();
    await run(gated('export', '--out', file));
    const result = await run(gated('downgrade', '--backup', file, '--apply'), {
      beforeWrite: async (slug) => {
        if (slug === 'draft-only') await BusinessWebsite.collection.updateOne({ slug }, { $set: { 'draft.tagline': 'Edited at that moment', updatedAt: new Date('2031-01-01T00:00:00.000Z') } });
      },
    });
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/draft-only was edited while this ran and was left as it is/);
    expect(result.text).toMatch(/Downgraded 2 website\(s\), skipped 1\. 1 website\(s\) still need attention/);
    const edited = (await stored())['draft-only'] as unknown as { draft: { tagline: string; reviews?: unknown } };
    expect(edited.draft.tagline).toBe('Edited at that moment');
    expect(edited.draft.reviews).toBeDefined();

    // The backup is now out of date for that website: export again, then finish.
    const second = nextFile();
    await run(gated('export', '--out', second));
    const finished = await run(gated('downgrade', '--backup', second, '--apply'));
    expect(finished.code).toBe(0);
    const done = (await stored())['draft-only'] as unknown as { draft: { tagline: string; reviews?: unknown } };
    expect(done.draft.tagline).toBe('Edited at that moment');
    expect(done.draft.reviews).toBeUndefined();
  });

  it('touches nothing but business_websites (no reviews, audit entries or other websites’ fields)', async () => {
    await seedMix();
    const audit = await AuditLog.countDocuments();
    const file = nextFile();
    await run(gated('export', '--out', file));
    await run(gated('downgrade', '--backup', file, '--apply'));
    expect(await WebsiteReview.countDocuments()).toBe(2);
    expect(await AuditLog.countDocuments()).toBe(audit);
  });
});

// ── restore ───────────────────────────────────────────────────

describe('restore', () => {
  async function downgraded() {
    await seedMix();
    const file = nextFile();
    await run(gated('export', '--out', file));
    const original = await stored();
    await run(gated('downgrade', '--backup', file, '--apply'));
    return { file, original };
  }

  it('shows what it would do and changes nothing without --apply', async () => {
    const { file } = await downgraded();
    const before = jsonOf(await stored());
    const result = await run(gated('restore', '--backup', file));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/Would restore all-parts/);
    expect(jsonOf(await stored())).toBe(before);
  });

  it('puts every website back exactly as it was when nothing changed in between', async () => {
    const { file, original } = await downgraded();
    const result = await run(gated('restore', '--backup', file, '--apply'));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/Restored 3 website\(s\), 0 needed nothing, skipped 0\. Stored reviews: 2 \(was 2\)/);
    const after = await stored();
    for (const slug of Object.keys(original)) {
      expect(isDeepStrictEqual(after[slug], original[slug]), slug).toBe(true);
      // Byte for byte as well: the key order is the original's.
      expect(jsonOf(after[slug]), slug).toBe(jsonOf(original[slug]));
    }
  });

  it('is safe to run twice', async () => {
    const { file } = await downgraded();
    await run(gated('restore', '--backup', file, '--apply'));
    const settled = jsonOf(await stored());
    const again = await run(gated('restore', '--backup', file, '--apply'));
    expect(again.code).toBe(0);
    expect(again.text).toMatch(/Restored 0 website\(s\), 3 needed nothing/);
    expect(jsonOf(await stored())).toBe(settled);
  });

  it('keeps edits made in the meantime and puts only the review settings back, in their place', async () => {
    const { file } = await downgraded();
    // The previous release edited the draft: a new tagline, and the sections reordered.
    const current = (await stored())['all-parts'] as unknown as { draft: { sections: { section: string; enabled: boolean }[] } };
    const reordered = [...current.draft.sections].reverse();
    await BusinessWebsite.collection.updateOne({ slug: 'all-parts' }, { $set: { 'draft.tagline': 'Edited on the previous release', 'draft.sections': reordered, updatedAt: new Date('2031-03-03T00:00:00.000Z') } });

    const result = await run(gated('restore', '--backup', file, '--apply'));
    expect(result.code).toBe(0);
    const restored = (await stored())['all-parts'] as unknown as { draft: { tagline: string; reviews: unknown; sections: { section: string; enabled: boolean }[] } };
    expect(restored.draft.tagline).toBe('Edited on the previous release');
    expect(restored.draft.reviews).toEqual(REVIEW_TEXT);
    const sections = restored.draft.sections.map((entry) => entry.section);
    expect(sections.filter((section) => section !== 'REVIEWS')).toEqual(reordered.map((entry) => entry.section));
    expect(restored.draft.sections.find((entry) => entry.section === 'REVIEWS')?.enabled).toBe(true);
    // Reviews followed the section they came after (Testimonials), in the reordered list.
    expect(sections.indexOf('REVIEWS')).toBe(sections.indexOf('TESTIMONIALS') + 1);
  });

  it('leaves a live copy alone when the website was published again after the backup, and says so', async () => {
    const { file } = await downgraded();
    await BusinessWebsite.collection.updateOne(
      { slug: 'all-parts' },
      { $set: { publishedAt: new Date('2031-03-03T12:00:00.000Z'), 'published.content.tagline': 'Published on the previous release', updatedAt: new Date('2031-03-03T12:00:00.000Z') } },
    );
    const result = await run(gated('restore', '--backup', file, '--apply'));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/all-parts: it was published again after the backup, so the live copy is left as it is/);
    const doc = (await stored())['all-parts'] as unknown as { draft: { reviews: unknown }; published: { content: { tagline: string; reviews?: unknown; sections: string[] } } };
    // The draft got its settings back; the newer live copy is exactly as published.
    expect(doc.draft.reviews).toEqual(REVIEW_TEXT);
    expect(doc.published.content.tagline).toBe('Published on the previous release');
    expect(doc.published.content.reviews).toBeUndefined();
    expect(doc.published.content.sections).not.toContain('REVIEWS');
  });

  it('does not overwrite a review setting the website has again, and tells what it skipped', async () => {
    const { file } = await downgraded();
    await BusinessWebsite.collection.updateOne({ slug: 'draft-only' }, { $set: { 'draft.reviews': { heading: 'Typed again by hand', description: null } } });
    await run(gated('restore', '--backup', file, '--apply'));
    const doc = (await stored())['draft-only'] as unknown as { draft: { reviews: { heading: string } } };
    expect(doc.draft.reviews.heading).toBe('Typed again by hand');
  });

  it('skips a website that no longer exists, and says so', async () => {
    const { file } = await downgraded();
    await BusinessWebsite.collection.deleteOne({ slug: 'draft-only' });
    const result = await run(gated('restore', '--backup', file, '--apply'));
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/draft-only: no longer exists\. Skipped/);
    expect(result.text).toMatch(/Restored 2 website\(s\)/);
  });

  it('never restores onto another business’s website that has the same address', async () => {
    const { file } = await downgraded();
    // The website was deleted and the address reused by a different business: ids no longer match.
    await BusinessWebsite.collection.deleteOne({ slug: 'draft-only' });
    await seed({ slug: 'draft-only', draft: notUsingReviews() });
    await run(gated('restore', '--backup', file, '--apply'));
    const doc = (await stored())['draft-only'] as unknown as { draft: { reviews?: unknown } };
    expect(doc.draft.reviews).toBeUndefined();
  });
});
