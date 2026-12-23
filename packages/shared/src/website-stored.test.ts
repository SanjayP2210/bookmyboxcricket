import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  publicWebsiteSchema,
  publishedWebsiteContentSchema,
  toStoredPublishedContent,
  toStoredWebsiteConfig,
  WEBSITE_SECTIONS,
  websiteConfigSchema,
  websiteUsesReviews,
  type PublishedWebsiteContent,
  type WebsiteConfig,
} from './websites.js';

/**
 * The previous release's contracts, written out. It knew eight sections and had no `reviews` setting, and both its
 * draft and its snapshot schemas are strict, so a stored document with anything more is refused (the admin page fails
 * to load, a live website answers 404). What this release stores for a business that does not use Customer reviews has to
 * satisfy these, or rolling the application back would break every website saved since. The rollback itself is tested
 * against the previous release's real code (docs/website-reviews.md, "Rolling back").
 */
const PREVIOUS_SECTIONS = WEBSITE_SECTIONS.filter((section) => section !== 'REVIEWS' && !section.startsWith('VIDEO_'));
const { reviews: _reviews, videos: _videos, sections: _sections, ...configShape } = websiteConfigSchema.shape;
const previousConfigSchema = z.strictObject({
  ...configShape,
  sections: z.array(z.strictObject({ section: z.enum(PREVIOUS_SECTIONS as [string, ...string[]]), enabled: z.boolean() })).max(PREVIOUS_SECTIONS.length),
});
const previousContentSchema = publishedWebsiteContentSchema
  .omit({ reviews: true, videos: true, sections: true })
  .extend({ sections: z.array(z.enum(PREVIOUS_SECTIONS as [string, ...string[]])) });

const config = (overrides: Partial<WebsiteConfig> = {}): WebsiteConfig => websiteConfigSchema.parse({ about: 'About us', ...overrides });
/** What is stored when no video is used: a draft without the video settings and the two video sections. */
const withoutVideos = (value: WebsiteConfig): Record<string, unknown> => {
  const { videos: _v, ...rest } = value;
  return { ...rest, sections: value.sections.filter((entry) => !entry.section.startsWith('VIDEO_')) };
};
const withReviewsSection = (enabled: boolean): WebsiteConfig['sections'] =>
  config().sections.map((entry) => (entry.section === 'REVIEWS' ? { ...entry, enabled } : entry));

function content(overrides: Partial<PublishedWebsiteContent> = {}): PublishedWebsiteContent {
  return publishedWebsiteContentSchema.parse({
    businessName: 'Boundary Box',
    theme: 'ARENA_PRO',
    primaryColor: null,
    secondaryColor: null,
    tagline: null,
    about: 'About us',
    logo: null,
    favicon: null,
    hero: { heading: 'Boundary Box', description: null, image: null },
    contact: { phone: null, whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null },
    facilities: [],
    gallery: [],
    whyChooseUs: [],
    sections: ['HERO', 'ABOUT'],
    seo: { title: null, description: null },
    bookingUrl: null,
    ...overrides,
  });
}

describe('websiteUsesReviews', () => {
  it('is true only when the section is on or the business wrote its own heading or description', () => {
    expect(websiteUsesReviews(config())).toBe(false);
    expect(websiteUsesReviews(config({ sections: withReviewsSection(false) }))).toBe(false);
    expect(websiteUsesReviews(config({ sections: withReviewsSection(true) }))).toBe(true);
    expect(websiteUsesReviews(config({ reviews: { heading: 'Player feedback', description: null } }))).toBe(true);
    expect(websiteUsesReviews(config({ reviews: { heading: null, description: 'Tell us' } }))).toBe(true);
  });
});

