import type {
  BusinessRole,
  BusinessWebsiteDto,
  FacilityDto,
  WebsiteConfigInput,
  WebsiteMediaDto,
  WebsiteMediaType,
  WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import { websiteConfigSchema } from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addTestMembership,
  createTestBusiness,
  createTestUser,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Membership } from '../memberships/memberships.model.js';
import {
  destroyCloudinaryAsset,
  fetchCloudinaryAsset,
  getCloudinaryConfig,
  signCloudinaryParams,
  tenantUploadFolder,
  type CloudinaryAsset,
} from './cloudinary.client.js';
import { WebsiteMedia } from './website-media.model.js';
import { BusinessWebsite } from './websites.model.js';
import { slugFromName } from './websites.service.js';

// No Cloudinary credentials exist for tests: the network client is replaced, the pure signing code is real.
vi.mock('./cloudinary.client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudinary.client.js')>()),
  getCloudinaryConfig: vi.fn(),
  fetchCloudinaryAsset: vi.fn(),
  destroyCloudinaryAsset: vi.fn(async () => undefined),
}));

const FAKE_CONFIG = { cloudName: 'demo-cloud', apiKey: '123456', apiSecret: 'super-secret-value' };

const { baseUrl } = useTestApp();

let counter = 0;
const nextEmail = (prefix: string) => `${prefix}${(counter += 1)}@example.com`;

async function tenantUser(name = 'Sixers Arena', role: BusinessRole = 'BUSINESS_OWNER') {
  const business = await createTestBusiness(name);
  const { agent } = await signedInBusinessUser(baseUrl, business, role, nextEmail(role.toLowerCase()));
  return { business, agent };
}

const getWebsite = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('GET', '/business/website');
const putWebsite = (agent: TestAgent, body: unknown) => agent.request<BusinessWebsiteDto>('PUT', '/business/website', body);
const config = (overrides: WebsiteConfigInput = {}) => ({ config: overrides });

beforeEach(() => {
  vi.mocked(getCloudinaryConfig).mockReset().mockReturnValue(null);
  vi.mocked(fetchCloudinaryAsset).mockReset();
  vi.mocked(destroyCloudinaryAsset).mockReset().mockResolvedValue(undefined);
});

