import { hiddenSectionsForTemplate, websiteConfigSchema, type BusinessWebsiteDto, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { createTestUser, expectData, expectError, signedInBusinessUser, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { nextEmail, setupPublishable } from './website-test-helpers.js';
import { BusinessWebsite } from './websites.model.js';

const { baseUrl } = useTestApp();

const applyTemplate = (agent: TestAgent, body: unknown, query = '') =>
  agent.request<BusinessWebsiteDto>('PUT', `/business/website/template${query}`, body);
const getWebsite = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('GET', '/business/website');
const publish = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('POST', '/business/website/publish');
const unpublish = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('POST', '/business/website/unpublish');
const preview = (agent: TestAgent) => agent.request<PublicWebsiteDto>('GET', '/business/website/preview');
const publicSite = (slug: string) => new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${slug}`);

async function platformAdmin(): Promise<TestAgent> {
  const email = nextEmail('platform');
  await createTestUser({ email, fullName: 'Platform Admin' });
  const agent = new TestAgent(baseUrl);
  expectData(await agent.login(email));
  return agent;
}

// Each test builds a complete business (sign-in, facilities, images, a draft): slow on a busy machine.
describe('choosing a template', { timeout: 30_000 }, () => {
  it('changes only the draft template: every piece of content, image and section setting is kept', async () => {
    const s = await setupPublishable(baseUrl);
    // "Why choose us" on, with content: Play Space (below) does not show it.
    const sections = [...s.config.sections, { section: 'WHY_CHOOSE_US', enabled: true }];
    const before = expectData(await s.agent.request<BusinessWebsiteDto>('PUT', '/business/website', { config: { ...s.config, sections } }));
    expect(before.config.theme).toBe('PREMIUM_SPORTS');
    expect(before.config.whyChooseUs).toHaveLength(1);
    expect(hiddenSectionsForTemplate('PLAY_SPACE', before.config.sections)).toEqual(['WHY_CHOOSE_US']);

    const after = expectData(await applyTemplate(s.agent, { template: 'BOX_ARENA' }));
    expect(after.config.theme).toBe('BOX_ARENA');
    expect({ ...after.config, theme: before.config.theme }).toEqual(before.config);
    expect(after.slug).toBe(before.slug);
    expect(after.status).toBe('DRAFT');

    // Switching to a template that does not show a section keeps that section's content and setting.
    const minimal = expectData(await applyTemplate(s.agent, { template: 'PLAY_SPACE' }));
    expect(minimal.config.whyChooseUs).toEqual(before.config.whyChooseUs);
    expect(minimal.config.sections).toEqual(before.config.sections);
    expect(minimal.config.sections.find((entry) => entry.section === 'WHY_CHOOSE_US')?.enabled).toBe(true);
    // And it shows again with a template that has the section.
    const back = expectData(await applyTemplate(s.agent, { template: 'ARENA_PRO' }));
    expect(expectData(await preview(s.agent)).sections).toContain('WHY_CHOOSE_US');
    expect(back.config.whyChooseUs).toEqual(before.config.whyChooseUs);

    const stored = await BusinessWebsite.findOne({ tenantId: s.business._id }).lean();
    expect(websiteConfigSchema.parse(stored?.draft)).toEqual({ ...before.config, theme: 'ARENA_PRO' });
    expect(stored?.published).toBeNull();

    const audits = await AuditLog.find({ action: 'website.updated', 'details.template': { $exists: true } }).sort({ createdAt: 1 }).lean();
    expect(audits.map((entry) => entry.details)).toEqual([
      { changed: ['theme'], template: { from: 'PREMIUM_SPORTS', to: 'BOX_ARENA' } },
      { changed: ['theme'], template: { from: 'BOX_ARENA', to: 'PLAY_SPACE' } },
      { changed: ['theme'], template: { from: 'PLAY_SPACE', to: 'ARENA_PRO' } },
    ]);
  });

  it('does nothing when the template is already the draft’s', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await applyTemplate(s.agent, { template: 'ELITE_CLUB' }));
    const count = await AuditLog.countDocuments({ action: 'website.updated' });
    expect(expectData(await applyTemplate(s.agent, { template: 'ELITE_CLUB' })).config.theme).toBe('ELITE_CLUB');
    expect(await AuditLog.countDocuments({ action: 'website.updated' })).toBe(count);
  });

  it('rejects unknown templates and any field besides the template', async () => {
    const s = await setupPublishable(baseUrl);
    for (const body of [{}, { template: 'NOPE' }, { template: 'arena_pro' }, { template: 'ARENA_PRO', config: { about: 'Overwritten' } }]) {
      expectError(await applyTemplate(s.agent, body), 400, 'VALIDATION_ERROR');
    }
    expect(expectData(await getWebsite(s.agent)).config.about).toBe('Published about');
  });

  it('never publishes: the live site keeps its snapshot until the business publishes again', async () => {
    const s = await setupPublishable(baseUrl);
    const live = expectData(await publish(s.agent));
    expect(live.publishedTheme).toBe('PREMIUM_SPORTS');
    const snapshot = (await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published;

    const changed = expectData(await applyTemplate(s.agent, { template: 'CRICKET_ZONE' }));
    expect(changed.status).toBe('PUBLISHED');
    expect(changed.hasUnpublishedChanges).toBe(true);
    expect(changed.publishedTheme).toBe('PREMIUM_SPORTS');
    expect((await BusinessWebsite.findOne({ tenantId: s.business._id }).lean())?.published).toEqual(snapshot);
    expect(expectData(await publicSite('sixers-arena')).theme).toBe('PREMIUM_SPORTS');
    // The draft preview shows the new template; the public page does not.
    expect(expectData(await preview(s.agent)).theme).toBe('CRICKET_ZONE');

    const republished = expectData(await publish(s.agent));
    expect(republished.publishedTheme).toBe('CRICKET_ZONE');
    expect(republished.hasUnpublishedChanges).toBe(false);
    const site = expectData(await publicSite('sixers-arena'));
    expect(site.theme).toBe('CRICKET_ZONE');
    expect(site.about).toBe('Published about');
    expect(site.gallery).toHaveLength(2);
  });

  it('keeps the template through unpublish, republish, suspend and restore', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await applyTemplate(s.agent, { template: 'URBAN_ARENA' }));
    expectData(await publish(s.agent));
    expectData(await unpublish(s.agent));
    expectError(await publicSite('sixers-arena'), 404, 'NOT_FOUND');
    expectData(await publish(s.agent));
    expect(expectData(await publicSite('sixers-arena')).theme).toBe('URBAN_ARENA');

    const admin = await platformAdmin();
    expectData(await admin.request('POST', `/platform/websites/${s.website.id}/suspend`, { reason: 'Checking the template' }));
    expectError(await publicSite('sixers-arena'), 404, 'NOT_FOUND');
    // The business can still change its draft while suspended; nothing goes live.
    expectData(await applyTemplate(s.agent, { template: 'ACTIVE_CLUB' }));
    expectData(await admin.request('POST', `/platform/websites/${s.website.id}/restore`, {}));
    expect(expectData(await publicSite('sixers-arena')).theme).toBe('URBAN_ARENA');
    expect(expectData(await getWebsite(s.agent)).config.theme).toBe('ACTIVE_CLUB');
  });

  it('needs website.manage: managers, staff, platform admins and signed-out callers cannot change it', async () => {
    const s = await setupPublishable(baseUrl);
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      const member = await signedInBusinessUser(baseUrl, s.business, role, nextEmail(role));
      expectError(await applyTemplate(member.agent, { template: 'ARENA_PRO' }), 403, 'FORBIDDEN');
    }
    expectError(await applyTemplate(await platformAdmin(), { template: 'ARENA_PRO' }), 403, 'NO_ACTIVE_BUSINESS');
    expectError(await applyTemplate(new TestAgent(baseUrl), { template: 'ARENA_PRO' }), 401, 'UNAUTHORIZED');
    expect(expectData(await getWebsite(s.agent)).config.theme).toBe('PREMIUM_SPORTS');

    const admin = await signedInBusinessUser(baseUrl, s.business, 'BUSINESS_ADMIN', nextEmail('admin'));
    expect(expectData(await applyTemplate(admin.agent, { template: 'ARENA_PRO' })).config.theme).toBe('ARENA_PRO');
  });

  it('requires the CSRF token', async () => {
    const s = await setupPublishable(baseUrl);
    expectError(await s.agent.request('PUT', '/business/website/template', { template: 'ARENA_PRO' }, { csrf: false }), 403, 'FORBIDDEN');
    expect(expectData(await getWebsite(s.agent)).config.theme).toBe('PREMIUM_SPORTS');
  });

  it('changes only the session’s own business, whatever the client sends', async () => {
    const a = await setupPublishable(baseUrl, 'Arena A');
    const b = await setupPublishable(baseUrl, 'Arena B');
    const bId = b.business._id.toString();
    expectData(await applyTemplate(a.agent, { template: 'SPORTS_HUB' }, `?tenantId=${bId}`));
    expectError(await applyTemplate(a.agent, { template: 'SPORTS_HUB', tenantId: bId }), 400, 'VALIDATION_ERROR');
    expect(expectData(await getWebsite(a.agent)).config.theme).toBe('SPORTS_HUB');
    expect(expectData(await getWebsite(b.agent)).config.theme).toBe('PREMIUM_SPORTS');
  });
});
