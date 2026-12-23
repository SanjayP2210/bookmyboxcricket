import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  defaultWebsiteSections,
  emptyPublicVideos,
  publishedWebsiteContentSchema,
  toStoredPublishedContent,
  toStoredWebsiteConfig,
  websiteConfigSchema,
  type WebsiteConfig,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { afterAll, describe, expect, it } from 'vitest';
import { useTestApp } from '../test/helpers.js';
import { WebsiteMedia } from '../modules/websites/website-media.model.js';
import { BusinessWebsite } from '../modules/websites/websites.model.js';
import { runReviewsCompat } from './website-reviews-compat.js';
import { runVideosCompat } from './website-videos-compat.js';

/**
 * The tool that makes websites readable by the release before Website videos, and puts the video settings back. Runs on
 * a throwaway in-memory database through the real command function; the connection is the test's own, never a remote one.
 * The same engine and the same flow as the Customer reviews tool, which has its own tests.
 */
useTestApp();

const DATABASE = 'bookmyboxcricket-test';
const ENV = { mongodbUri: `mongodb://127.0.0.1:27017/${DATABASE}`, vercel: undefined };
const TARGET = `127.0.0.1:27017/${DATABASE}`;
const connect = async () => undefined;

const dir = mkdtempSync(path.join(tmpdir(), 'videos-compat-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let fileCounter = 0;
const nextFile = () => path.join(dir, `backup-${(fileCounter += 1)}.json`);

function recorder() {
  const lines: string[] = [];
  return { log: { info: (m: string) => lines.push(m), error: (m: string) => lines.push(`ERR ${m}`) }, text: () => lines.join('\n') };
}

type Env = { mongodbUri: string | undefined; vercel: string | undefined };
async function run(args: string[], overrides: { env?: Env; beforeWrite?: (slug: string) => Promise<void> } = {}) {
  const r = recorder();
  const code = await runVideosCompat(args, overrides.env ?? ENV, { connect, log: r.log, now: () => new Date('2030-01-01T00:00:00.000Z'), ...(overrides.beforeWrite ? { beforeWrite: overrides.beforeWrite } : {}) });
  return { code, text: r.text() };
}
const gated = (command: string, ...rest: string[]) => [command, '--confirm', '--expect', TARGET, ...rest];

// ── data ──────────────────────────────────────────────────────

const VIDEO_A = 'a'.repeat(24);
const VIDEO_B = 'b'.repeat(24);
const withSections = (on: string[]) => defaultWebsiteSections().map((entry) => ({ ...entry, enabled: on.includes(entry.section) || (entry.enabled && !entry.section.startsWith('VIDEO_')) }));

const usingVideos = (overrides: Partial<WebsiteConfig> = {}): WebsiteConfig =>
  websiteConfigSchema.parse({
    about: 'About us',
    tagline: 'Floodlit',
    sections: withSections(['VIDEO_SHOWCASE', 'VIDEO_GALLERY']),
    videos: { showcase: { heading: 'Match day', description: null, videoId: VIDEO_A }, gallery: { heading: null, description: 'More', videoIds: [VIDEO_B, VIDEO_A] } },
    ...overrides,
  });
const notUsingVideos = (): WebsiteConfig => websiteConfigSchema.parse({ about: 'About us', tagline: 'Floodlit' });

function contentFor(config: WebsiteConfig) {
  const video = (n: string) => ({ url: `https://res.cloudinary.com/demo/video/upload/v1/${n}.mp4`, title: n, description: null, durationSeconds: 10 });
  const on = new Set(config.sections.filter((entry) => entry.enabled).map((entry) => entry.section));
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
    videos: {
      showcase: { heading: config.videos.showcase.heading, description: config.videos.showcase.description, video: on.has('VIDEO_SHOWCASE') ? video('showcase') : null },
      gallery: { heading: config.videos.gallery.heading, description: config.videos.gallery.description, items: on.has('VIDEO_GALLERY') ? [video('one'), video('two')] : [] },
    },
    bookingUrl: null,
  });
}

const T0 = new Date('2030-02-01T10:00:00.000Z');
const PUBLISHED_AT = new Date('2030-02-01T11:00:00.000Z');

async function seed({ slug, draft, live }: { slug: string; draft: WebsiteConfig; live?: WebsiteConfig }) {
  const _id = new Types.ObjectId();
  await BusinessWebsite.collection.insertOne({
    _id,
    tenantId: new Types.ObjectId(),
    slug,
    hostname: null,
    status: live ? 'PUBLISHED' : 'DRAFT',
    draft: toStoredWebsiteConfig(draft),
    published: live ? { version: 1, content: toStoredPublishedContent(contentFor(live)), sourceConfig: toStoredWebsiteConfig(live), mediaIds: [], galleryMediaIds: [] } : null,
    publishedAt: live ? PUBLISHED_AT : null,
    mediaLock: 0,
    createdAt: T0,
    updatedAt: T0,
  });
}

