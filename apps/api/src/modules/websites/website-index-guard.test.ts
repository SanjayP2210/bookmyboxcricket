import type { BusinessWebsiteDto, PlatformWebsiteDto } from '@bookmyboxcricket/shared';
import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureIndexes } from '../../config/indexes.js';
import { createTestBusiness, createTestUser, expectData, expectError, signedInBusinessUser, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { fetchCloudinaryAsset, getCloudinaryConfig, tenantUploadFolder } from './cloudinary.client.js';
import { WEBSITE_INDEXES_NOT_READY, missingWebsiteUniqueIndexes } from './website-index-guard.js';
import { nextEmail } from './website-test-helpers.js';
import { WebsiteMedia } from './website-media.model.js';
import { BusinessWebsite } from './websites.model.js';

/**
 * The Website Builder refuses the writes that rely on a unique index while that index is not in place: what production
 * would see if the release were deployed before `db:indexes` (see "Website Builder Release Gate" in DEPLOYMENT.md).
 */

vi.mock('./cloudinary.client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudinary.client.js')>()),
  getCloudinaryConfig: vi.fn(),
  fetchCloudinaryAsset: vi.fn(),
  destroyCloudinaryAsset: vi.fn(async () => undefined),
}));

const { baseUrl } = useTestApp();

const sites = () => BusinessWebsite.collection;
const media = () => mongoose.connection.collection('website_media');

beforeEach(() => {
  vi.mocked(getCloudinaryConfig).mockReset().mockReturnValue({ cloudName: 'demo-cloud', apiKey: '123456', apiSecret: 'secret' });
  vi.mocked(fetchCloudinaryAsset).mockReset();
});

// Whatever a test removed or replaced, every declared index is back before the next one.
afterEach(async () => {
  for (const collection of [sites(), media()]) {
    await collection.dropIndexes().catch(() => undefined); // all but _id; the collection may not exist
  }
  await ensureIndexes();
});

async function owner(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', nextEmail('owner'));
  return { business, agent };
}

const getWebsite = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('GET', '/business/website');

describe('missingWebsiteUniqueIndexes', () => {
  it('is empty when every unique website index is in place', async () => {
    expect(await missingWebsiteUniqueIndexes()).toEqual([]);
  });

  it('names each unique index that is missing, has other options, or whose collection does not exist', async () => {
    await sites().dropIndex('tenantId_1');
    await sites().dropIndex('slug_1');
    await sites().createIndex({ slug: 1 }, { name: 'slug_1' }); // present but not unique: does not protect anything
    await media().drop();
    expect((await missingWebsiteUniqueIndexes()).sort()).toEqual([
      'business_websites.slug_1',
      'business_websites.tenantId_1',
      'website_media.cloudinaryPublicId_1',
    ]);
  });

  it('ignores non-unique indexes: they carry no duplicate protection', async () => {
    await sites().dropIndex('status_1_updatedAt_-1');
    await media().dropIndex('tenantId_1_businessWebsiteId_1_type_1_displayOrder_1');
    expect(await missingWebsiteUniqueIndexes()).toEqual([]);
  });
});

describe('the Website Builder before its indexes exist', () => {
  it('refuses to create a website (503) and writes nothing, even under concurrent first requests', async () => {
    await sites().drop(); // as on a production database the release reaches before db:indexes
    const { business, agent } = await owner();
    const responses = await Promise.all(Array.from({ length: 4 }, () => getWebsite(agent)));
    for (const response of responses) {
      expectError(response, 503, 'SERVICE_UNAVAILABLE');
      expect(response.body.success ? null : response.body.error.message).toBe(WEBSITE_INDEXES_NOT_READY);
    }
    expect(await BusinessWebsite.countDocuments({ tenantId: business._id })).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'website.created' })).toBe(0);
  });

  it('works again as soon as the indexes are created, with no restart', async () => {
    await sites().dropIndex('tenantId_1');
    const { agent } = await owner();
    expectError(await getWebsite(agent), 503, 'SERVICE_UNAVAILABLE');
    await ensureIndexes();
    expect(expectData(await getWebsite(agent)).status).toBe('DRAFT');
  });

  it('keeps serving an existing website, but refuses an address change while the slug index is missing', async () => {
    const { agent } = await owner();
    const website = expectData(await getWebsite(agent));
    await sites().dropIndex('slug_1');

    expect(expectData(await getWebsite(agent)).id).toBe(website.id); // reading needs no unique index
    expectError(await agent.request('PUT', '/business/website', { config: website.config, slug: 'new-address' }), 503, 'SERVICE_UNAVAILABLE');
    expect((await BusinessWebsite.findById(website.id).lean())?.slug).toBe(website.slug);
    // Saving the draft without changing the address does not depend on the index.
    const saved = expectData(await agent.request<BusinessWebsiteDto>('PUT', '/business/website', { config: { ...website.config, tagline: 'Still saving' } }));
    expect(saved.config.tagline).toBe('Still saving');
  });

  it('refuses to register an image before asking Cloudinary, while the image index is missing', async () => {
    const { business, agent } = await owner();
    expectData(await getWebsite(agent));
    await media().dropIndex('cloudinaryPublicId_1');
    const publicId = `${tenantUploadFolder(business._id.toString())}/abc123`;
    expectError(await agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId }), 503, 'SERVICE_UNAVAILABLE');
    expect(fetchCloudinaryAsset).not.toHaveBeenCalled();
    expect(await WebsiteMedia.countDocuments({})).toBe(0);
  });

  it('refuses to set a hostname while the hostname index is missing, but still lets the platform clear one', async () => {
    const { agent } = await owner();
    const website = expectData(await getWebsite(agent));
    await BusinessWebsite.updateOne({ _id: website.id }, { $set: { hostname: 'old.bookmybox.in' } });
    await sites().dropIndex('hostname_1');

    const email = nextEmail('platform');
    await createTestUser({ email, fullName: 'Platform Admin' });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login(email));
    const path = `/platform/websites/${website.id}/hostname`;
    expectError(await admin.request('PUT', path, { hostname: 'sixers.bookmybox.in' }), 503, 'SERVICE_UNAVAILABLE');
    expect((await BusinessWebsite.findById(website.id).lean())?.hostname).toBe('old.bookmybox.in');
    expect(expectData(await admin.request<PlatformWebsiteDto>('PUT', path, { hostname: null })).hostname).toBeNull();
  });
});
