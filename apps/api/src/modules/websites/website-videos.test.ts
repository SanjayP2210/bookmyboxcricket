import type {
  BusinessWebsiteDto,
  PublicWebsiteDto,
  WebsiteMediaDto,
  WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestBusiness, expectData, expectError, signedInBusinessUser, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import {
  destroyCloudinaryAsset,
  fetchCloudinaryAsset,
  getCloudinaryConfig,
  signCloudinaryParams,
  tenantUploadFolder,
  type CloudinaryAsset,
} from './cloudinary.client.js';
import { nextEmail, seedMedia, seedVideo, setupPublishable } from './website-test-helpers.js';
import { WebsiteMedia } from './website-media.model.js';
import { BusinessWebsite } from './websites.model.js';

// No Cloudinary credentials exist for tests: the network client is replaced, the pure signing code is real.
vi.mock('./cloudinary.client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudinary.client.js')>()),
  getCloudinaryConfig: vi.fn(),
  fetchCloudinaryAsset: vi.fn(),
  destroyCloudinaryAsset: vi.fn(async () => undefined),
}));

const FAKE_CONFIG = { cloudName: 'demo-cloud', apiKey: '123456', apiSecret: 'super-secret-value' };
const { baseUrl } = useTestApp();

beforeEach(() => {
  vi.mocked(getCloudinaryConfig).mockReturnValue(FAKE_CONFIG);
});

async function tenantUser(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', nextEmail('owner'));
  const website = expectData(await agent.request<BusinessWebsiteDto>('GET', '/business/website'));
  return { business, agent, website };
}

const videoAsset = (publicId: string, overrides: Partial<CloudinaryAsset> = {}): CloudinaryAsset => ({
  publicId,
  resourceType: 'video',
  format: 'mp4',
  bytes: 20 * 1024 * 1024,
  width: 1920,
  height: 1080,
  secureUrl: `https://res.cloudinary.com/demo-cloud/video/upload/v1/${publicId}.mp4`,
  tags: [],
  duration: 61.5,
  ...overrides,
});