describe('slug and signing helpers', () => {
  it('makes valid slugs from business names', () => {
    expect(slugFromName('Sixers Arena')).toBe('sixers-arena');
    expect(slugFromName('  Café  Ñandú!! ')).toBe('cafe-nandu');
    expect(slugFromName('Settings')).toBe('settings-site');
    expect(slugFromName('??')).toBe('business-site');
    expect(slugFromName('x'.repeat(80)).length).toBeLessThanOrEqual(40);
  });

  it('signs like Cloudinary documents', () => {
    expect(
      signCloudinaryParams(
        { eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', public_id: 'sample_image', timestamp: 1315060510 },
        'abcd',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });
});

describe('website creation', () => {
  it('creates one unpublished draft per business on first request, named after the business', async () => {
    const { business, agent } = await tenantUser();
    const website = expectData(await getWebsite(agent));
    expect(website.status).toBe('DRAFT');
    expect(website.slug).toBe('sixers-arena');
    expect(website.hostname).toBeNull();
    expect(website.publishedAt).toBeNull();
    expect(website.config.hero.heading).toBe('Sixers Arena');
    expect(website.config.theme).toBe('ARENA_PRO');
    expect(website.uploadsEnabled).toBe(false);

    const again = expectData(await getWebsite(agent));
    expect(again.id).toBe(website.id);
    const stored = await BusinessWebsite.find({ tenantId: business._id }).lean();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.published).toBeNull();
    const audits = await AuditLog.find({ action: 'website.created' }).lean();
    expect(audits).toHaveLength(1);
    expect(audits[0]?.tenantId?.toString()).toBe(business._id.toString());
    expect(audits[0]?.businessScoped).toBe(true);
  });

  it('never creates a duplicate under concurrent first requests', async () => {
    const { business, agent } = await tenantUser();
    const results = await Promise.all(Array.from({ length: 6 }, () => getWebsite(agent)));
    const ids = new Set(results.map((r) => expectData(r).id));
    expect(ids.size).toBe(1);
    expect(await BusinessWebsite.countDocuments({ tenantId: business._id })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'website.created' })).toBe(1);
  });

  it('gives businesses with the same name different addresses', async () => {
    const first = expectData(await getWebsite((await tenantUser('Sixers Arena')).agent));
    const second = expectData(await getWebsite((await tenantUser('Sixers Arena')).agent));
    expect(first.slug).toBe('sixers-arena');
    expect(second.slug).toBe('sixers-arena-2');
  });

  it('enforces one website per business and unique slugs in the database', async () => {
    const { business, agent } = await tenantUser();
    expectData(await getWebsite(agent));
    const draft = websiteConfigSchema.parse({});
    await expect(BusinessWebsite.create({ tenantId: business._id, slug: 'another', draft })).rejects.toMatchObject({ code: 11000 });
    const other = await createTestBusiness('Other');
    await expect(BusinessWebsite.create({ tenantId: other._id, slug: 'sixers-arena', draft })).rejects.toMatchObject({ code: 11000 });
    // Hostname is unique only where set.
    await BusinessWebsite.create({ tenantId: other._id, slug: 'other', hostname: null, draft });
    const third = await createTestBusiness('Third');
    await BusinessWebsite.create({ tenantId: third._id, slug: 'third', hostname: null, draft });
    const fourth = await createTestBusiness('Fourth');
    await BusinessWebsite.create({ tenantId: fourth._id, slug: 'fourth', hostname: 'a.example.com', draft });
    const fifth = await createTestBusiness('Fifth');
    await expect(
      BusinessWebsite.create({ tenantId: fifth._id, slug: 'fifth', hostname: 'a.example.com', draft }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('keeps the website when the owner is disabled or leaves', async () => {
    const { business, agent } = await tenantUser();
    const website = expectData(await getWebsite(agent));
    await Membership.updateMany({ tenantId: business._id }, { status: 'disabled' });
    expect(await BusinessWebsite.countDocuments({ _id: website.id, tenantId: business._id })).toBe(1);
  });
});

describe('authorization', () => {
  it('lets owners and admins read and edit', async () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN'] as const) {
      const { agent } = await tenantUser(`Arena ${role}`, role);
      expectData(await getWebsite(agent));
      expectData(await putWebsite(agent, config({ tagline: 'Play hard' })));
      expectData(await agent.request<WebsiteMediaDto[]>('GET', '/business/website/media'));
    }
  });

  it('refuses facility managers and staff on every route, and creates nothing', async () => {
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      const { business, agent } = await tenantUser(`Arena ${role}`, role);
      const id = new Types.ObjectId().toString();
      const responses = [
        await getWebsite(agent),
        await putWebsite(agent, config()),
        await agent.request('GET', '/business/website/media'),
        await agent.request('POST', '/business/website/media/upload-signature', { type: 'GALLERY' }),
        await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId: 'x/y' }),
        await agent.request('PUT', '/business/website/media/reorder', { ids: [] }),
        await agent.request('DELETE', `/business/website/media/${id}`),
      ];
      for (const response of responses) expectError(response, 403, 'FORBIDDEN');
      expect(await BusinessWebsite.countDocuments({ tenantId: business._id })).toBe(0);
    }
  });

  it('refuses platform admins and signed-out callers: platform roles hold no business permissions', async () => {
    await createTestUser({ email: 'root@example.com' });
    const admin = new TestAgent(baseUrl);
    await admin.login('root@example.com');
    expectError(await getWebsite(admin), 403, 'NO_ACTIVE_BUSINESS');
    expectError(await getWebsite(new TestAgent(baseUrl)), 401, 'UNAUTHORIZED');
  });

  it('requires the CSRF token on writes', async () => {
    const { agent } = await tenantUser();
    const response = await agent.request('PUT', '/business/website', config(), { csrf: false });
    expect(response.status).toBe(403);
  });
});

