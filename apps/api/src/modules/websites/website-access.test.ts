import {
  getBusinessPermissions,
  WEBSITE_ACCESS_DISABLED_MESSAGE,
  type AuthSession,
  type BusinessDto,
  type BusinessRole,
  type BusinessWebsiteDto,
  type PlatformWebsiteDto,
  type PublicWebsiteDto,
} from '@bookmyboxcricket/shared';
import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  createTestBusiness,
  createTestUser,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Business } from '../businesses/businesses.model.js';
import { WebsiteMedia } from './website-media.model.js';
import { nextEmail, setupPublishable } from './website-test-helpers.js';
import { BusinessWebsite } from './websites.model.js';

const { baseUrl } = useTestApp();

const OID = '64b000000000000000000001';

async function superAdmin() {
  await createTestUser({ email: 'root@example.com' });
  const agent = new TestAgent(baseUrl);
  expectData(await agent.login('root@example.com'));
  return agent;
}

const setAccess = (admin: TestAgent, businessId: string, body: unknown) =>
  admin.request<BusinessDto>('PATCH', `/platform/businesses/${businessId}/website-access`, body);

/** Every business website endpoint, in the form each is called. */
const WEBSITE_CALLS: Array<[string, string, unknown?]> = [
  ['GET', '/business/website'],
  ['PUT', '/business/website', { config: {} }],
  ['PUT', '/business/website/template', { templateId: 'CRICKET_ZONE' }],
  ['GET', '/business/website/preview'],
  ['POST', '/business/website/publish'],
  ['POST', '/business/website/unpublish'],
  ['GET', '/business/website/media'],
  ['POST', '/business/website/media/upload-signature', {}],
  ['POST', '/business/website/media', {}],
  ['PUT', '/business/website/media/reorder', {}],
  ['PATCH', `/business/website/media/${OID}`, {}],
  ['DELETE', `/business/website/media/${OID}`],
];

describe('Website Builder access: the setting', { timeout: 30_000 }, () => {
  it('is on for a business saved before the setting existed, and for new businesses', async () => {
    const admin = await superAdmin();
    const created = expectData(await admin.request<BusinessDto>('POST', '/platform/businesses', { name: 'New Arena' }));
    expect(created.websiteAccessEnabled).toBe(true);
    expect(created.websiteAccessUpdatedAt).toBeNull();

    // A record written without the fields at all, as every business was before this change.
    const legacy = await createTestBusiness('Legacy Arena');
    await mongoose.connection.collection('businesses').updateOne(
      { _id: legacy._id },
      { $unset: { websiteAccessEnabled: '', websiteAccessUpdatedAt: '', websiteAccessUpdatedBy: '' } },
    );
    const dto = expectData(await admin.request<BusinessDto>('GET', `/platform/businesses/${legacy.id}`));
    expect(dto.websiteAccessEnabled).toBe(true);

    const { agent, session } = await signedInBusinessUser(baseUrl, legacy, 'BUSINESS_OWNER', nextEmail('legacy'));
    expect(session.activeBusiness?.websiteAccessEnabled).toBe(true);
    expect(session.user.permissions).toContain('website.view');
    expectData(await agent.request('GET', '/business/website'));
  });

  it('lets a Super Admin disable and re-enable it, recording who, when and the audit entry', async () => {
    const admin = await superAdmin();
    const business = await createTestBusiness();

    const off = expectData(await setAccess(admin, business.id, { enabled: false, reason: '  Plan change ' }));
    expect(off.websiteAccessEnabled).toBe(false);
    expect(off.websiteAccessUpdatedBy?.fullName).toBeTruthy();
    expect(off.websiteAccessUpdatedAt).toBeTruthy();

    const on = expectData(await setAccess(admin, business.id, { enabled: true }));
    expect(on.websiteAccessEnabled).toBe(true);

    const entries = await AuditLog.find({ action: 'business.website_access_changed' }).sort({ createdAt: 1 }).lean();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ tenantId: business._id, targetId: business._id, details: { from: true, to: false, reason: 'Plan change' } });
    expect(entries[0]?.actorId).toBeTruthy();
    expect(entries[1]?.details).toEqual({ from: false, to: true });
  });

  it('writes no audit entry when nothing changes', async () => {
    const admin = await superAdmin();
    const business = await createTestBusiness();
    expectData(await setAccess(admin, business.id, { enabled: true }));
    expect(await AuditLog.countDocuments({ action: 'business.website_access_changed' })).toBe(0);
  });

  it('refuses everyone but a Super Admin, and refuses a tenant ID or other fields in the body', async () => {
    const business = await createTestBusiness();
    expectError(await setAccess(new TestAgent(baseUrl), business.id, { enabled: false }), 401, 'UNAUTHORIZED');

    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN', 'FACILITY_MANAGER', 'STAFF'] as BusinessRole[]) {
      const { agent } = await signedInBusinessUser(baseUrl, business, role, nextEmail(role));
      expectError(await setAccess(agent, business.id, { enabled: false }), 403, 'FORBIDDEN');
    }
    expect((await Business.findById(business._id).lean())?.websiteAccessEnabled).toBe(true);

    const admin = await superAdmin();
    expectError(await setAccess(admin, business.id, { enabled: false, tenantId: OID }), 400, 'VALIDATION_ERROR');
    expectError(await setAccess(admin, business.id, {}), 400, 'VALIDATION_ERROR');
    expectError(await setAccess(admin, OID, { enabled: false }), 404, 'NOT_FOUND');
  });

  it('is never granted to a business role', () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN', 'FACILITY_MANAGER', 'STAFF'] as BusinessRole[]) {
      expect(getBusinessPermissions(role)).not.toContain('platform.businesses.website-access.manage');
    }
  });
});