async function stored() {
  const docs = await BusinessWebsite.collection.find({}).toArray();
  return Object.fromEntries(docs.map((doc) => [String(doc.slug), doc]));
}
const jsonOf = (value: unknown) => JSON.stringify(value);

async function seedMix() {
  await seed({ slug: 'all-parts', draft: usingVideos(), live: usingVideos() });
  await seed({ slug: 'draft-only', draft: usingVideos({ videos: { showcase: { heading: 'Draft heading', description: null, videoId: null }, gallery: { heading: null, description: null, videoIds: [] } } }) });
  await seed({ slug: 'live-only', draft: notUsingVideos(), live: usingVideos() });
  await seed({ slug: 'plain', draft: notUsingVideos(), live: notUsingVideos() });
  await WebsiteMedia.collection.insertMany([
    { tenantId: new Types.ObjectId(), businessWebsiteId: new Types.ObjectId(), type: 'VIDEO', cloudinaryPublicId: 'bookmybox/test/a/videos/one', secureUrl: 'https://res.cloudinary.com/demo/video/upload/v1/one.mp4', format: 'mp4', bytes: 5, createdAt: T0, updatedAt: T0 },
    { tenantId: new Types.ObjectId(), businessWebsiteId: new Types.ObjectId(), type: 'GALLERY', cloudinaryPublicId: 'x/img', secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/img.jpg', format: 'jpg', bytes: 5, createdAt: T0, updatedAt: T0 },
  ]);
}

const videoParts = (doc: Record<string, unknown>) => {
  const published = doc.published as { content?: Record<string, unknown>; sourceConfig?: Record<string, unknown> } | null;
  return { draft: doc.draft as Record<string, unknown>, content: published?.content, source: published?.sourceConfig };
};
const hasVideo = (value: Record<string, unknown> | undefined) =>
  value !== undefined && ('videos' in value || JSON.stringify(value.sections ?? []).includes('VIDEO_'));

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

  it('a backup that is altered, from another tool, or from another database', async () => {
    await seedMix();
    const good = nextFile();
    expect((await run(gated('export', '--out', good))).code).toBe(0);

    const altered = nextFile();
    writeFileSync(altered, readFileSync(good, 'utf8').replace('all-parts', 'tampered'));
    expect((await run(gated('downgrade', '--backup', altered, '--apply'))).text).toMatch(/checksum/);

    // A backup made by the Customer reviews tool cannot be used by this one.
    const reviewsBackup = nextFile();
    expect(await runReviewsCompat(gated('export', '--out', reviewsBackup), ENV, { connect, log: recorder().log })).toBe(0);
    const wrong = await run(gated('restore', '--backup', reviewsBackup));
    expect(wrong.code).toBe(1);
    expect(wrong.text).toMatch(/not a backup made by this tool/);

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
    expect(result.text).toMatch(/4 website\(s\) in total\. 3 cannot be read by the release before Website videos/);
    expect(result.text).toMatch(/all-parts \(PUBLISHED\): draft, live content, live source configuration/);
    expect(result.text).toMatch(/draft-only \(DRAFT\): draft/);
    expect(result.text).toMatch(/live-only \(PUBLISHED\): live content, live source configuration/);
    expect(result.text).not.toMatch(/plain \(/);
    expect(result.text).toMatch(/1 video record\(s\) in website_media/);
    expect(result.text).toMatch(/docs\/website-videos\.md/);
    expect(jsonOf(await stored())).toBe(before);
  });

  it('is the gate with --require-compatible: fails while any website needs attention, passes when none does', async () => {
    await seedMix();
    expect((await run(gated('check', '--require-compatible'))).code).toBe(1);
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    await run(gated('downgrade', '--backup', backup, '--apply'));
    const after = await run(gated('check', '--require-compatible'));
    expect(after.code).toBe(0);
    expect(after.text).toMatch(/Every website is readable by the previous release/);
  });

  it('finds nothing in a database whose websites never used video', async () => {
    await seed({ slug: 'plain', draft: notUsingVideos(), live: notUsingVideos() });
    const result = await run(gated('check', '--require-compatible'));
    expect(result.code).toBe(0);
  });
});

// ── export ────────────────────────────────────────────────────

describe('export', () => {
  it('writes only the websites that need attention, exactly as stored, never overwrites, and does not change the database', async () => {
    await seedMix();
    const before = jsonOf(await stored());
    const file = nextFile();
    const result = await run(gated('export', '--out', file));
    expect(result.code).toBe(0);
    const backup = JSON.parse(readFileSync(file, 'utf8')) as { format: string; websites: { slug: string; draft: unknown }[] };
    expect(backup.format).toBe('website-videos-compat-backup');
    expect(backup.websites.map((site) => site.slug).sort()).toEqual(['all-parts', 'draft-only', 'live-only']);
    expect(jsonOf(await stored())).toBe(before);
    const again = await run(gated('export', '--out', file));
    expect(again.code).toBe(1);
    expect(again.text).toMatch(/already exists/);
  });
});