const ALL_SECTIONS = ['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'WHY_CHOOSE_US', 'TESTIMONIALS', 'REVIEWS', 'CONTACT', 'BOOK_NOW'];
const sections = (enabled: string[]) => ALL_SECTIONS.map((section) => ({ section, enabled: enabled.includes(section) }));

const putConfig = (agent: TestAgent, config: unknown) => agent.request<BusinessWebsiteDto>('PUT', '/business/website', { config });
const publish = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('POST', '/business/website/publish');
const publicSite = (slug: string) => new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${slug}`);

describe('video upload signing', () => {
  it('signs a video upload into bookmybox/<environment>/<website>/videos with the business tag and no incoming transformation', async () => {
    const { business, agent, website } = await tenantUser();
    const response = await agent.request<WebsiteUploadSignatureDto>('POST', '/business/website/media/upload-signature', {
      type: 'VIDEO',
      contentType: 'video/mp4',
      sizeBytes: 50_000_000,
    });
    const signed = expectData(response);
    const folder = `bookmybox/test/${website.slug}/videos`;
    expect(signed.params).toEqual({
      asset_folder: folder,
      public_id_prefix: folder,
      allowed_formats: 'mp4,webm',
      tags: `bmb-tenant-${business._id.toString()}`,
    });
    expect(signed.uploadUrl).toBe('https://api.cloudinary.com/v1_1/demo-cloud/video/upload');
    expect(signed.maxFileSizeBytes).toBe(100 * 1024 * 1024);
    expect(signed.signature).toBe(signCloudinaryParams({ ...signed.params, timestamp: signed.timestamp }, FAKE_CONFIG.apiSecret));
    expect(JSON.stringify(response.body)).not.toContain(FAKE_CONFIG.apiSecret);
  });

  it('refuses a folder or environment from the client, files that are too big, and the wrong kind of file', async () => {
    const { agent } = await tenantUser();
    const sign = (body: unknown) => agent.request('POST', '/business/website/media/upload-signature', body);
    expectError(await sign({ type: 'VIDEO', folder: 'bookmybox/production/other/videos' }), 400, 'VALIDATION_ERROR');
    expectError(await sign({ type: 'VIDEO', environment: 'production' }), 400, 'VALIDATION_ERROR');
    expectError(await sign({ type: 'VIDEO', sizeBytes: 101 * 1024 * 1024 }), 400, 'VALIDATION_ERROR');
    expectError(await sign({ type: 'VIDEO', contentType: 'image/png' }), 400, 'VALIDATION_ERROR');
    expectError(await sign({ type: 'VIDEO', contentType: 'video/quicktime' }), 400, 'VALIDATION_ERROR');
    expectError(await sign({ type: 'GALLERY', contentType: 'video/mp4' }), 400, 'VALIDATION_ERROR');
    // An image may not be larger than the image limit just because a video may.
    expectError(await sign({ type: 'GALLERY', sizeBytes: 50_000_000 }), 400, 'VALIDATION_ERROR');
  });

  it('needs the Website Builder permission, credentials, and room in the library', async () => {
    const { business, agent, website } = await tenantUser();
    const staff = await signedInBusinessUser(baseUrl, business, 'STAFF', nextEmail('staff'));
    expectError(await staff.agent.request('POST', '/business/website/media/upload-signature', { type: 'VIDEO' }), 403, 'FORBIDDEN');
    expectError(await new TestAgent(baseUrl).request('POST', '/business/website/media/upload-signature', { type: 'VIDEO' }), 401, 'UNAUTHORIZED');

    for (let i = 0; i < 12; i += 1) await seedVideo(business._id, website.id);
    expectError(await agent.request('POST', '/business/website/media/upload-signature', { type: 'VIDEO' }), 409, 'CONFLICT');
    // Images are not counted against the video limit.
    expectData(await agent.request('POST', '/business/website/media/upload-signature', { type: 'GALLERY' }));

    vi.mocked(getCloudinaryConfig).mockReturnValue(null);
    expectError(await agent.request('POST', '/business/website/media/upload-signature', { type: 'VIDEO' }), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('video registration', () => {
  const register = (agent: TestAgent, publicId: string, extra: Record<string, unknown> = {}) =>
    agent.request<WebsiteMediaDto>('POST', '/business/website/media', { type: 'VIDEO', publicId, altText: 'Final over', caption: 'Last ball', ...extra });
  const askedResourceTypes = () => vi.mocked(fetchCloudinaryAsset).mock.calls.map((call) => String(call[2]));

  beforeEach(() => {
    vi.mocked(fetchCloudinaryAsset).mockReset();
  });

  it('registers a verified video using Cloudinary’s data (duration included), and audits it', async () => {
    const { business, agent, website } = await tenantUser();
    const publicId = `bookmybox/test/${website.slug}/videos/abc`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(publicId, { tags: [`bmb-tenant-${business._id.toString()}`] }));
    const media = expectData(await register(agent, publicId, { sourceSha256: 'c'.repeat(64), sourceBytes: 20_000_000 }));
    expect(askedResourceTypes()).toEqual(['video']);
    expect(media).toMatchObject({ type: 'VIDEO', altText: 'Final over', caption: 'Last ball', format: 'mp4', durationSeconds: 61.5, width: 1920, height: 1080, displayOrder: 0 });
    expect(media.url).toBe(`https://res.cloudinary.com/demo-cloud/video/upload/v1/${publicId}.mp4`);
    const audit = await AuditLog.findOne({ action: 'website.media_registered' }).lean();
    expect(audit?.tenantId?.toString()).toBe(business._id.toString());
    expect(audit?.details).toMatchObject({ type: 'VIDEO', durationSeconds: 61.5 });
    // Registering the same asset again is refused.
    expectError(await register(agent, publicId), 409, 'CONFLICT');
  });

  it('does not accept a duration, size or resolution from the browser: the asset’s own metadata decides', async () => {
    const { business, agent, website } = await tenantUser();
    const publicId = `bookmybox/test/${website.slug}/videos/claims`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(publicId, { tags: [`bmb-tenant-${business._id.toString()}`], duration: 600 }));
    // The request schema has no such fields, and the real duration (10 minutes) is over the limit.
    expectError(await register(agent, publicId, { durationSeconds: 5 }), 400, 'VALIDATION_ERROR');
    expectError(await register(agent, publicId), 400, 'VALIDATION_ERROR');
    expect(await WebsiteMedia.countDocuments({ type: 'VIDEO' })).toBe(0);
  });

  it('enforces the format, size, duration and resolution policy on the stored asset, and deletes what it refuses', async () => {
    const { business, agent, website } = await tenantUser();
    const tag = `bmb-tenant-${business._id.toString()}`;
    const publicId = `bookmybox/test/${website.slug}/videos/policy`;
    const attempt = async (overrides: Partial<CloudinaryAsset>) => {
      vi.mocked(destroyCloudinaryAsset).mockClear();
      vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(publicId, { tags: [tag], ...overrides }));
      return register(agent, publicId);
    };
    for (const bad of [{ format: 'mov' }, { bytes: 101 * 1024 * 1024 }, { duration: 301 }, { width: 3840, height: 2160 }]) {
      expectError(await attempt(bad), 400, 'VALIDATION_ERROR');
      expect(destroyCloudinaryAsset).toHaveBeenCalledWith(FAKE_CONFIG, publicId, 'video');
    }
    // A duration Cloudinary did not report cannot be checked: refused, but not deleted.
    expectError(await attempt({ duration: null }), 400, 'VALIDATION_ERROR');
    expect(destroyCloudinaryAsset).not.toHaveBeenCalled();
    expect(await WebsiteMedia.countDocuments({ type: 'VIDEO' })).toBe(0);
    // The limits themselves are accepted.
    expectData(await attempt({ format: 'webm', bytes: 100 * 1024 * 1024, duration: 300 }));
  });

  it('refuses assets outside this website’s videos folder, without the business tag, or of the wrong kind', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const tagA = `bmb-tenant-${a.business._id.toString()}`;
    for (const publicId of [
      `bookmybox/test/${b.website.slug}/videos/x`,
      `bookmybox/production/${a.website.slug}/videos/x`,
      `bookmybox/test/${a.website.slug}/images/x`,
      `${tenantUploadFolder(a.business._id.toString())}/x`,
      `bookmybox/test/${a.website.slug}/videos`,
    ]) {
      expectError(await register(a.agent, publicId), 403, 'FORBIDDEN');
    }
    expect(askedResourceTypes()).toEqual([]);

    const own = `bookmybox/test/${a.website.slug}/videos/mine`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(own, { tags: [] }));
    expectError(await register(a.agent, own), 403, 'FORBIDDEN');
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(own, { tags: [`bmb-tenant-${b.business._id.toString()}`] }));
    expectError(await register(a.agent, own), 403, 'FORBIDDEN');
    // Cloudinary says it is an image: refused.
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(own, { tags: [tagA], resourceType: 'image' }));
    expectError(await register(a.agent, own), 400, 'VALIDATION_ERROR');
    // An address that is not Cloudinary's: refused.
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(own, { tags: [tagA], secureUrl: 'https://evil.example.com/v.mp4' }));
    expectError(await register(a.agent, own), 400, 'VALIDATION_ERROR');
    // An unknown asset: refused.
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(null);
    expectError(await register(a.agent, own), 400, 'VALIDATION_ERROR');
    expect(await WebsiteMedia.countDocuments()).toBe(0);
    // Staff cannot register.
    const staff = await signedInBusinessUser(baseUrl, a.business, 'STAFF', nextEmail('staff'));
    expectError(await register(staff.agent, own), 403, 'FORBIDDEN');
  });

  it('keeps videos and images in their own limits, and out of the image gallery order', async () => {
    const { business, agent, website } = await tenantUser();
    const tag = `bmb-tenant-${business._id.toString()}`;
    for (let i = 0; i < 40; i += 1) await seedMedia(business._id, website.id, 'GALLERY', i);
    // 40 images do not stop a video …
    const publicId = `bookmybox/test/${website.slug}/videos/after-images`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(publicId, { tags: [tag] }));
    expectData(await register(agent, publicId));
    // … and the 41st image is still refused.
    const imageId = `bookmybox/test/${website.slug}/images/one-too-many`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue({
      ...videoAsset(imageId, { tags: [tag] }),
      resourceType: 'image',
      format: 'jpg',
      secureUrl: `https://res.cloudinary.com/demo-cloud/image/upload/${imageId}.jpg`,
    });
    expectError(await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId: imageId }), 409, 'CONFLICT');

    const list = expectData(await agent.request<WebsiteMediaDto[]>('GET', '/business/website/media'));
    expect(list.filter((item) => item.type === 'VIDEO')).toHaveLength(1);
    const gallery = list.filter((item) => item.type === 'GALLERY').map((item) => item.id);
    expect(gallery).toHaveLength(40);
    // The gallery order names images only; a video id in it is refused.
    const video = list.find((item) => item.type === 'VIDEO');
    expectError(await agent.request('PUT', '/business/website/media/reorder', { ids: [...gallery.slice(1), video?.id] }), 409, 'CONFLICT');
    expectData(await agent.request('PUT', '/business/website/media/reorder', { ids: [...gallery].reverse() }));
  });

  it('reuses a video the business already has, inside the business only', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const publicId = `bookmybox/test/${a.website.slug}/videos/dup`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(publicId, { tags: [`bmb-tenant-${a.business._id.toString()}`] }));
    const sha = 'd'.repeat(64);
    const created = expectData(await register(a.agent, publicId, { sourceSha256: sha, sourceBytes: 80 * 1024 * 1024 }));
    const check = (agent: TestAgent, body: unknown) => agent.request<{ duplicate: WebsiteMediaDto | null }>('POST', '/business/website/media/check-duplicate', body);
    expect(expectData(await check(a.agent, { type: 'VIDEO', sha256: sha, bytes: 80 * 1024 * 1024 })).duplicate?.id).toBe(created.id);
    expect(expectData(await check(b.agent, { type: 'VIDEO', sha256: sha, bytes: 80 * 1024 * 1024 })).duplicate).toBeNull();
    expect(expectData(await check(a.agent, { type: 'GALLERY', sha256: sha, bytes: 1000 })).duplicate).toBeNull();
    // A video-sized file is not a valid image fingerprint.
    expectError(await check(a.agent, { type: 'GALLERY', sha256: sha, bytes: 80 * 1024 * 1024 }), 400, 'VALIDATION_ERROR');
  });
});

