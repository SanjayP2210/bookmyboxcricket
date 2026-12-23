import type { BusinessWebsiteDto, PublicWebsiteDto, WebsiteMediaDto } from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  createTestUser,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Business } from '../businesses/businesses.model.js';
import { Facility } from '../facilities/facilities.model.js';
import { seedMedia, setupPublishable, nextEmail } from './website-test-helpers.js';
import { WebsiteMedia } from './website-media.model.js';
import { BusinessWebsite } from './websites.model.js';

const { baseUrl } = useTestApp();

// Each test builds one or more complete businesses (sign-in, facilities, images, a draft): slow on a busy machine.

const publish = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('POST', '/business/website/publish');
const unpublish = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('POST', '/business/website/unpublish');
const preview = (agent: TestAgent) => agent.request<PublicWebsiteDto>('GET', '/business/website/preview');
const publicSite = (slug: string) => new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${slug}`);
const putConfig = (agent: TestAgent, config: unknown) => agent.request<BusinessWebsiteDto>('PUT', '/business/website', { config });

describe('publishing', { timeout: 30_000 }, () => {
  it('publishes a valid draft: a complete frozen snapshot, status, publisher, time and audit', async () => {
    const s = await setupPublishable(baseUrl);
    const website = expectData(await publish(s.agent));
    expect(website.status).toBe('PUBLISHED');
    expect(website.publishedAt).toBeTruthy();
    expect(website.publishedByName).toBe('BUSINESS_OWNER');
    expect(website.hasUnpublishedChanges).toBe(false);

    const stored = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    expect(stored?.publishedBy?.toString()).toBe(s.user._id.toString());
    const snapshot = stored?.published;
    expect(snapshot?.version).toBe(1);
    expect(snapshot?.content).toMatchObject({
      businessName: 'Sixers Arena',
      theme: 'PREMIUM_SPORTS',
      primaryColor: '#112233',
      tagline: 'Published tagline',
      about: 'Published about',
      bookingUrl: 'https://book.example.com/sixers',
      seo: { title: 'Sixers Arena | Box cricket', description: 'Book a box' },
      facilities: [{ name: 'Box A', description: 'Turf pitch' }],
      whyChooseUs: [{ title: 'Floodlights', description: null }],
      hero: { heading: 'Welcome', description: 'Play here', image: { alt: 'hero alt' } },
      logo: { alt: 'logo alt', caption: 'logo caption' },
      contact: { phone: '+91 98765 43210', email: 'hello@sixers.example.com' },
    });
    // Enabled sections in order; testimonials never.
    expect(snapshot?.content.sections).toEqual(['GALLERY', 'HERO', 'FACILITIES', 'BOOK_NOW']);
    expect(snapshot?.galleryMediaIds).toEqual([s.g1.id, s.g2.id]);
    expect(snapshot?.content.gallery.map((image) => image.alt)).toEqual(['g1 alt', 'g2 alt']);
    expect(new Set(snapshot?.mediaIds)).toEqual(new Set([s.logo.id, s.hero.id, s.g1.id, s.g2.id]));
    expect(JSON.stringify(snapshot?.content)).not.toContain(s.business._id.toString());

    const audit = await AuditLog.findOne({ action: 'website.published' }).lean();
    expect(audit?.tenantId?.toString()).toBe(s.business._id.toString());
    expect(audit?.actorId?.toString()).toBe(s.user._id.toString());
    expect(audit?.businessScoped).toBe(true);
    expect(audit?.details).toMatchObject({ previousStatus: 'DRAFT', status: 'PUBLISHED', wasPublishedBefore: false });

    const live = expectData(await publicSite(website.slug));
    expect(live).toMatchObject({ businessName: 'Sixers Arena', tagline: 'Published tagline' });
    expect(live.facilities).toEqual([{ name: 'Box A', description: 'Turf pitch' }]);
    expect(Object.keys(live.facilities[0] ?? {})).toEqual(['name', 'description']);
  });

  it('freezes everything: later edits to the draft, business, facility and images change nothing live', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await publish(s.agent));
    const before = JSON.stringify(expectData(await publicSite('sixers-arena')));

    expectData(await putConfig(s.agent, { ...s.config, tagline: 'New tagline', about: 'New about', theme: 'CLASSIC_SPORTS' }));
    await Business.updateOne({ _id: s.business._id }, { name: 'Renamed Arena' });
    await Facility.updateOne({ _id: s.active.id, tenantId: s.business._id }, { name: 'Renamed Box', status: 'inactive' });
    expectData(await s.agent.request('PATCH', `/business/website/media/${s.g1.id}`, { altText: 'edited alt', caption: 'edited' }));
    await seedMedia(s.business._id, s.website.id, 'GALLERY', 2, 'g3');
    expectData(await s.agent.request('PUT', '/business/website/media/reorder', { ids: [s.g2.id, s.g1.id, (await WebsiteMedia.findOne({ cloudinaryPublicId: /g3/ }))?.id as string] }));

    expect(JSON.stringify(expectData(await publicSite('sixers-arena')))).toBe(before);
    const admin = expectData(await s.agent.request<BusinessWebsiteDto>('GET', '/business/website'));
    expect(admin.hasUnpublishedChanges).toBe(true);
    expect(admin.config.tagline).toBe('New tagline');
  });

  it('updates the live site only when published again', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await publish(s.agent));
    expectData(await putConfig(s.agent, { ...s.config, tagline: 'Second version' }));
    expect(expectData(await publicSite('sixers-arena')).tagline).toBe('Published tagline');
    const again = expectData(await publish(s.agent));
    expect(again.hasUnpublishedChanges).toBe(false);
    expect(expectData(await publicSite('sixers-arena')).tagline).toBe('Second version');
    const audit = await AuditLog.find({ action: 'website.published' }).sort({ createdAt: 1 }).lean();
    expect(audit).toHaveLength(2);
    expect(audit[1]?.details).toMatchObject({ previousStatus: 'PUBLISHED', wasPublishedBefore: true });
  });

  it('rejects an incomplete draft with field errors, and publishes nothing', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await putConfig(s.agent, { ...s.config, about: null, contact: {} }));
    const response = await publish(s.agent);
    expectError(response, 400, 'VALIDATION_ERROR');
    const paths = (!response.body.success && response.body.error.details?.map((d) => d.path)) || [];
    expect(paths).toEqual(expect.arrayContaining(['config.about', 'config.contact.phone']));
    const stored = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    expect(stored?.published).toBeNull();
    expect(stored?.status).toBe('DRAFT');
    expect(await AuditLog.countDocuments({ action: 'website.published' })).toBe(0);
    expectError(await publicSite('sixers-arena'), 404, 'NOT_FOUND');
  });

  it('keeps the previous live version when a later publish fails', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await publish(s.agent));
    const live = JSON.stringify(expectData(await publicSite('sixers-arena')));
    expectData(await putConfig(s.agent, { ...s.config, about: null }));
    expectError(await publish(s.agent), 400, 'VALIDATION_ERROR');
    expect(JSON.stringify(expectData(await publicSite('sixers-arena')))).toBe(live);
    expect((await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.status).toBe('PUBLISHED');
  });

  it('refuses missing, wrong-type, archived and other businesses’ images', async () => {
    const s = await setupPublishable(baseUrl);
    const other = await setupPublishable(baseUrl, 'Other Arena');
    const draftWith = (patch: Record<string, unknown>) => BusinessWebsite.updateOne({ tenantId: s.business._id }, { $set: patch });
    const failsOn = async (path: string) => {
      const response = await publish(s.agent);
      expectError(response, 400, 'VALIDATION_ERROR');
      expect(!response.body.success && response.body.error.details?.some((d) => d.path === path)).toBe(true);
    };

    await WebsiteMedia.deleteOne({ _id: s.logo._id });
    await failsOn('config.logoId');
    await draftWith({ 'draft.logoId': s.hero.id }); // wrong type
    await failsOn('config.logoId');
    await draftWith({ 'draft.logoId': other.logo.id }); // another business's image
    await failsOn('config.logoId');
    await draftWith({ 'draft.logoId': null, 'draft.faviconId': new Types.ObjectId().toString() });
    await failsOn('config.faviconId');
    await draftWith({ 'draft.faviconId': null });
    await WebsiteMedia.updateOne({ _id: s.hero._id }, { archivedAt: new Date() });
    await failsOn('config.hero.imageId');
    await WebsiteMedia.updateOne({ _id: s.hero._id }, { archivedAt: null, secureUrl: 'https://evil.example.com/x.png' });
    await failsOn('config.hero.imageId');
    expect((await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published).toBeNull();
  });

  it('refuses inactive and other businesses’ facilities', async () => {
    const s = await setupPublishable(baseUrl);
    const other = await setupPublishable(baseUrl, 'Other Arena');
    const failsOnFacility = async (message: RegExp) => {
      const response = await publish(s.agent);
      expectError(response, 400, 'VALIDATION_ERROR');
      const detail = !response.body.success ? response.body.error.details?.find((d) => d.path === 'config.facilities.0') : undefined;
      expect(detail?.message).toMatch(message);
    };
    await Facility.updateOne({ _id: s.active.id, tenantId: s.business._id }, { status: 'inactive' });
    await failsOnFacility(/inactive/);
    await Facility.updateOne({ _id: s.active.id, tenantId: s.business._id }, { status: 'active' });
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { $set: { 'draft.facilities': [{ facilityId: other.active.id, description: null }] } });
    await failsOnFacility(/not found/);
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { $set: { 'draft.facilities': [{ facilityId: s.inactive.id, description: null }] } });
    await failsOnFacility(/inactive/);
  });

  it('forces testimonials off, and Book Your Slot off without a valid https link', async () => {
    const s = await setupPublishable(baseUrl);
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { $set: { 'draft.bookingUrl': null } });
    expectData(await publish(s.agent));
    const snapshot = (await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published;
    expect(snapshot?.content.sections).toEqual(['GALLERY', 'HERO', 'FACILITIES']);
    expect(snapshot?.content.bookingUrl).toBeNull();
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { $set: { 'draft.bookingUrl': 'http://insecure.example.com' } });
    expectError(await publish(s.agent), 400, 'VALIDATION_ERROR');
  });

  it('refuses a suspended website and a suspended business, even for owners and admins', async () => {
    const s = await setupPublishable(baseUrl);
    const admin = await signedInBusinessUser(baseUrl, s.business, 'BUSINESS_ADMIN', nextEmail('admin'));
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { status: 'SUSPENDED' });
    expectError(await publish(s.agent), 403, 'FORBIDDEN');
    expectError(await publish(admin.agent), 403, 'FORBIDDEN');
    expectError(await unpublish(s.agent), 403, 'FORBIDDEN');
    const stored = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    expect(stored?.status).toBe('SUSPENDED');
    expect(stored?.published).toBeNull();

    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { status: 'DRAFT' });
    await Business.updateOne({ _id: s.business._id }, { status: 'suspended' });
    expect((await publish(s.agent)).status).toBe(403);
    expect((await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published).toBeNull();
  });

  it('needs website.publish: owners and admins may; managers, staff and platform admins may not', async () => {
    const s = await setupPublishable(baseUrl);
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      const member = await signedInBusinessUser(baseUrl, s.business, role, nextEmail(role));
      expectError(await publish(member.agent), 403, 'FORBIDDEN');
      expectError(await unpublish(member.agent), 403, 'FORBIDDEN');
      expectError(await preview(member.agent), 403, 'FORBIDDEN');
    }
    await createTestUser({ email: 'root@example.com' });
    const root = new TestAgent(baseUrl);
    await root.login('root@example.com');
    expectError(await publish(root), 403, 'NO_ACTIVE_BUSINESS');
    expectError(await publish(new TestAgent(baseUrl)), 401, 'UNAUTHORIZED');
    expect((await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published).toBeNull();

    const admin = await signedInBusinessUser(baseUrl, s.business, 'BUSINESS_ADMIN', nextEmail('admin'));
    expect(expectData(await publish(admin.agent)).status).toBe('PUBLISHED');
  });

  it('publishes only the session’s own business, whatever the client sends', async () => {
    const a = await setupPublishable(baseUrl, 'Arena A');
    const b = await setupPublishable(baseUrl, 'Arena B');
    const response = await a.agent.request<BusinessWebsiteDto>('POST', `/business/website/publish?tenantId=${b.business._id.toString()}`);
    expectData(response);
    expect((await BusinessWebsite.findOne({ tenantId: b.business._id }).lean())?.published).toBeNull();
    expectError(await publicSite('arena-b'), 404, 'NOT_FOUND');
    expect(expectData(await publicSite('arena-a')).businessName).toBe('Arena A');
  });
});

describe('unpublishing', { timeout: 30_000 }, () => {
  it('takes the site offline, keeps the snapshot and content, audits, and can be republished', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await publish(s.agent));
    const snapshotBefore = JSON.stringify((await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published);

    const website = expectData(await unpublish(s.agent));
    expect(website.status).toBe('UNPUBLISHED');
    expect(website.unpublishedAt).toBeTruthy();
    expectError(await publicSite('sixers-arena'), 404, 'NOT_FOUND');

    const stored = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    expect(JSON.stringify(stored?.published)).toBe(snapshotBefore);
    expect(stored?.unpublishedBy?.toString()).toBe(s.user._id.toString());
    expect(await WebsiteMedia.countDocuments({ tenantId: s.business._id })).toBe(4);
    expect(expectData(await s.agent.request<BusinessWebsiteDto>('GET', '/business/website')).config.tagline).toBe('Published tagline');

    const audit = await AuditLog.findOne({ action: 'website.unpublished' }).lean();
    expect(audit?.tenantId?.toString()).toBe(s.business._id.toString());
    expect(audit?.details).toMatchObject({ previousStatus: 'PUBLISHED', status: 'UNPUBLISHED' });

    expectError(await unpublish(s.agent), 409, 'CONFLICT');
    expect(expectData(await publish(s.agent)).status).toBe('PUBLISHED');
    expectData(await publicSite('sixers-arena'));
  });

  it('cannot unpublish a website that was never published', async () => {
    const s = await setupPublishable(baseUrl);
    expectError(await unpublish(s.agent), 409, 'CONFLICT');
  });
});

describe('preview', { timeout: 30_000 }, () => {
  it('shows the saved draft as the public page would, for a website that is not published', async () => {
    const s = await setupPublishable(baseUrl);
    const response = await preview(s.agent);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const dto = expectData(response);
    expect(dto).toMatchObject({ slug: 'sixers-arena', businessName: 'Sixers Arena', theme: 'PREMIUM_SPORTS', tagline: 'Published tagline' });
    expect(dto.facilities).toEqual([{ name: 'Box A', description: 'Turf pitch' }]);
    expect(dto.gallery).toHaveLength(2);
    expectError(await publicSite('sixers-arena'), 404, 'NOT_FOUND');
  });

  it('works for an incomplete draft, leaves out what is invalid, and never changes anything', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await putConfig(s.agent, { ...s.config, about: null, contact: {} }));
    await Facility.updateOne({ _id: s.active.id, tenantId: s.business._id }, { status: 'inactive' });
    const before = JSON.stringify(await BusinessWebsite.findOne({ tenantId: s.business._id }).lean());
    const auditsBefore = await AuditLog.countDocuments();
    const dto = expectData(await preview(s.agent));
    expect(dto.about).toBeNull();
    expect(dto.facilities).toEqual([]);
    expect(JSON.stringify(await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())).toBe(before);
    // A preview is a read: it writes no audit entry and publishes nothing.
    expect(await AuditLog.countDocuments()).toBe(auditsBefore);
    expect(await AuditLog.countDocuments({ action: 'website.published' })).toBe(0);
  });

  it('shows the draft while the live site stays as it was published', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await publish(s.agent));
    expectData(await putConfig(s.agent, { ...s.config, tagline: 'Draft only' }));
    expect(expectData(await preview(s.agent)).tagline).toBe('Draft only');
    expect(expectData(await publicSite('sixers-arena')).tagline).toBe('Published tagline');
  });

  it('is private to the business: other businesses, the public and platform admins cannot see it', async () => {
    const a = await setupPublishable(baseUrl, 'Arena A');
    const b = await setupPublishable(baseUrl, 'Arena B');
    expectData(await putConfig(a.agent, { ...a.config, tagline: 'A secret draft' }));
    const forB = expectData(await b.agent.request<PublicWebsiteDto>('GET', `/business/website/preview?tenantId=${a.business._id.toString()}&slug=arena-a`));
    expect(forB.businessName).toBe('Arena B');
    expect(JSON.stringify(forB)).not.toContain('A secret draft');
    expectError(await preview(new TestAgent(baseUrl)), 401, 'UNAUTHORIZED');
    await createTestUser({ email: 'root@example.com' });
    const root = new TestAgent(baseUrl);
    await root.login('root@example.com');
    expectError(await preview(root), 403, 'NO_ACTIVE_BUSINESS');
    const public404 = await new TestAgent(baseUrl).request('GET', '/public/websites/preview');
    expectError(public404, 400, 'VALIDATION_ERROR');
  });
});

describe('gallery and image protection', { timeout: 30_000 }, () => {
  it('freezes the gallery order at publish time; draft gallery changes do not reach the live site', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await publish(s.agent));
    const g3 = await seedMedia(s.business._id, s.website.id, 'GALLERY', 2, 'g3');
    expectData(await s.agent.request('PUT', '/business/website/media/reorder', { ids: [g3.id, s.g2.id, s.g1.id] }));
    expect(expectData(await publicSite('sixers-arena')).gallery.map((image) => image.alt)).toEqual(['g1 alt', 'g2 alt']);
    expect(expectData(await preview(s.agent)).gallery.map((image) => image.alt)).toEqual(['g3 alt', 'g2 alt', 'g1 alt']);
    expectData(await publish(s.agent));
    expect(expectData(await publicSite('sixers-arena')).gallery.map((image) => image.alt)).toEqual(['g3 alt', 'g2 alt', 'g1 alt']);
  });

  it('keeps a published image available after it is removed from the draft, until a publish no longer uses it', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await publish(s.agent));
    const remove = (id: string) => s.agent.request<{ deleted: true; retained: boolean }>('DELETE', `/business/website/media/${id}`);

    expect(expectData(await remove(s.g1.id)).retained).toBe(true);
    // Gone from the draft's lists, still stored, still served.
    const listed = expectData(await s.agent.request<WebsiteMediaDto[]>('GET', '/business/website/media'));
    expect(listed.map((m) => m.id)).not.toContain(s.g1.id);
    expect((await WebsiteMedia.findById(s.g1._id).lean())?.archivedAt).toBeTruthy();
    expect(expectData(await publicSite('sixers-arena')).gallery.map((image) => image.alt)).toEqual(['g1 alt', 'g2 alt']);
    expect(expectData(await preview(s.agent)).gallery.map((image) => image.alt)).toEqual(['g2 alt']);
    expectError(await remove(s.g1.id), 404, 'NOT_FOUND');
    expectError(await s.agent.request('PATCH', `/business/website/media/${s.g1.id}`, { altText: 'x' }), 404, 'NOT_FOUND');

    // The next publish stops using it, and it is deleted for good.
    expectData(await publish(s.agent));
    expect(await WebsiteMedia.countDocuments({ _id: s.g1._id })).toBe(0);
    expect(expectData(await publicSite('sixers-arena')).gallery.map((image) => image.alt)).toEqual(['g2 alt']);
  });

  it('refuses to delete an image the draft still picks, and deletes one nothing uses', async () => {
    const s = await setupPublishable(baseUrl);
    const remove = (id: string) => s.agent.request<{ deleted: true; retained: boolean }>('DELETE', `/business/website/media/${id}`);
    expectError(await remove(s.logo.id), 409, 'CONFLICT');
    expectError(await remove(s.hero.id), 409, 'CONFLICT');
    expect(await WebsiteMedia.countDocuments({ _id: s.logo._id })).toBe(1);

    expect(expectData(await remove(s.g2.id))).toEqual({ deleted: true, retained: false });
    expect(await WebsiteMedia.countDocuments({ _id: s.g2._id })).toBe(0);

    // A logo the draft dropped but the live site still shows is retained, then deleted by a later publish.
    expectData(await publish(s.agent));
    expectData(await putConfig(s.agent, { ...s.config, logoId: null }));
    expect(expectData(await remove(s.logo.id)).retained).toBe(true);
    expect(expectData(await publicSite('sixers-arena')).logo?.alt).toBe('logo alt');
    expectData(await publish(s.agent));
    expect(await WebsiteMedia.countDocuments({ _id: s.logo._id })).toBe(0);
    expect(expectData(await publicSite('sixers-arena')).logo).toBeNull();
  });

  it('never freezes an image that a concurrent delete removes', async () => {
    for (let round = 0; round < 3; round += 1) {
      const s = await setupPublishable(baseUrl, `Race Arena ${round}`);
      const [published, removed] = await Promise.all([
        publish(s.agent),
        s.agent.request<{ deleted: true; retained: boolean }>('DELETE', `/business/website/media/${s.g1.id}`),
      ]);
      expectData(published);
      expectData(removed);
      const stored = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
      const record = await WebsiteMedia.findById(s.g1._id).lean();
      const inSnapshot = stored?.published?.mediaIds.includes(s.g1.id) ?? false;
      // Either the image went first and is not in the snapshot, or the snapshot holds it and the record survives.
      if (inSnapshot) expect(record).toBeTruthy();
      else expect(record).toBeNull();
      const live = expectData(await publicSite(`race-arena-${round}`));
      expect(live.gallery.length).toBe(inSnapshot ? 2 : 1);
    }
  });

  it('never lets another business delete or archive an image', async () => {
    const a = await setupPublishable(baseUrl, 'Arena A');
    const b = await setupPublishable(baseUrl, 'Arena B');
    expectError(await b.agent.request('DELETE', `/business/website/media/${a.g1.id}`), 404, 'NOT_FOUND');
    expect((await WebsiteMedia.findById(a.g1._id).lean())?.archivedAt).toBeNull();
  });
});