describe('updating the draft', () => {
  it('saves the configuration and records what changed', async () => {
    const { agent } = await tenantUser();
    const saved = expectData(
      await putWebsite(agent, {
        config: {
          theme: 'PREMIUM_SPORTS',
          primaryColor: '#AA0000',
          tagline: 'Play hard',
          contact: { phone: '+91 98765 43210', mapUrl: 'https://maps.example.com/sixers' },
          bookingUrl: 'https://book.example.com/sixers',
        },
      }),
    );
    expect(saved.config.theme).toBe('PREMIUM_SPORTS');
    expect(saved.config.primaryColor).toBe('#aa0000');
    expect(expectData(await getWebsite(agent)).config.tagline).toBe('Play hard');
    const audit = await AuditLog.findOne({ action: 'website.updated' }).lean();
    expect(audit?.businessScoped).toBe(true);
    expect(audit?.details).toMatchObject({ changed: expect.arrayContaining(['theme', 'tagline', 'contact']) });
    // An identical save changes and audits nothing.
    expectData(await putWebsite(agent, { config: saved.config }));
    expect(await AuditLog.countDocuments({ action: 'website.updated' })).toBe(1);
  });

  it('never changes the published copy, status or hostname', async () => {
    const { business, agent } = await tenantUser();
    expectData(await getWebsite(agent));
    const published = { config: { theme: 'CLASSIC_SPORTS', tagline: 'Live tagline' } };
    await BusinessWebsite.updateOne(
      { tenantId: business._id },
      { published, status: 'PUBLISHED', publishedAt: new Date(), hostname: 'sixers.example.com' },
    );
    expectData(await putWebsite(agent, config({ tagline: 'Draft tagline', theme: 'PREMIUM_SPORTS' })));
    const stored = await BusinessWebsite.findOne({ tenantId: business._id }).lean();
    expect(stored?.published).toEqual(published);
    expect(stored?.status).toBe('PUBLISHED');
    expect(stored?.hostname).toBe('sixers.example.com');
    expect(stored?.draft.tagline).toBe('Draft tagline');
  });

  it('rejects invalid configuration, unknown and forbidden fields', async () => {
    const { business, agent } = await tenantUser();
    const bad = async (body: unknown) => expectError(await putWebsite(agent, body), 400, 'VALIDATION_ERROR');
    await bad({});
    await bad(config({ theme: 'NEON' as never }));
    await bad(config({ primaryColor: 'red' }));
    await bad(config({ tagline: 'x'.repeat(200) }));
    await bad(config({ sections: [{ section: 'HERO', enabled: true }, { section: 'HERO', enabled: false }] }));
    // Fields a business must not set: ownership, status, hostname, the published copy.
    await bad({ ...config(), tenantId: new Types.ObjectId().toString() });
    await bad({ ...config(), status: 'PUBLISHED' });
    await bad({ ...config(), hostname: 'evil.example.com' });
    await bad({ ...config(), published: {} });
    await bad({ config: { tenantId: new Types.ObjectId().toString() } });
    const stored = await BusinessWebsite.findOne({ tenantId: business._id }).lean();
    expect(stored?.status ?? 'DRAFT').toBe('DRAFT');
    expect(stored?.hostname ?? null).toBeNull();
  });

  it('accepts only safe https links, checked with the URL parser', async () => {
    const { agent } = await tenantUser();
    const links = [
      'javascript:alert(1)',
      'http://example.com/book',
      'data:text/html,hi',
      'ftp://example.com',
      'https://user:pass@example.com/x',
      'https://localhost/x',
      'https:// spaced.example.com',
      'not a url',
    ];
    for (const url of links) {
      expectError(await putWebsite(agent, config({ bookingUrl: url })), 400, 'VALIDATION_ERROR');
      expectError(await putWebsite(agent, config({ contact: { mapUrl: url } })), 400, 'VALIDATION_ERROR');
      expectError(await putWebsite(agent, config({ contact: { instagramUrl: url } })), 400, 'VALIDATION_ERROR');
    }
    expectData(await putWebsite(agent, config({ bookingUrl: 'https://book.example.com/a?b=1#c' })));
  });

  it('changes the address only to a free, valid, unreserved one, and not while live', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    expectData(await getWebsite(b.agent));
    expectData(await putWebsite(a.agent, { slug: 'Arena-One', ...config() }));
    expect(expectData(await getWebsite(a.agent)).slug).toBe('arena-one');

    expectError(await putWebsite(b.agent, { slug: 'arena-one', ...config() }), 409, 'CONFLICT');
    for (const slug of ['login', 'API', 'sites', 'platform', 'ab', '-bad-', 'has space', 'x'.repeat(41)]) {
      expectError(await putWebsite(b.agent, { slug, ...config() }), 400, 'VALIDATION_ERROR');
    }
    expect(expectData(await getWebsite(b.agent)).slug).toBe('arena-b');

    await BusinessWebsite.updateOne({ slug: 'arena-one' }, { status: 'PUBLISHED' });
    expectError(await putWebsite(a.agent, { slug: 'arena-new', ...config() }), 409, 'CONFLICT');
    await BusinessWebsite.updateOne({ slug: 'arena-one' }, { status: 'SUSPENDED' });
    expectError(await putWebsite(a.agent, { slug: 'arena-new', ...config() }), 409, 'CONFLICT');
    await BusinessWebsite.updateOne({ slug: 'arena-one' }, { status: 'UNPUBLISHED' });
    expect(expectData(await putWebsite(a.agent, { slug: 'arena-new', ...config() })).slug).toBe('arena-new');
  });
});