describe('video library', () => {
  it('lists videos with their details inside the business only, and edits title and description inside it only', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const mine = await seedVideo(a.business._id, a.website.id, 'mine');
    const theirs = await seedVideo(b.business._id, b.website.id, 'theirs');
    const listed = expectData(await a.agent.request<WebsiteMediaDto[]>('GET', '/business/website/media'));
    expect(listed.map((item) => item.id)).toEqual([mine.id]);
    expect(listed[0]).toMatchObject({ type: 'VIDEO', durationSeconds: 42, altText: 'mine title', caption: 'mine description' });

    const saved = expectData(await a.agent.request<WebsiteMediaDto>('PATCH', `/business/website/media/${mine.id}`, { altText: ' Final over ', caption: '' }));
    expect(saved).toMatchObject({ altText: 'Final over', caption: null });
    expectError(await a.agent.request('PATCH', `/business/website/media/${theirs.id}`, { altText: 'hijack' }), 404, 'NOT_FOUND');
    expectError(await a.agent.request('DELETE', `/business/website/media/${theirs.id}`), 404, 'NOT_FOUND');
    expect(await WebsiteMedia.countDocuments({ _id: theirs._id })).toBe(1);
  });

  it('deletes an unused video from the library and from Cloudinary as a video', async () => {
    const { business, agent, website } = await tenantUser();
    const video = await seedVideo(business._id, website.id);
    vi.mocked(destroyCloudinaryAsset).mockClear();
    expect(expectData(await agent.request<{ retained: boolean }>('DELETE', `/business/website/media/${video.id}`)).retained).toBe(false);
    expect(destroyCloudinaryAsset).toHaveBeenCalledWith(FAKE_CONFIG, video.cloudinaryPublicId, 'video');
    expect(await WebsiteMedia.countDocuments({ _id: video._id })).toBe(0);
    const audit = await AuditLog.findOne({ action: 'website.media_deleted' }).lean();
    expect(audit?.details).toMatchObject({ type: 'VIDEO', retained: false });
  });
});