// ── downgrade ─────────────────────────────────────────────────

describe('downgrade', () => {
  it('shows what it would do and changes nothing without --apply', async () => {
    await seedMix();
    const before = jsonOf(await stored());
    const result = await run(gated('downgrade'));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/Would downgrade all-parts \(PUBLISHED\): remove the video settings and sections from the draft, live content, live source configuration/);
    expect(result.text).toMatch(/Nothing was changed: add --apply/);
    expect(jsonOf(await stored())).toBe(before);
  });

  it('with --apply removes only the video settings and sections, and leaves everything else, the media and the reviews alone', async () => {
    await seedMix();
    const before = await stored();
    const mediaBefore = jsonOf(await WebsiteMedia.collection.find({}).sort({ cloudinaryPublicId: 1 }).toArray());
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    const result = await run(gated('downgrade', '--backup', backup, '--apply'));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/Downgraded 3 website\(s\), skipped 0\. 0 website\(s\) still need attention\. Video records: 1 \(was 1\)/);

    const after = await stored();
    for (const slug of ['all-parts', 'draft-only', 'live-only']) {
      const parts = videoParts(after[slug] as Record<string, unknown>);
      expect(hasVideo(parts.draft), `${slug} draft`).toBe(false);
      expect(hasVideo(parts.content), `${slug} content`).toBe(false);
      expect(hasVideo(parts.source), `${slug} source`).toBe(false);
      // Nothing else changed: same other fields, same remaining sections in the same order, same update time.
      const was = videoParts(before[slug] as Record<string, unknown>);
      const { videos: _v, sections: sectionsBefore, ...restBefore } = was.draft as Record<string, unknown>;
      const { sections: sectionsAfter, ...restAfter } = parts.draft;
      expect(restAfter).toEqual(restBefore);
      expect(sectionsAfter).toEqual((sectionsBefore as { section: string }[]).filter((entry) => !entry.section.startsWith('VIDEO_')));
      expect((after[slug] as unknown as { updatedAt: Date }).updatedAt).toEqual(T0);
    }
    expect(jsonOf(after.plain)).toBe(jsonOf(before.plain));
    expect(jsonOf(await WebsiteMedia.collection.find({}).sort({ cloudinaryPublicId: 1 }).toArray())).toBe(mediaBefore);
    // The published snapshot keeps the other published content (the title, the other sections).
    const live = videoParts(after['all-parts'] as Record<string, unknown>).content as { tagline: string; sections: string[] };
    expect(live.tagline).toBe('Floodlit');
    expect(live.sections).not.toContain('VIDEO_SHOWCASE');
  });

  it('leaves the Customer reviews settings of the same website alone', async () => {
    await seed({
      slug: 'both',
      draft: usingVideos({ reviews: { heading: 'Kind words', description: null }, sections: withSections(['VIDEO_SHOWCASE', 'REVIEWS']) }),
    });
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    await run(gated('downgrade', '--backup', backup, '--apply'));
    const draft = videoParts((await stored()).both as Record<string, unknown>).draft as { reviews?: { heading: string }; sections: { section: string; enabled: boolean }[] };
    expect(draft.reviews?.heading).toBe('Kind words');
    expect(draft.sections.find((entry) => entry.section === 'REVIEWS')?.enabled).toBe(true);
    expect(hasVideo(draft)).toBe(false);
  });

  it('does nothing the second time', async () => {
    await seedMix();
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    await run(gated('downgrade', '--backup', backup, '--apply'));
    const once = jsonOf(await stored());
    const second = await run(gated('downgrade', '--backup', backup, '--apply'));
    expect(second.code).toBe(0);
    expect(second.text).toMatch(/Downgraded 0 website/);
    expect(jsonOf(await stored())).toBe(once);
  });

  it('refuses a backup that no longer matches the database, or that lacks a website, and changes nothing', async () => {
    await seedMix();
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    await BusinessWebsite.collection.updateOne({ slug: 'all-parts' }, { $set: { 'draft.tagline': 'Edited after the backup' } });
    const before = jsonOf(await stored());
    const stale = await run(gated('downgrade', '--backup', backup, '--apply'));
    expect(stale.code).toBe(1);
    expect(stale.text).toMatch(/does not match all-parts as it is now/);
    expect(jsonOf(await stored())).toBe(before);

    await seed({ slug: 'new-one', draft: usingVideos() });
    const beforeMissing = jsonOf(await stored());
    const missing = await run(gated('downgrade', '--backup', backup, '--apply'));
    expect(missing.code).toBe(1);
    expect(jsonOf(await stored())).toBe(beforeMissing);
  });

  it('leaves a website that is edited while it runs, says so, and finishes it on the next run', async () => {
    await seed({ slug: 'busy', draft: usingVideos() });
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    const result = await run(gated('downgrade', '--backup', backup, '--apply'), {
      beforeWrite: async () => {
        await BusinessWebsite.collection.updateOne({ slug: 'busy' }, { $set: { updatedAt: new Date('2031-01-01T00:00:00.000Z') } });
      },
    });
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/busy was edited while this ran and was left as it is/);
    expect(hasVideo(videoParts((await stored()).busy as Record<string, unknown>).draft)).toBe(true);
    // The edit changed the website, so the backup is stale: export again, then it finishes.
    const second = nextFile();
    await run(gated('export', '--out', second));
    expect((await run(gated('downgrade', '--backup', second, '--apply'))).code).toBe(0);
    expect(hasVideo(videoParts((await stored()).busy as Record<string, unknown>).draft)).toBe(false);
  });
});

