import { describe, expect, it } from 'vitest';
import {
  checkWebsiteMediaDuplicateSchema,
  defaultWebsiteSections,
  mediaResourceType,
  publicWebsiteSchema,
  registerWebsiteMediaSchema,
  signWebsiteUploadSchema,
  toStoredPublishedContent,
  toStoredWebsiteConfig,
  websiteConfigSchema,
  websiteUsesVideos,
  MAX_VIDEO_GALLERY_ITEMS,
  publishedWebsiteContentSchema,
} from './index.js';

const ID_A = 'a'.repeat(24);
const ID_B = 'b'.repeat(24);
const PNG_FINGERPRINT = 'e'.repeat(64);

describe('video sections in the configuration', () => {
  it('start off and empty, so no existing website gains a section it did not choose', () => {
    const config = websiteConfigSchema.parse({});
    expect(config.videos).toEqual({
      showcase: { heading: null, description: null, videoId: null },
      gallery: { heading: null, description: null, videoIds: [] },
    });
    for (const entry of defaultWebsiteSections().filter((e) => e.section.startsWith('VIDEO_'))) expect(entry.enabled).toBe(false);
    expect(config.sections.map((entry) => entry.section)).toEqual(expect.arrayContaining(['VIDEO_SHOWCASE', 'VIDEO_GALLERY']));
  });

  it('accepts a showcase video, gallery order, headings and descriptions', () => {
    const config = websiteConfigSchema.parse({
      videos: { showcase: { heading: ' Match day ', videoId: ID_A }, gallery: { description: 'All of them', videoIds: [ID_B, ID_A] } },
    });
    expect(config.videos.showcase).toMatchObject({ heading: 'Match day', videoId: ID_A });
    expect(config.videos.gallery.videoIds).toEqual([ID_B, ID_A]);
  });

  it('refuses unknown fields, bad ids, duplicates, too many and over-long text', () => {
    const bad = (videos: unknown) => websiteConfigSchema.safeParse({ videos }).success;
    expect(bad({ showcase: { videoId: 'x' } })).toBe(false);
    expect(bad({ showcase: { publicId: 'x' } })).toBe(false);
    expect(bad({ extra: true })).toBe(false);
    expect(bad({ gallery: { videoIds: [ID_A, ID_A.toUpperCase()] } })).toBe(false);
    expect(bad({ gallery: { videoIds: Array.from({ length: MAX_VIDEO_GALLERY_ITEMS + 1 }, (_, i) => String(i).padStart(24, '0')) } })).toBe(false);
    expect(bad({ showcase: { heading: 'x'.repeat(81) } })).toBe(false);
    expect(bad({ gallery: { description: 'x'.repeat(201) } })).toBe(false);
  });
});

describe('stored form', () => {
  it('leaves out the video settings and sections while a business does not use video', () => {
    const stored = toStoredWebsiteConfig(websiteConfigSchema.parse({}));
    expect(stored).not.toHaveProperty('videos');
    expect(stored.sections.map((entry) => entry.section)).not.toContain('VIDEO_SHOWCASE');
    expect(stored.sections.map((entry) => entry.section)).not.toContain('VIDEO_GALLERY');
  });

  it('keeps them once any is switched on or chosen, and keeps reviews independent of videos', () => {
    const withVideo = websiteConfigSchema.parse({ videos: { showcase: { videoId: ID_A } } });
    expect(websiteUsesVideos(withVideo)).toBe(true);
    const stored = toStoredWebsiteConfig(withVideo);
    expect(stored.videos?.showcase.videoId).toBe(ID_A);
    expect(stored).not.toHaveProperty('reviews');

    const sections = defaultWebsiteSections().map((entry) => (entry.section === 'VIDEO_GALLERY' ? { ...entry, enabled: true } : entry));
    expect(websiteUsesVideos(websiteConfigSchema.parse({ sections }))).toBe(true);
    const titled = websiteConfigSchema.parse({ videos: { gallery: { heading: 'Clips' } } });
    expect(toStoredWebsiteConfig(titled).videos?.gallery.heading).toBe('Clips');

    const both = websiteConfigSchema.parse({ videos: { showcase: { videoId: ID_A } }, reviews: { heading: 'Kind words' } });
    expect(toStoredWebsiteConfig(both)).toMatchObject({ reviews: { heading: 'Kind words' }, videos: { showcase: { videoId: ID_A } } });
  });

  it('reads back what it stored, to the same configuration', () => {
    for (const input of [{}, { videos: { gallery: { videoIds: [ID_A, ID_B] } } }]) {
      const config = websiteConfigSchema.parse(input);
      const stored = toStoredWebsiteConfig(config);
      // Reading fills in what storage left out (the settings), and storing that again changes nothing.
      expect(toStoredWebsiteConfig(websiteConfigSchema.parse(stored))).toEqual(stored);
      expect(websiteConfigSchema.parse(stored).videos).toEqual(config.videos);
    }
  });

  it('does the same for a published snapshot, and reads one from before videos existed', () => {
    const base = {
      slug: 'sixers',
      businessName: 'Sixers',
      theme: 'ARENA_PRO',
      primaryColor: null,
      secondaryColor: null,
      tagline: null,
      about: null,
      logo: null,
      favicon: null,
      hero: { heading: null, description: null, image: null },
      contact: { phone: null, whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null },
      facilities: [],
      gallery: [],
      whyChooseUs: [],
      sections: ['HERO'],
      seo: { title: null, description: null },
      bookingUrl: null,
      publishedAt: '2030-01-01T00:00:00.000Z',
    };
    // A snapshot written before videos existed has no `videos`: it reads with empty video sections.
    const old = publicWebsiteSchema.parse(base);
    expect(old.videos.showcase.video).toBeNull();
    expect(old.videos.gallery.items).toEqual([]);
    const { slug: _slug, publishedAt: _publishedAt, ...contentInput } = old;
    const content = publishedWebsiteContentSchema.parse(contentInput);
    expect(toStoredPublishedContent(content)).not.toHaveProperty('videos');

    const video = { url: 'https://res.cloudinary.com/demo/video/upload/v1/a.mp4', title: 'Final', description: null, durationSeconds: 12 };
    const used = publishedWebsiteContentSchema.parse({ ...contentInput, sections: ['HERO', 'VIDEO_SHOWCASE'], videos: { ...old.videos, showcase: { heading: null, description: null, video } } });
    expect(toStoredPublishedContent(used).videos?.showcase.video).toEqual(video);
  });

  it('serves only Cloudinary addresses and only the listed public fields', () => {
    const parsed = (video: unknown) =>
      publicWebsiteSchema.safeParse({
        slug: 's',
        businessName: 'B',
        theme: 'ARENA_PRO',
        primaryColor: null,
        secondaryColor: null,
        tagline: null,
        about: null,
        logo: null,
        favicon: null,
        hero: { heading: null, description: null, image: null },
        contact: { phone: null, whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null },
        facilities: [],
        gallery: [],
        whyChooseUs: [],
        sections: [],
        seo: { title: null, description: null },
        bookingUrl: null,
        publishedAt: 'x',
        videos: { showcase: { heading: null, description: null, video }, gallery: { heading: null, description: null, items: [] } },
      }).success;
    const ok = { url: 'https://res.cloudinary.com/demo/video/upload/v1/a.mp4', title: 'T', description: null, durationSeconds: null };
    expect(parsed(ok)).toBe(true);
    expect(parsed({ ...ok, url: 'https://evil.example.com/a.mp4' })).toBe(false);
    expect(parsed({ ...ok, publicId: 'assets/x' })).toBe(false);
    expect(parsed({ ...ok, bytes: 1 })).toBe(false);
  });
});