describe('Website Builder access: enforcement', { timeout: 60_000 }, () => {
  it('turns the website permissions off for Owners and Admins in the session, and leaves Facility Managers and Staff as they were', async () => {
    const business = await createTestBusiness();
    const admin = await superAdmin();
    const owner = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', nextEmail('o'));
    const manager = await signedInBusinessUser(baseUrl, business, 'FACILITY_MANAGER', nextEmail('m'));
    expectData(await setAccess(admin, business.id, { enabled: false }));

    const me = expectData(await owner.agent.request<AuthSession>('GET', '/auth/me'));
    expect(me.activeBusiness?.websiteAccessEnabled).toBe(false);
    expect(me.user.permissions.filter((p) => p.startsWith('website.'))).toEqual([]);
    expect(me.user.permissions).toContain('bookings.read');

    const managerMe = expectData(await manager.agent.request<AuthSession>('GET', '/auth/me'));
    expect(managerMe.user.permissions).toEqual(getBusinessPermissions('FACILITY_MANAGER', false));
    expect(getBusinessPermissions('FACILITY_MANAGER', false)).toEqual(getBusinessPermissions('FACILITY_MANAGER', true));
  });

  it('rejects every website endpoint for an Owner and an Admin with the same error, changing nothing', async () => {
    const s = await setupPublishable(baseUrl);
    const adminUser = await signedInBusinessUser(baseUrl, s.business, 'BUSINESS_ADMIN', nextEmail('adm'));
    const admin = await superAdmin();
    const before = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    const mediaBefore = await WebsiteMedia.countDocuments({ tenantId: s.business._id });
    expectData(await setAccess(admin, s.business.id, { enabled: false }));

    for (const agent of [s.agent, adminUser.agent]) {
      for (const [method, path, body] of WEBSITE_CALLS) {
        const response = await agent.request(method as 'GET', path, body);
        expectError(response, 403, 'WEBSITE_ACCESS_DISABLED');
        if (!response.body.success) expect(response.body.error.message).toBe(WEBSITE_ACCESS_DISABLED_MESSAGE);
      }
    }
    const after = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    expect(after?.updatedAt).toEqual(before?.updatedAt);
    expect(after?.status).toBe(before?.status);
    expect(await WebsiteMedia.countDocuments({ tenantId: s.business._id })).toBe(mediaBefore);
  });

  it('keeps Facility Managers and Staff refused as before, whatever the setting', async () => {
    const business = await createTestBusiness();
    const admin = await superAdmin();
    const manager = await signedInBusinessUser(baseUrl, business, 'FACILITY_MANAGER', nextEmail('m'));
    const staff = await signedInBusinessUser(baseUrl, business, 'STAFF', nextEmail('s'));
    for (const enabled of [true, false]) {
      expectData(await setAccess(admin, business.id, { enabled }));
      for (const { agent } of [manager, staff]) {
        // Enabled: the role lacks the permission (FORBIDDEN). Disabled: refused for the setting first. Never allowed.
        const response = await agent.request('GET', '/business/website');
        expectError(response, 403, enabled ? 'FORBIDDEN' : 'WEBSITE_ACCESS_DISABLED');
      }
    }
  });

  it('keeps a published website online and platform website administration working, and re-enabling restores management', async () => {
    const s = await setupPublishable(baseUrl);
    const admin = await superAdmin();
    const published = expectData(await s.agent.request<BusinessWebsiteDto>('POST', '/business/website/publish'));
    const slug = published.slug;
    const publicSite = () => new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${slug}`);
    const snapshotBefore = (await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published;
    expectData(await publicSite());

    expectData(await setAccess(admin, s.business.id, { enabled: false }));

    // Still published, snapshot, slug and gallery untouched.
    expect(expectData(await publicSite()).businessName).toBe('Sixers Arena');
    const stored = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    expect(stored).toMatchObject({ status: 'PUBLISHED', slug });
    expect(stored?.published).toEqual(snapshotBefore);
    expect(await WebsiteMedia.countDocuments({ tenantId: s.business._id })).toBe(4);

    // Platform administration is independent: unpublish and publish through the platform APIs still work.
    const platformSite = expectData(await admin.request<PlatformWebsiteDto[]>('GET', '/platform/websites')).find((w) => w.slug === slug);
    expect(platformSite).toBeTruthy();
    const id = platformSite?.id ?? '';
    expect(expectData(await admin.request<PlatformWebsiteDto>('POST', `/platform/websites/${id}/unpublish`)).status).toBe('UNPUBLISHED');
    expect(expectData(await admin.request<PlatformWebsiteDto>('POST', `/platform/websites/${id}/publish`)).status).toBe('PUBLISHED');
    expectData(await admin.request<PlatformWebsiteDto>('POST', `/platform/websites/${id}/suspend`, { reason: 'Policy check' }));
    expectData(await admin.request<PlatformWebsiteDto>('POST', `/platform/websites/${id}/restore`, {}));

    // The business still cannot manage it.
    expectError(await s.agent.request('POST', '/business/website/unpublish'), 403, 'WEBSITE_ACCESS_DISABLED');

    // Re-enabling restores management at once, with the same session.
    expectData(await setAccess(admin, s.business.id, { enabled: true }));
    expectData(await s.agent.request('GET', '/business/website'));
    expect(expectData(await s.agent.request<BusinessWebsiteDto>('POST', '/business/website/unpublish')).status).toBe('UNPUBLISHED');
    const me = expectData(await s.agent.request<AuthSession>('GET', '/auth/me'));
    expect(me.user.permissions).toContain('website.manage');
  });

  it('applies to the business it names only', async () => {
    const a = await createTestBusiness('A Arena');
    const b = await createTestBusiness('B Arena');
    const admin = await superAdmin();
    const ownerB = await signedInBusinessUser(baseUrl, b, 'BUSINESS_OWNER', nextEmail('b'));
    expectData(await setAccess(admin, a.id, { enabled: false }));
    expectData(await ownerB.agent.request('GET', '/business/website'));
  });

  it('never-published websites stay unavailable publicly when access is off', async () => {
    const s = await setupPublishable(baseUrl);
    const admin = await superAdmin();
    const slug = expectData(await s.agent.request<BusinessWebsiteDto>('GET', '/business/website')).slug;
    expectData(await setAccess(admin, s.business.id, { enabled: false }));
    expectError(await new TestAgent(baseUrl).request('GET', `/public/websites/${slug}`), 404, 'NOT_FOUND');
  });
});