// ── restore ───────────────────────────────────────────────────

describe('restore', () => {
  it('puts every website back exactly as it was when nothing changed in between', async () => {
    await seedMix();
    const before = await stored();
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    await run(gated('downgrade', '--backup', backup, '--apply'));
    const dry = await run(gated('restore', '--backup', backup));
    expect(dry.text).toMatch(/Would restore all-parts: the video settings and sections in the draft, live content, live source configuration/);
    const restored = await run(gated('restore', '--backup', backup, '--apply'));
    expect(restored.code).toBe(0);
    expect(restored.text).toMatch(/Restored 3 website\(s\)/);
    const after = await stored();
    for (const slug of Object.keys(before)) {
      const { updatedAt: _a, ...a } = after[slug] as Record<string, unknown>;
      const { updatedAt: _b, ...b } = before[slug] as Record<string, unknown>;
      expect(jsonOf(a), slug).toBe(jsonOf(b));
    }
  });

  it('keeps what was edited on the previous release, and does not restore into a website that was published again', async () => {
    await seed({ slug: 'edited', draft: usingVideos(), live: usingVideos() });
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    await run(gated('downgrade', '--backup', backup, '--apply'));
    // The previous release edited the draft (a new tagline) and published again.
    await BusinessWebsite.collection.updateOne(
      { slug: 'edited' },
      { $set: { 'draft.tagline': 'Edited on the previous release', publishedAt: new Date('2031-03-03T12:00:00.000Z'), 'published.content.tagline': 'Published on the previous release', updatedAt: new Date('2031-03-03T12:00:00.000Z') } },
    );
    const result = await run(gated('restore', '--backup', backup, '--apply'));
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/published again after the backup, so the live copy is left as it is/);
    const doc = (await stored()).edited as Record<string, unknown>;
    const parts = videoParts(doc);
    expect((parts.draft as { tagline: string }).tagline).toBe('Edited on the previous release');
    expect(hasVideo(parts.draft)).toBe(true);
    expect((parts.content as { tagline: string }).tagline).toBe('Published on the previous release');
    expect(hasVideo(parts.content)).toBe(false);
    expect(hasVideo(parts.source)).toBe(false);
  });

  it('puts the sections back where the business had them, and the settings with their values', async () => {
    const draft = usingVideos();
    await seed({ slug: 'order', draft });
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    await run(gated('downgrade', '--backup', backup, '--apply'));
    await run(gated('restore', '--backup', backup, '--apply'));
    const restored = websiteConfigSchema.parse(videoParts((await stored()).order as Record<string, unknown>).draft);
    // The draft as it was stored (Customer reviews, unused, is not stored either).
    expect(restored.sections.map((entry) => entry.section)).toEqual(toStoredWebsiteConfig(draft).sections.map((entry) => entry.section));
    expect(restored.videos).toEqual(draft.videos);
    expect(emptyPublicVideos().showcase.video).toBeNull();
  });

  it('skips a website that no longer exists, and does nothing when there is nothing to put back', async () => {
    await seed({ slug: 'gone', draft: usingVideos() });
    const backup = nextFile();
    await run(gated('export', '--out', backup));
    await run(gated('downgrade', '--backup', backup, '--apply'));
    await run(gated('restore', '--backup', backup, '--apply'));
    const again = await run(gated('restore', '--backup', backup, '--apply'));
    expect(again.text).toMatch(/nothing to put back/);
    await BusinessWebsite.collection.deleteMany({});
    const missing = await run(gated('restore', '--backup', backup, '--apply'));
    expect(missing.code).toBe(1);
    expect(missing.text).toMatch(/gone: no longer exists\. Skipped\./);
  });
});