describe('media request schemas for video', () => {
  it('map every type to its Cloudinary resource type', () => {
    expect(mediaResourceType('VIDEO')).toBe('video');
    for (const type of ['GALLERY', 'LOGO', 'FAVICON', 'HERO'] as const) expect(mediaResourceType(type)).toBe('image');
  });

  it('sign: a video takes video types up to 100 MB, an image only image types up to 10 MB', () => {
    expect(signWebsiteUploadSchema.safeParse({ type: 'VIDEO', contentType: 'video/webm', sizeBytes: 100 * 1024 * 1024 }).success).toBe(true);
    expect(signWebsiteUploadSchema.safeParse({ type: 'VIDEO' }).success).toBe(true);
    expect(signWebsiteUploadSchema.safeParse({ type: 'VIDEO', sizeBytes: 100 * 1024 * 1024 + 1 }).success).toBe(false);
    expect(signWebsiteUploadSchema.safeParse({ type: 'VIDEO', contentType: 'image/png' }).success).toBe(false);
    expect(signWebsiteUploadSchema.safeParse({ type: 'HERO', contentType: 'video/mp4' }).success).toBe(false);
    expect(signWebsiteUploadSchema.safeParse({ type: 'GALLERY', sizeBytes: 10 * 1024 * 1024 + 1 }).success).toBe(false);
    expect(signWebsiteUploadSchema.safeParse({ type: 'GALLERY', contentType: 'image/avif', sizeBytes: 10 * 1024 * 1024 }).success).toBe(true);
    expect(signWebsiteUploadSchema.safeParse({ type: 'DOCUMENT' }).success).toBe(false);
    expect(signWebsiteUploadSchema.safeParse({ type: 'VIDEO', folder: 'x' }).success).toBe(false);
  });

  it('register and duplicate check: the fingerprint size limit follows the type, and no duration is accepted', () => {
    const base = { publicId: 'bookmybox/local/sixers/videos/abc' };
    expect(registerWebsiteMediaSchema.safeParse({ ...base, type: 'VIDEO', sourceSha256: PNG_FINGERPRINT, sourceBytes: 90 * 1024 * 1024 }).success).toBe(true);
    expect(registerWebsiteMediaSchema.safeParse({ ...base, type: 'GALLERY', sourceSha256: PNG_FINGERPRINT, sourceBytes: 90 * 1024 * 1024 }).success).toBe(false);
    expect(registerWebsiteMediaSchema.safeParse({ ...base, type: 'VIDEO', durationSeconds: 5 }).success).toBe(false);
    expect(checkWebsiteMediaDuplicateSchema.safeParse({ type: 'VIDEO', sha256: PNG_FINGERPRINT, bytes: 90 * 1024 * 1024 }).success).toBe(true);
    expect(checkWebsiteMediaDuplicateSchema.safeParse({ type: 'HERO', sha256: PNG_FINGERPRINT, bytes: 90 * 1024 * 1024 }).success).toBe(false);
  });
});