describe('tenant isolation', () => {
  it('serves each business only its own website, whatever the client sends', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const siteA = expectData(await putWebsite(a.agent, config({ tagline: 'A only' })));
    const siteB = expectData(await getWebsite(b.agent));
    expect(siteB.id).not.toBe(siteA.id);
    expect(siteB.config.tagline).toBeNull();
    const spoofed = expectData(
      await b.agent.request<BusinessWebsiteDto>('GET', `/business/website?tenantId=${a.business._id.toString()}`),
    );
    expect(spoofed.id).toBe(siteB.id);
    expect(await BusinessWebsite.countDocuments()).toBe(2);
  });

  it('refuses another business’s facilities and images in the configuration', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const boxA = expectData(await a.agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
    const boxB = expectData(await b.agent.request<FacilityDto>('POST', '/facilities', { name: 'Box B', sport: 'box_cricket' }));
    const websiteA = expectData(await getWebsite(a.agent));
    const media = await seedMedia(a.business._id, websiteA.id, 'LOGO');

    expectError(await putWebsite(b.agent, config({ facilities: [{ facilityId: boxA.id, description: null }] })), 400, 'VALIDATION_ERROR');
    expectError(await putWebsite(b.agent, config({ logoId: media.id })), 400, 'VALIDATION_ERROR');
    expectData(await putWebsite(b.agent, config({ facilities: [{ facilityId: boxB.id, description: 'Turf' }] })));
    expectData(await putWebsite(a.agent, config({ logoId: media.id })));
    // The right id with the wrong type is refused too.
    expectError(await putWebsite(a.agent, config({ faviconId: media.id })), 400, 'VALIDATION_ERROR');
  });
});

async function seedMedia(
  tenantId: Types.ObjectId,
  websiteId: string,
  type: WebsiteMediaType = 'GALLERY',
  displayOrder = 0,
  publicId = `seed-${new Types.ObjectId().toString()}`,
) {
  return WebsiteMedia.create({
    tenantId,
    businessWebsiteId: websiteId,
    type,
    cloudinaryPublicId: publicId,
    secureUrl: `https://res.cloudinary.com/demo-cloud/${publicId}.png`,
    format: 'png',
    bytes: 1000,
    displayOrder,
  });
}

const asset = (publicId: string, overrides: Partial<CloudinaryAsset> = {}): CloudinaryAsset => ({
  publicId,
  resourceType: 'image',
  format: 'png',
  bytes: 200_000,
  width: 800,
  height: 600,
  secureUrl: `https://res.cloudinary.com/demo-cloud/image/upload/${publicId}.png`,
  tags: [],
  duration: null,
  ...overrides,
});

describe('uploads without Cloudinary credentials', () => {
  it('stays disabled with a clear message and registers nothing', async () => {
    const { business, agent } = await tenantUser();
    expectError(await agent.request('POST', '/business/website/media/upload-signature', { type: 'GALLERY' }), 503, 'SERVICE_UNAVAILABLE');
    const folder = tenantUploadFolder(business._id.toString());
    expectError(
      await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId: `${folder}/a` }),
      503,
      'SERVICE_UNAVAILABLE',
    );
    expect(await WebsiteMedia.countDocuments()).toBe(0);
  });
});