describe('video section configuration', () => {
  it('stores nothing for a website that never used video, so the previous release still reads it', async () => {
    const { business, agent } = await tenantUser();
    expectData(await putConfig(agent, { tagline: 'No videos here' }));
    const stored = await BusinessWebsite.findOne({ tenantId: business._id }).lean();
    expect(stored?.draft).not.toHaveProperty('videos');
    expect(JSON.stringify((stored?.draft as { sections?: unknown }).sections)).not.toContain('VIDEO');
    // Reading fills in the defaults: both sections off and empty.
    const read = expectData(await agent.request<BusinessWebsiteDto>('GET', '/business/website'));
    expect(read.config.videos).toEqual({
      showcase: { heading: null, description: null, videoId: null },
      gallery: { heading: null, description: null, videoIds: [] },
    });
    expect(read.config.sections.filter((entry) => entry.section.startsWith('VIDEO_')).every((entry) => !entry.enabled)).toBe(true);
  });

  it('saves a showcase and a gallery with headings, descriptions, selection and order', async () => {
    const { business, agent, website } = await tenantUser();
    const one = await seedVideo(business._id, website.id, 'one');
    const two = await seedVideo(business._id, website.id, 'two');
    const three = await seedVideo(business._id, website.id, 'three');
    const saved = expectData(
      await putConfig(agent, {
        sections: sections(['HERO', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY']),
        videos: {
          showcase: { heading: 'Match day', description: 'Highlights', videoId: two.id },
          gallery: { heading: 'More videos', description: null, videoIds: [three.id, one.id] },
        },
      }),
    );
    expect(saved.config.videos.gallery.videoIds).toEqual([three.id, one.id]);
    expect(saved.config.videos.showcase).toMatchObject({ heading: 'Match day', videoId: two.id });
    expect(saved.config.sections.filter((entry) => entry.enabled).map((entry) => entry.section)).toEqual(['HERO', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY']);
    const audit = await AuditLog.findOne({ action: 'website.updated' }).lean();
    expect(audit?.details).toMatchObject({ changed: expect.arrayContaining(['videos', 'sections']) });
  });

  it('refuses videos that are not this business’s own, images used as videos, duplicates and too many', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const theirs = await seedVideo(b.business._id, b.website.id);
    const image = await seedMedia(a.business._id, a.website.id, 'GALLERY');
    const mine = await seedVideo(a.business._id, a.website.id);
    const bad = (videos: unknown) => putConfig(a.agent, { videos });
    expectError(await bad({ showcase: { videoId: theirs.id } }), 400, 'VALIDATION_ERROR');
    expectError(await bad({ gallery: { videoIds: [theirs.id] } }), 400, 'VALIDATION_ERROR');
    expectError(await bad({ showcase: { videoId: image.id } }), 400, 'VALIDATION_ERROR');
    expectError(await bad({ gallery: { videoIds: [mine.id, mine.id] } }), 400, 'VALIDATION_ERROR');
    expectError(await bad({ gallery: { videoIds: Array.from({ length: 13 }, () => mine.id) } }), 400, 'VALIDATION_ERROR');
    expectError(await bad({ showcase: { videoId: 'not-an-id' } }), 400, 'VALIDATION_ERROR');
    expectError(await bad({ showcase: { heading: 'x'.repeat(81) } }), 400, 'VALIDATION_ERROR');
    expectError(await bad({ showcase: { videoId: mine.id, publicId: 'x' } }), 400, 'VALIDATION_ERROR');
    // A video cannot stand in for a logo either.
    expectError(await putConfig(a.agent, { logoId: mine.id }), 400, 'VALIDATION_ERROR');
  });

  it('refuses to delete a video the draft chooses', async () => {
    const { business, agent, website } = await tenantUser();
    const showcase = await seedVideo(business._id, website.id, 'showcase');
    const listed = await seedVideo(business._id, website.id, 'listed');
    expectData(
      await putConfig(agent, {
        sections: sections(['HERO', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY']),
        videos: { showcase: { videoId: showcase.id }, gallery: { videoIds: [listed.id] } },
      }),
    );
    expectError(await agent.request('DELETE', `/business/website/media/${showcase.id}`), 409, 'CONFLICT');
    expectError(await agent.request('DELETE', `/business/website/media/${listed.id}`), 409, 'CONFLICT');
    expect(await WebsiteMedia.countDocuments({ type: 'VIDEO' })).toBe(2);
    expectData(await putConfig(agent, { sections: sections(['HERO']), videos: { showcase: { videoId: null }, gallery: { videoIds: [] } } }));
    expectData(await agent.request('DELETE', `/business/website/media/${listed.id}`));
  });
});

describe('publishing videos', { timeout: 30_000 }, () => {
  it('publishes only the chosen videos of switched-on sections, with title, description and duration and nothing internal', async () => {
    const s = await setupPublishable(baseUrl);
    const chosen = await seedVideo(s.business._id, s.website.id, 'chosen');
    const second = await seedVideo(s.business._id, s.website.id, 'second', { altText: null, caption: null });
    const unchosen = await seedVideo(s.business._id, s.website.id, 'unchosen');
    expectData(
      await putConfig(s.agent, {
        ...s.config,
        sections: sections(['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'BOOK_NOW']),
        videos: {
          showcase: { heading: 'Match day', description: 'Highlights', videoId: chosen.id },
          gallery: { heading: null, description: 'All clips', videoIds: [second.id, chosen.id] },
        },
      }),
    );
    const website = expectData(await publish(s.agent));
    const live = expectData(await publicSite(website.slug));
    expect(live.sections).toEqual(['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'BOOK_NOW']);
    expect(live.videos.showcase).toEqual({
      heading: 'Match day',
      description: 'Highlights',
      video: { url: chosen.secureUrl, title: 'chosen title', description: 'chosen description', durationSeconds: 42 },
    });
    // A video without a title is called "Video"; the order is the business's.
    expect(live.videos.gallery.items.map((item) => item.title)).toEqual(['Video', 'chosen title']);
    const body = JSON.stringify(live);
    expect(body).not.toContain(unchosen.secureUrl);
    expect(body).not.toContain(unchosen.id);
    for (const internal of [s.business._id.toString(), chosen.cloudinaryPublicId, chosen.id]) expect(body).not.toContain(internal);

    const snapshot = (await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published;
    expect(new Set(snapshot?.mediaIds)).toEqual(new Set([s.logo.id, s.hero.id, s.g1.id, s.g2.id, chosen.id, second.id]));
  });

  it('shows nothing of a video section that is off, or that has nothing chosen', async () => {
    const s = await setupPublishable(baseUrl);
    const video = await seedVideo(s.business._id, s.website.id);
    // The showcase is switched on with nothing chosen; the gallery lists a video but is switched off.
    expectData(
      await putConfig(s.agent, {
        ...s.config,
        sections: sections(['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'BOOK_NOW']),
        videos: { showcase: { videoId: null }, gallery: { videoIds: [video.id] } },
      }),
    );
    const website = expectData(await publish(s.agent));
    const live = expectData(await publicSite(website.slug));
    expect(live.sections).not.toContain('VIDEO_SHOWCASE');
    expect(live.sections).not.toContain('VIDEO_GALLERY');
    expect(live.videos).toEqual({
      showcase: { heading: null, description: null, video: null },
      gallery: { heading: null, description: null, items: [] },
    });
    expect(JSON.stringify(live)).not.toContain(video.secureUrl);
  });

  it('keeps the draft out of the live site until publishing, and flags the unpublished video change', async () => {
    const s = await setupPublishable(baseUrl);
    const first = await seedVideo(s.business._id, s.website.id, 'first');
    const next = await seedVideo(s.business._id, s.website.id, 'next');
    const base = { ...s.config, sections: sections(['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'BOOK_NOW']) };
    expectData(await putConfig(s.agent, { ...base, videos: { showcase: { videoId: first.id } } }));
    const published = expectData(await publish(s.agent));
    expect(published.hasUnpublishedChanges).toBe(false);

    const edited = expectData(await putConfig(s.agent, { ...base, videos: { showcase: { videoId: next.id } } }));
    expect(edited.hasUnpublishedChanges).toBe(true);
    // The live site still shows the first video; the preview shows the draft's.
    expect(expectData(await publicSite(published.slug)).videos.showcase.video?.url).toBe(first.secureUrl);
    expect(expectData(await s.agent.request<PublicWebsiteDto>('GET', '/business/website/preview')).videos.showcase.video?.url).toBe(next.secureUrl);
    expectData(await publish(s.agent));
    expect(expectData(await publicSite(published.slug)).videos.showcase.video?.url).toBe(next.secureUrl);
  });

  it('serves a live website that never used video exactly as stored before videos existed', async () => {
    const s = await setupPublishable(baseUrl);
    const website = expectData(await publish(s.agent));
    const stored = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    // No video content and no video sections are stored.
    expect(stored?.published?.content).not.toHaveProperty('videos');
    expect(stored?.published?.sourceConfig).not.toHaveProperty('videos');
    const live = expectData(await publicSite(website.slug));
    expect(live.videos).toEqual({
      showcase: { heading: null, description: null, video: null },
      gallery: { heading: null, description: null, items: [] },
    });
    expect(website.hasUnpublishedChanges).toBe(false);
  });

  it('keeps a video the live site still shows after it is deleted, then removes it from Cloudinary when a later publish drops it', async () => {
    const s = await setupPublishable(baseUrl);
    const video = await seedVideo(s.business._id, s.website.id);
    const base = { ...s.config, sections: sections(['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'BOOK_NOW']) };
    expectData(await putConfig(s.agent, { ...base, videos: { showcase: { videoId: video.id } } }));
    const website = expectData(await publish(s.agent));

    // Taken out of the draft, then deleted: the live site keeps serving it (archived), Cloudinary keeps the file.
    expectData(await putConfig(s.agent, { ...base, videos: { showcase: { videoId: null } } }));
    vi.mocked(destroyCloudinaryAsset).mockClear();
    expect(expectData(await s.agent.request<{ retained: boolean }>('DELETE', `/business/website/media/${video.id}`)).retained).toBe(true);
    expect(destroyCloudinaryAsset).not.toHaveBeenCalled();
    expect((await WebsiteMedia.findById(video._id).lean())?.archivedAt).toBeTruthy();
    expect(expectData(await publicSite(website.slug)).videos.showcase.video?.url).toBe(video.secureUrl);
    expect(expectData(await s.agent.request<WebsiteMediaDto[]>('GET', '/business/website/media')).some((item) => item.id === video.id)).toBe(false);

    // The next publish no longer uses it: it is deleted for good, as a video.
    expectData(await publish(s.agent));
    expect(await WebsiteMedia.countDocuments({ _id: video._id })).toBe(0);
    expect(destroyCloudinaryAsset).toHaveBeenCalledWith(FAKE_CONFIG, video.cloudinaryPublicId, 'video');
    expect(expectData(await publicSite(website.slug)).videos.showcase.video).toBeNull();
  });

  it('never publishes another business’s video, even when its id is forced into the stored draft', async () => {
    const s = await setupPublishable(baseUrl);
    const other = await tenantUser('Arena B');
    const theirs = await seedVideo(other.business._id, other.website.id);
    await BusinessWebsite.collection.updateOne(
      { tenantId: s.business._id },
      {
        $set: {
          'draft.sections': sections(['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'BOOK_NOW']),
          'draft.videos': { showcase: { heading: null, description: null, videoId: theirs.id }, gallery: { heading: null, description: null, videoIds: [] } },
        },
      },
    );
    expectError(await publish(s.agent), 400, 'VALIDATION_ERROR');
    const preview = expectData(await s.agent.request<PublicWebsiteDto>('GET', '/business/website/preview'));
    expect(JSON.stringify(preview)).not.toContain(theirs.secureUrl);
  });
});

describe('unpublished-change detection for videos', { timeout: 30_000 }, () => {
  const patch = (agent: TestAgent, id: string, body: unknown) => agent.request<WebsiteMediaDto>('PATCH', `/business/website/media/${id}`, body);
  const state = async (agent: TestAgent) => expectData(await agent.request<BusinessWebsiteDto>('GET', '/business/website')).hasUnpublishedChanges;

  async function publishedWith() {
    const s = await setupPublishable(baseUrl);
    const showcase = await seedVideo(s.business._id, s.website.id, 'showcase');
    const listed = await seedVideo(s.business._id, s.website.id, 'listed');
    const unchosen = await seedVideo(s.business._id, s.website.id, 'unchosen');
    expectData(
      await putConfig(s.agent, {
        ...s.config,
        sections: sections(['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'BOOK_NOW']),
        videos: { showcase: { videoId: showcase.id }, gallery: { videoIds: [listed.id] } },
      }),
    );
    expectData(await publish(s.agent));
    expect(await state(s.agent)).toBe(false);
    return { ...s, showcase, listed, unchosen };
  }

  it('flags a changed title or description of the showcase video, and clears once republished', async () => {
    const s = await publishedWith();
    expectData(await patch(s.agent, s.showcase.id, { altText: 'A new title' }));
    expect(await state(s.agent)).toBe(true);
    // The live site still shows the old title until the republish.
    expect(expectData(await publicSite(s.website.slug)).videos.showcase.video?.title).toBe('showcase title');
    expectData(await publish(s.agent));
    expect(await state(s.agent)).toBe(false);
    expect(expectData(await publicSite(s.website.slug)).videos.showcase.video?.title).toBe('A new title');

    expectData(await patch(s.agent, s.showcase.id, { caption: 'A new description' }));
    expect(await state(s.agent)).toBe(true);
    expectData(await publish(s.agent));
    // Clearing the description is a change too, and so is clearing the title (the page then says "Video").
    expectData(await patch(s.agent, s.showcase.id, { caption: '' }));
    expect(await state(s.agent)).toBe(true);
    expectData(await publish(s.agent));
    expectData(await patch(s.agent, s.showcase.id, { altText: '' }));
    expect(await state(s.agent)).toBe(true);
    expectData(await publish(s.agent));
    expect(await state(s.agent)).toBe(false);
    expect(expectData(await publicSite(s.website.slug)).videos.showcase.video).toMatchObject({ title: 'Video', description: null });
  });

  it('flags a changed gallery video, and ignores a save that changes nothing', async () => {
    const s = await publishedWith();
    expectData(await patch(s.agent, s.listed.id, { altText: 'listed title', caption: 'listed description' }));
    expect(await state(s.agent)).toBe(false);
    expectData(await patch(s.agent, s.listed.id, { caption: 'Something else' }));
    expect(await state(s.agent)).toBe(true);
    expectData(await publish(s.agent));
    expect(await state(s.agent)).toBe(false);
  });

  it('does not flag a video that is not on the live website', async () => {
    const s = await publishedWith();
    expectData(await patch(s.agent, s.unchosen.id, { altText: 'Edited but never shown' }));
    expect(await state(s.agent)).toBe(false);
  });

  it('does not flag a video whose section was off when published, and flags it once the section is switched on', async () => {
    const s = await setupPublishable(baseUrl);
    const video = await seedVideo(s.business._id, s.website.id, 'hidden');
    const base = { ...s.config, videos: { showcase: { videoId: video.id } } };
    expectData(await putConfig(s.agent, { ...base, sections: sections(['HERO', 'ABOUT', 'FACILITIES', 'BOOK_NOW']) }));
    expectData(await publish(s.agent));
    expectData(await patch(s.agent, video.id, { altText: 'Edited while hidden' }));
    expect(await state(s.agent)).toBe(false);
    expectData(await putConfig(s.agent, { ...base, sections: sections(['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'BOOK_NOW']) }));
    expect(await state(s.agent)).toBe(true);
  });

  it('keeps the existing behaviour for images: an edited gallery caption is not flagged, an added image is', async () => {
    const s = await publishedWith();
    expectData(await s.agent.request('PATCH', `/business/website/media/${s.g1.id}`, { caption: 'Edited caption' }));
    expect(await state(s.agent)).toBe(false);
    await seedMedia(s.business._id, s.website.id, 'GALLERY', 5);
    expect(await state(s.agent)).toBe(true);
  });

  it('flags a changed title only for the business that owns the video', async () => {
    const s = await publishedWith();
    const other = await tenantUser('Arena B');
    const theirs = await seedVideo(other.business._id, other.website.id, 'theirs');
    expectError(await patch(s.agent, theirs.id, { altText: 'hijack' }), 404, 'NOT_FOUND');
    expect(await state(s.agent)).toBe(false);
    expect((await WebsiteMedia.findById(theirs._id).lean())?.altText).toBe('theirs title');
  });
});

describe('video ownership and deletion across the draft and the published snapshot', { timeout: 30_000 }, () => {
  const del = (agent: TestAgent, id: string) => agent.request<{ retained: boolean }>('DELETE', `/business/website/media/${id}`);
  const base = (s: Awaited<ReturnType<typeof setupPublishable>>, on = ['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'BOOK_NOW']) => ({ ...s.config, sections: sections(on) });

  it('refuses while the draft chooses it, even when the live site shows it too; and while only the live site shows it, keeps it', async () => {
    const s = await setupPublishable(baseUrl);
    const video = await seedVideo(s.business._id, s.website.id);
    const choose = { videos: { showcase: { videoId: video.id }, gallery: { videoIds: [] } } };
    expectData(await putConfig(s.agent, { ...base(s), ...choose }));
    expectData(await publish(s.agent));
    // Chosen by the draft and by the live site.
    expectError(await del(s.agent, video.id), 409, 'CONFLICT');
    expect(await WebsiteMedia.countDocuments({ _id: video._id })).toBe(1);
    // Chosen only by the live site.
    expectData(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: null }, gallery: { videoIds: [] } } }));
    vi.mocked(destroyCloudinaryAsset).mockClear();
    expect(expectData(await del(s.agent, video.id)).retained).toBe(true);
    expect(destroyCloudinaryAsset).not.toHaveBeenCalled();
    expect(expectData(await publicSite(s.website.slug)).videos.showcase.video?.url).toBe(video.secureUrl);
  });

  it('keeps a gallery video that is live and then removed from the library, until a publish no longer lists it', async () => {
    const s = await setupPublishable(baseUrl);
    const stays = await seedVideo(s.business._id, s.website.id, 'stays');
    const goes = await seedVideo(s.business._id, s.website.id, 'goes');
    expectData(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: null }, gallery: { videoIds: [stays.id, goes.id] } } }));
    expectData(await publish(s.agent));
    expectData(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: null }, gallery: { videoIds: [stays.id] } } }));
    expect(expectData(await del(s.agent, goes.id)).retained).toBe(true);
    // The live gallery still shows both; the draft and the library show one.
    expect(expectData(await publicSite(s.website.slug)).videos.gallery.items).toHaveLength(2);
    expect(expectData(await s.agent.request<WebsiteMediaDto[]>('GET', '/business/website/media')).filter((item) => item.type === 'VIDEO').map((item) => item.id)).toEqual([stays.id]);
    expectData(await publish(s.agent));
    expect(expectData(await publicSite(s.website.slug)).videos.gallery.items).toHaveLength(1);
    expect(await WebsiteMedia.countDocuments({ _id: goes._id })).toBe(0);
    expect(await WebsiteMedia.countDocuments({ _id: stays._id })).toBe(1);
    expect(destroyCloudinaryAsset).toHaveBeenCalledWith(FAKE_CONFIG, goes.cloudinaryPublicId, 'video');
  });

  it('treats a retained (archived) video as gone: it cannot be chosen, edited or deleted again, and cannot come back', async () => {
    const s = await setupPublishable(baseUrl);
    const video = await seedVideo(s.business._id, s.website.id);
    expectData(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: video.id }, gallery: { videoIds: [] } } }));
    expectData(await publish(s.agent));
    expectData(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: null }, gallery: { videoIds: [] } } }));
    expect(expectData(await del(s.agent, video.id)).retained).toBe(true);
    expectError(await del(s.agent, video.id), 404, 'NOT_FOUND');
    expectError(await s.agent.request('PATCH', `/business/website/media/${video.id}`, { altText: 'x' }), 404, 'NOT_FOUND');
    expectError(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: video.id }, gallery: { videoIds: [] } } }), 400, 'VALIDATION_ERROR');
    expectError(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: null }, gallery: { videoIds: [video.id] } } }), 400, 'VALIDATION_ERROR');
  });

  it('keeps a live video through an unpublish, since the snapshot is kept for republishing', async () => {
    const s = await setupPublishable(baseUrl);
    const video = await seedVideo(s.business._id, s.website.id);
    expectData(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: video.id }, gallery: { videoIds: [] } } }));
    expectData(await publish(s.agent));
    expectData(await s.agent.request('POST', '/business/website/unpublish'));
    expectData(await putConfig(s.agent, { ...base(s), videos: { showcase: { videoId: null }, gallery: { videoIds: [] } } }));
    expect(expectData(await del(s.agent, video.id)).retained).toBe(true);
    expect(await WebsiteMedia.countDocuments({ _id: video._id })).toBe(1);
    // Unpublished: nothing of it is served.
    expect((await publicSite(s.website.slug)).status).toBe(404);
  });

  it('lets only an Owner or Admin delete, and only inside the business', async () => {
    const s = await setupPublishable(baseUrl);
    const video = await seedVideo(s.business._id, s.website.id);
    const staff = await signedInBusinessUser(baseUrl, s.business, 'STAFF', nextEmail('staff'));
    expectError(await del(staff.agent, video.id), 403, 'FORBIDDEN');
    expectError(await new TestAgent(baseUrl).request('DELETE', `/business/website/media/${video.id}`), 401, 'UNAUTHORIZED');
    const other = await tenantUser('Arena B');
    expectError(await del(other.agent, video.id), 404, 'NOT_FOUND');
    expect(await WebsiteMedia.countDocuments({ _id: video._id })).toBe(1);
    expect(expectData(await del(s.agent, video.id)).retained).toBe(false);
  });

  it('never lets another business register, choose, edit or delete a video by a guessed id or public id', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const mine = await seedVideo(a.business._id, a.website.id);
    // B cannot register A's asset (A's folder), choose A's video id, edit or delete it.
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(videoAsset(mine.cloudinaryPublicId, { tags: [`bmb-tenant-${b.business._id.toString()}`] }));
    expectError(await b.agent.request('POST', '/business/website/media', { type: 'VIDEO', publicId: mine.cloudinaryPublicId }), 403, 'FORBIDDEN');
    expectError(await putConfig(b.agent, { videos: { showcase: { videoId: mine.id } } }), 400, 'VALIDATION_ERROR');
    expectError(await b.agent.request('PATCH', `/business/website/media/${mine.id}`, { altText: 'x' }), 404, 'NOT_FOUND');
    expectError(await del(b.agent, mine.id), 404, 'NOT_FOUND');
    expect((await WebsiteMedia.findById(mine._id).lean())?.altText).toBe(`${mine.altText}`);
  });
});