describe('toStoredWebsiteConfig', () => {
  it('stores a business that does not use reviews exactly as before reviews existed', () => {
    const stored = toStoredWebsiteConfig(config());
    expect('reviews' in stored).toBe(false);
    expect(stored.sections.map((entry) => entry.section)).toEqual(PREVIOUS_SECTIONS);
    expect(previousConfigSchema.safeParse(stored).success).toBe(true);
  });

  it('changes nothing else: every other field and the order of the other sections are kept', () => {
    const original = config({
      tagline: 'Floodlit',
      sections: [
        { section: 'CONTACT', enabled: true },
        { section: 'REVIEWS', enabled: false },
        { section: 'HERO', enabled: false },
      ],
    });
    const stored = toStoredWebsiteConfig(original);
    expect(stored.tagline).toBe('Floodlit');
    expect(stored.sections).toEqual([
      { section: 'CONTACT', enabled: true },
      { section: 'HERO', enabled: false },
    ]);
    const { reviews: _dropped, sections: _s1, ...storedRest } = stored as Record<string, unknown>;
    const { reviews: _r2, videos: _v2, sections: _s2, ...originalRest } = original;
    expect(storedRest).toEqual(originalRest);
  });

  it('keeps every review setting, in full, once the business uses them', () => {
    for (const used of [
      config({ sections: withReviewsSection(true) }),
      config({ reviews: { heading: 'Player feedback', description: null } }),
      config({ reviews: { heading: null, description: 'Tell us how it was' } }),
      // A heading written and then the section switched off: the text is kept for when it is switched back on.
      config({ sections: withReviewsSection(false), reviews: { heading: 'Player feedback', description: null } }),
    ]) {
      expect(toStoredWebsiteConfig(used)).toEqual(withoutVideos(used));
    }
  });

  it('is refused by the previous release exactly when reviews are in use (which is what the rollback tool is for)', () => {
    expect(previousConfigSchema.safeParse(toStoredWebsiteConfig(config({ sections: withReviewsSection(true) }))).success).toBe(false);
    expect(previousConfigSchema.safeParse(toStoredWebsiteConfig(config({ reviews: { heading: 'x', description: null } }))).success).toBe(false);
  });

  it('reads back with the defaults filled in, so nothing in the application sees a difference', () => {
    const stored = toStoredWebsiteConfig(config());
    const read = websiteConfigSchema.parse(stored);
    expect(read.reviews).toEqual({ heading: null, description: null });
    expect(websiteUsesReviews(read)).toBe(false);
    expect(toStoredWebsiteConfig(read)).toEqual(stored);
  });

  it('is idempotent', () => {
    for (const input of [config(), config({ sections: withReviewsSection(true) })]) {
      const once = toStoredWebsiteConfig(input);
      expect(toStoredWebsiteConfig(websiteConfigSchema.parse(once))).toEqual(once);
    }
  });
});

describe('toStoredPublishedContent', () => {
  it('stores a snapshot without reviews exactly as before reviews existed', () => {
    const stored = toStoredPublishedContent(content());
    expect('reviews' in stored).toBe(false);
    expect(previousContentSchema.safeParse(stored).success).toBe(true);
  });

  it('keeps the review text and the section once the website shows reviews', () => {
    for (const used of [
      content({ sections: ['HERO', 'REVIEWS'] }),
      content({ reviews: { heading: 'Player feedback', description: null } }),
      content({ sections: ['HERO'], reviews: { heading: null, description: 'Tell us' } }),
    ]) {
      const { videos: _videos2, ...usedWithoutVideos } = used;
      expect(toStoredPublishedContent(used)).toEqual(usedWithoutVideos);
      expect(previousContentSchema.safeParse(toStoredPublishedContent(used)).success).toBe(false);
    }
  });

  it('is served identically: the public contract fills the default back in', () => {
    const stored = toStoredPublishedContent(content());
    const served = publicWebsiteSchema.parse({ slug: 'boundary-box', ...stored, publishedAt: '2030-01-01T00:00:00.000Z' });
    expect(served.reviews).toEqual({ heading: null, description: null });
    expect(served.sections).toEqual(['HERO', 'ABOUT']);
  });
});