describe('website images', () => {
  beforeEach(() => {
    vi.mocked(getCloudinaryConfig).mockReturnValue(FAKE_CONFIG);
  });

  it('signs uploads for the business’s own folder only, without exposing the secret', async () => {
    const { business, agent } = await tenantUser();
    const response = await agent.request<WebsiteUploadSignatureDto>('POST', '/business/website/media/upload-signature', { type: 'GALLERY' });
    const signed = expectData(response);
    const slug = expectData(await getWebsite(agent)).slug;
    const folder = `bookmybox/test/${slug}/images`;
    expect(signed.params).toEqual({
      asset_folder: folder,
      public_id_prefix: folder,
      allowed_formats: 'jpg,jpeg,png,webp,avif',
      tags: `bmb-tenant-${business._id.toString()}`,
      transformation: 'c_limit,h_2560,w_2560',
    });
    expect(signed.apiKey).toBe(FAKE_CONFIG.apiKey);
    expect(signed.uploadUrl).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/upload');
    expect(signed.signature).toBe(signCloudinaryParams({ ...signed.params, timestamp: signed.timestamp }, FAKE_CONFIG.apiSecret));
    expect(signed.maxFileSizeBytes).toBe(10 * 1024 * 1024);
    expect(JSON.stringify(response.body)).not.toContain(FAKE_CONFIG.apiSecret);
    expectError(await agent.request('POST', '/business/website/media/upload-signature', { type: 'DOCUMENT' }), 400, 'VALIDATION_ERROR');
  });

  it('registers a verified upload using Cloudinary’s data, and audits it', async () => {
    const { business, agent } = await tenantUser();
    const publicId = `${tenantUploadFolder(business._id.toString())}/abc123`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId));
    const media = expectData(
      await agent.request<WebsiteMediaDto>('POST', '/business/website/media', {
        type: 'GALLERY',
        publicId,
        altText: ' Night match ',
        caption: '',
      }),
    );
    expect(media).toMatchObject({ type: 'GALLERY', altText: 'Night match', caption: null, displayOrder: 0, bytes: 200_000, format: 'png' });
    expect(media.url).toBe(`https://res.cloudinary.com/demo-cloud/image/upload/${publicId}.png`);
    const stored = await WebsiteMedia.findOne({ cloudinaryPublicId: publicId }).lean();
    expect(stored?.tenantId.toString()).toBe(business._id.toString());
    expect(stored?.businessWebsiteId.toString()).toBe(expectData(await getWebsite(agent)).id);
    const audit = await AuditLog.findOne({ action: 'website.media_registered' }).lean();
    expect(audit).toMatchObject({ businessScoped: true });
    expect(audit?.tenantId?.toString()).toBe(business._id.toString());
    // The same asset cannot be registered twice.
    expectError(await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId }), 409, 'CONFLICT');
  });

  it('registers an upload sent with null alt text and caption, as the admin app sends it', async () => {
    const { business, agent } = await tenantUser();
    const publicId = `${tenantUploadFolder(business._id.toString())}/nulls`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId));
    const media = expectData(
      await agent.request<WebsiteMediaDto>('POST', '/business/website/media', { type: 'GALLERY', publicId, altText: null, caption: null }),
    );
    expect(media).toMatchObject({ type: 'GALLERY', altText: null, caption: null });
  });

  it('refuses assets from outside the business’s folder, or from the client’s own URLs', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const foreign = `${tenantUploadFolder(b.business._id.toString())}/abc`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(foreign));
    expectError(await a.agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId: foreign }), 403, 'FORBIDDEN');
    expectError(await a.agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId: 'bookmybox/websites/other/x' }), 403, 'FORBIDDEN');
    for (const publicId of ['https://evil.example.com/x.png', '../../x', '//evil.com/x']) {
      expectError(await a.agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId }), 400, 'VALIDATION_ERROR');
    }
    expectError(
      await a.agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId: 'x/y', secureUrl: 'https://evil.example.com/x.png' }),
      400,
      'VALIDATION_ERROR',
    );
    expect(fetchCloudinaryAsset).not.toHaveBeenCalled();
    expect(await WebsiteMedia.countDocuments()).toBe(0);
  });

  it('rejects assets Cloudinary does not know, or that are the wrong kind, format, size or host', async () => {
    const { business, agent } = await tenantUser();
    const publicId = `${tenantUploadFolder(business._id.toString())}/abc`;
    const register = () => agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId });

    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(null);
    expectError(await register(), 400, 'VALIDATION_ERROR');

    for (const bad of [
      asset(publicId, { resourceType: 'video' }),
      asset(publicId, { publicId: `${publicId}-other` }),
      asset(publicId, { secureUrl: 'https://evil.example.com/x.png' }),
      asset(publicId, { secureUrl: 'http://res.cloudinary.com/x.png' }),
    ]) {
      vi.mocked(fetchCloudinaryAsset).mockResolvedValue(bad);
      expectError(await register(), 400, 'VALIDATION_ERROR');
    }

    vi.mocked(destroyCloudinaryAsset).mockClear();
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId, { format: 'svg' }));
    expectError(await register(), 400, 'VALIDATION_ERROR');
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId, { bytes: 11 * 1024 * 1024 }));
    expectError(await register(), 400, 'VALIDATION_ERROR');
    expect(destroyCloudinaryAsset).toHaveBeenCalledTimes(2);
    expect(await WebsiteMedia.countDocuments()).toBe(0);
  });

  it('stores new uploads under bookmybox/<environment>/<website>/images and never takes a folder from the client', async () => {
    const { business, agent } = await tenantUser();
    const slug = expectData(await getWebsite(agent)).slug;
    const folder = `bookmybox/test/${slug}/images`;
    const sign = (body: unknown) => agent.request<WebsiteUploadSignatureDto>('POST', '/business/website/media/upload-signature', body);

    const jpegPhoto = expectData(await sign({ type: 'GALLERY', contentType: 'image/jpeg', sizeBytes: 3_000_000 }));
    expect(jpegPhoto.params.transformation).toBe('c_limit,h_2560,w_2560/q_auto:good');
    expect(jpegPhoto.params.asset_folder).toBe(folder);
    const logo = expectData(await sign({ type: 'LOGO', contentType: 'image/jpeg', sizeBytes: 3_000_000 }));
    expect(logo.params.transformation).toBe('c_limit,h_1024,w_1024');
    expect(expectData(await sign({ type: 'HERO', contentType: 'image/png', sizeBytes: 3_000_000 })).params.transformation).toBe('c_limit,h_2560,w_2560');

    // Folder, environment, tags and transformation are the server's: the request schema accepts none of them.
    for (const forbidden of [
      { folder: 'bookmybox/production/other/images' },
      { assetFolder: 'bookmybox/production/other/images' },
      { environment: 'production' },
      { tags: 'bmb-tenant-someone-else' },
      { transformation: 'q_100' },
      { websiteSlug: 'someone-else' },
    ]) {
      expectError(await sign({ type: 'GALLERY', ...forbidden }), 400, 'VALIDATION_ERROR');
    }
    expectError(await sign({ type: 'GALLERY', contentType: 'image/svg+xml' }), 400, 'VALIDATION_ERROR');
    expectError(await sign({ type: 'GALLERY', sizeBytes: 11 * 1024 * 1024 }), 400, 'VALIDATION_ERROR');
    expect(business._id.toString()).toBeTruthy();
  });

  it('registers an upload from the website folder only with the business tag, and refuses another business or environment', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const slugA = expectData(await getWebsite(a.agent)).slug;
    const slugB = expectData(await getWebsite(b.agent)).slug;
    const register = (agent: TestAgent, publicId: string) => agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId });
    const tagA = `bmb-tenant-${a.business._id.toString()}`;

    const own = `bookmybox/test/${slugA}/images/ok`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(own, { tags: [tagA] }));
    expectData(await register(a.agent, own));
    expect(fetchCloudinaryAsset).toHaveBeenCalledWith(FAKE_CONFIG, own, 'image');

    // Another website's folder, another environment's folder, the videos folder and a made-up path are all refused.
    vi.mocked(fetchCloudinaryAsset).mockClear();
    for (const publicId of [
      `bookmybox/test/${slugB}/images/x`,
      `bookmybox/production/${slugA}/images/x`,
      `bookmybox/local/${slugA}/images/x`,
      `bookmybox/test/${slugA}/videos/x`,
      `bookmybox/test/${slugA}/images`,
    ]) {
      expectError(await register(a.agent, publicId), 403, 'FORBIDDEN');
    }
    expect(fetchCloudinaryAsset).not.toHaveBeenCalled();

    // In the right folder but without this business's tag (for example a freed and re-used slug): refused, not registered.
    const untagged = `bookmybox/test/${slugA}/images/untagged`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(untagged, { tags: [] }));
    expectError(await register(a.agent, untagged), 403, 'FORBIDDEN');
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(untagged, { tags: [`bmb-tenant-${b.business._id.toString()}`] }));
    expectError(await register(a.agent, untagged), 403, 'FORBIDDEN');
    expect(await WebsiteMedia.countDocuments()).toBe(1);
  });

  it('keeps images in the old per-business folder registering and rendering, and asks Cloudinary for the image resource type', async () => {
    const { business, agent } = await tenantUser();
    const publicId = `${tenantUploadFolder(business._id.toString())}/legacy`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId));
    expectData(await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId }));
    expect(fetchCloudinaryAsset).toHaveBeenCalledWith(FAKE_CONFIG, publicId, 'image');
  });

  it('refuses a video sent to the image registration, and deletes an oversized or unsupported image', async () => {
    const { business, agent } = await tenantUser();
    const publicId = `${tenantUploadFolder(business._id.toString())}/clip`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId, { resourceType: 'video', format: 'mp4', duration: 10 }));
    expectError(await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId }), 400, 'VALIDATION_ERROR');
    vi.mocked(destroyCloudinaryAsset).mockClear();
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId, { bytes: 11 * 1024 * 1024 }));
    expectError(await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId }), 400, 'VALIDATION_ERROR');
    expect(destroyCloudinaryAsset).toHaveBeenCalledTimes(1);
  });

  it('finds an image the business already has by file fingerprint, inside the business and the type only', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const sha = 'a'.repeat(64);
    const publicId = `${tenantUploadFolder(a.business._id.toString())}/dup`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId));
    const created = expectData(
      await a.agent.request<WebsiteMediaDto>('POST', '/business/website/media', { type: 'GALLERY', publicId, sourceSha256: sha, sourceBytes: 5000 }),
    );
    const check = (agent: TestAgent, body: unknown) => agent.request<{ duplicate: WebsiteMediaDto | null }>('POST', '/business/website/media/check-duplicate', body);

    expect(expectData(await check(a.agent, { type: 'GALLERY', sha256: sha, bytes: 5000 })).duplicate?.id).toBe(created.id);
    // Same bytes in another business: no match, so assets are never shared across tenants.
    expect(expectData(await check(b.agent, { type: 'GALLERY', sha256: sha, bytes: 5000 })).duplicate).toBeNull();
    // Another type, another size, or another fingerprint: no match. A file name alone never matches.
    expect(expectData(await check(a.agent, { type: 'HERO', sha256: sha, bytes: 5000 })).duplicate).toBeNull();
    expect(expectData(await check(a.agent, { type: 'GALLERY', sha256: sha, bytes: 5001 })).duplicate).toBeNull();
    expect(expectData(await check(a.agent, { type: 'GALLERY', sha256: 'b'.repeat(64), bytes: 5000 })).duplicate).toBeNull();
    expectError(await check(a.agent, { type: 'GALLERY', sha256: 'not-a-hash', bytes: 5000 }), 400, 'VALIDATION_ERROR');
    expectError(await check(a.agent, { type: 'GALLERY', sha256: sha, bytes: 5000, tenantId: b.business._id.toString() }), 400, 'VALIDATION_ERROR');
    // A removed image no longer counts.
    expectData(await a.agent.request('DELETE', `/business/website/media/${created.id}`));
    expect(expectData(await check(a.agent, { type: 'GALLERY', sha256: sha, bytes: 5000 })).duplicate).toBeNull();
    // Staff cannot manage media, so cannot probe it either.
    const staff = await tenantUser('Arena S', 'STAFF');
    expectError(await check(staff.agent, { type: 'GALLERY', sha256: sha, bytes: 5000 }), 403, 'FORBIDDEN');
  });

  it('lists, reorders and deletes images inside the business only', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const siteA = expectData(await getWebsite(a.agent));
    const siteB = expectData(await getWebsite(b.agent));
    const one = await seedMedia(a.business._id, siteA.id, 'GALLERY', 0);
    const two = await seedMedia(a.business._id, siteA.id, 'GALLERY', 1);
    const three = await seedMedia(a.business._id, siteA.id, 'GALLERY', 2);
    const foreign = await seedMedia(b.business._id, siteB.id, 'GALLERY', 0);

    const order = (list: WebsiteMediaDto[]) => list.map((m) => m.id);
    const listed = expectData(await a.agent.request<WebsiteMediaDto[]>('GET', '/business/website/media'));
    expect(order(listed)).toEqual([one.id, two.id, three.id]);

    const reordered = expectData(
      await a.agent.request<WebsiteMediaDto[]>('PUT', '/business/website/media/reorder', { ids: [three.id, one.id, two.id] }),
    );
    expect(order(reordered)).toEqual([three.id, one.id, two.id]);
    expect(await AuditLog.countDocuments({ action: 'website.media_reordered' })).toBe(1);

    // The list must be the complete gallery: no missing, duplicate or foreign ids.
    const reorder = (ids: string[]) => a.agent.request('PUT', '/business/website/media/reorder', { ids });
    expectError(await reorder([one.id, two.id]), 409, 'CONFLICT');
    expectError(await reorder([one.id, two.id, foreign.id]), 409, 'CONFLICT');
    expectError(await reorder([one.id, one.id, two.id]), 400, 'VALIDATION_ERROR');
    const untouched = await WebsiteMedia.findById(foreign._id).lean();
    expect(untouched?.displayOrder).toBe(0);

    // Another business's image is "not found", and stays.
    expectError(await a.agent.request('DELETE', `/business/website/media/${foreign.id}`), 404, 'NOT_FOUND');
    expect(await WebsiteMedia.countDocuments({ _id: foreign._id })).toBe(1);

    expectData(await a.agent.request('DELETE', `/business/website/media/${two.id}`));
    expect(await WebsiteMedia.countDocuments({ _id: two._id })).toBe(0);
    expect(destroyCloudinaryAsset).toHaveBeenCalledWith(FAKE_CONFIG, two.cloudinaryPublicId, 'image');
    const audit = await AuditLog.findOne({ action: 'website.media_deleted' }).lean();
    expect(audit?.tenantId?.toString()).toBe(a.business._id.toString());
    expectError(await a.agent.request('DELETE', `/business/website/media/${two.id}`), 404, 'NOT_FOUND');
    expectError(await a.agent.request('DELETE', '/business/website/media/not-an-id'), 400, 'VALIDATION_ERROR');
  });

  it('edits alt text and caption inside the business only, and audits it', async () => {
    const a = await tenantUser('Arena A');
    const b = await tenantUser('Arena B');
    const siteA = expectData(await getWebsite(a.agent));
    const siteB = expectData(await getWebsite(b.agent));
    const mine = await seedMedia(a.business._id, siteA.id);
    const theirs = await seedMedia(b.business._id, siteB.id);

    const saved = expectData(
      await a.agent.request<WebsiteMediaDto>('PATCH', `/business/website/media/${mine.id}`, { altText: ' Night match ', caption: 'Final' }),
    );
    expect(saved).toMatchObject({ altText: 'Night match', caption: 'Final' });
    const cleared = expectData(await a.agent.request<WebsiteMediaDto>('PATCH', `/business/website/media/${mine.id}`, { caption: '' }));
    expect(cleared).toMatchObject({ altText: 'Night match', caption: null });
    const audit = await AuditLog.findOne({ action: 'website.media_updated' }).lean();
    expect(audit?.tenantId?.toString()).toBe(a.business._id.toString());

    const patch = (agent: TestAgent, id: string, body: unknown) => agent.request('PATCH', `/business/website/media/${id}`, body);
    expectError(await patch(a.agent, theirs.id, { altText: 'hijack' }), 404, 'NOT_FOUND');
    expect((await WebsiteMedia.findById(theirs._id).lean())?.altText).toBeNull();
    expectError(await patch(a.agent, mine.id, {}), 400, 'VALIDATION_ERROR');
    expectError(await patch(a.agent, mine.id, { altText: 'x'.repeat(151) }), 400, 'VALIDATION_ERROR');
    expectError(await patch(a.agent, mine.id, { secureUrl: 'https://evil.example.com/x.png' }), 400, 'VALIDATION_ERROR');
    const staff = await tenantUser('Arena S', 'STAFF');
    expectError(await patch(staff.agent, mine.id, { altText: 'x' }), 403, 'FORBIDDEN');
  });

  it('keeps an image the draft or the live site still uses', async () => {
    const { business, agent } = await tenantUser();
    const site = expectData(await getWebsite(agent));
    const logo = await seedMedia(business._id, site.id, 'LOGO');
    const hero = await seedMedia(business._id, site.id, 'HERO');
    expectData(await putWebsite(agent, config({ logoId: logo.id, hero: { heading: null, description: null, imageId: hero.id } })));
    expectError(await agent.request('DELETE', `/business/website/media/${logo.id}`), 409, 'CONFLICT');
    expectError(await agent.request('DELETE', `/business/website/media/${hero.id}`), 409, 'CONFLICT');

    // Unused in the draft but still in the published snapshot: retained (archived), not deleted.
    // Only the snapshot's image list matters here; the rest of a real snapshot is covered by the publishing tests.
    await BusinessWebsite.collection.updateOne({ tenantId: business._id }, { $set: { published: { version: 1, mediaIds: [logo.id], galleryMediaIds: [] } } });
    expectData(await putWebsite(agent, config()));
    expect(expectData(await agent.request<{ retained: boolean }>('DELETE', `/business/website/media/${logo.id}`)).retained).toBe(true);
    expect((await WebsiteMedia.findById(logo._id).lean())?.archivedAt).toBeTruthy();
    // Used by nothing: deleted for good.
    expect(expectData(await agent.request<{ retained: boolean }>('DELETE', `/business/website/media/${hero.id}`)).retained).toBe(false);
    expect(await WebsiteMedia.countDocuments({ _id: hero._id })).toBe(0);
  });

  it('caps the number of images per website', async () => {
    const { business, agent } = await tenantUser();
    const site = expectData(await getWebsite(agent));
    await WebsiteMedia.insertMany(
      Array.from({ length: 40 }, (_, i) => ({
        tenantId: business._id,
        businessWebsiteId: site.id,
        type: 'GALLERY',
        cloudinaryPublicId: `cap-${i}`,
        secureUrl: `https://res.cloudinary.com/demo/cap-${i}.png`,
        format: 'png',
        bytes: 10,
        displayOrder: i,
      })),
    );
    const publicId = `${tenantUploadFolder(business._id.toString())}/one-too-many`;
    vi.mocked(fetchCloudinaryAsset).mockResolvedValue(asset(publicId));
    expectError(await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId }), 409, 'CONFLICT');
  });
});

describe('roles in other businesses', () => {
  it('grant nothing while another business is the active one', async () => {
    const a = await tenantUser('Arena A');
    const b = await createTestBusiness('Arena B');
    const { agent, user } = await signedInBusinessUser(baseUrl, b, 'STAFF', nextEmail('staff'));
    await addTestMembership(a.business, user, 'BUSINESS_OWNER');
    // Signed in to B as Staff: the owner role in A does not apply.
    expectError(await getWebsite(agent), 403, 'FORBIDDEN');
  });
});
