import { toStoredWebsiteConfig, websiteConfigSchema, type BusinessWebsiteDto, type PublicWebsiteDto, type WebsiteConfig } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { expectData, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { setupPublishable } from '../websites/website-test-helpers.js';
import { BusinessWebsite } from '../websites/websites.model.js';

/**
 * What the application writes to the database for a business that does and does not use Customer reviews. The previous
 * release refuses stored documents with review settings or the section, so a rollback is only safe if a business that
 * never used them is stored exactly as before. This reads the raw documents; the rollback itself is checked against the
 * previous release's real code (docs/website-reviews.md, "Rolling back").
 */
const { baseUrl } = useTestApp();

type Stored = {
  draft: Record<string, unknown> & { sections: { section: string; enabled: boolean }[] };
  published: { content: Record<string, unknown> & { sections: string[] }; sourceConfig: Record<string, unknown> & { sections: { section: string }[] } } | null;
};
const rawWebsite = async (slug: string) => (await BusinessWebsite.collection.findOne({ slug })) as unknown as Stored;
const hasReviewsSection = (sections: { section: string }[]) => sections.some((entry) => entry.section === 'REVIEWS');

/** The configuration as the Website Builder page sends it: every section present, Customer reviews included. */
const clientConfig = (base: Record<string, unknown>, reviews: { enabled: boolean; heading?: string | null; description?: string | null }) => {
  const parsed = websiteConfigSchema.parse(base);
  // The page appends a section a saved draft does not list yet (switched off), then applies the business's choice.
  const listed = parsed.sections.some((entry) => entry.section === 'REVIEWS') ? parsed.sections : [...parsed.sections, { section: 'REVIEWS' as const, enabled: false }];
  const sections = listed.map((entry) => (entry.section === 'REVIEWS' ? { ...entry, enabled: reviews.enabled } : entry));
  return { ...parsed, sections, reviews: { heading: reviews.heading ?? null, description: reviews.description ?? null } };
};

describe('a business that does not use reviews is stored as before reviews existed', () => {
  it('when its website is first created', async () => {
    const s = await setupPublishable(baseUrl, 'Fresh Arena');
    const raw = await rawWebsite(s.website.slug);
    expect(raw.draft).not.toHaveProperty('reviews');
    expect(hasReviewsSection(raw.draft.sections)).toBe(false);
  });

  it('when its draft is saved with the review section off and no review text (what the page sends)', async () => {
    const s = await setupPublishable(baseUrl, 'Saved Arena');
    const config = clientConfig(s.config, { enabled: false });
    expect(config.sections.some((entry) => entry.section === 'REVIEWS')).toBe(true);
    expectData(await s.agent.request<BusinessWebsiteDto>('PUT', '/business/website', { config }));
    const raw = await rawWebsite(s.website.slug);
    expect(raw.draft).not.toHaveProperty('reviews');
    expect(hasReviewsSection(raw.draft.sections)).toBe(false);
  });

  it('when it is published: the snapshot and its source configuration too', async () => {
    const s = await setupPublishable(baseUrl, 'Published Arena');
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: false }) }));
    expectData(await s.agent.request('POST', '/business/website/publish'));
    const raw = await rawWebsite(s.website.slug);
    expect(raw.published).not.toBeNull();
    expect(raw.published?.content).not.toHaveProperty('reviews');
    expect(raw.published?.content.sections).not.toContain('REVIEWS');
    expect(raw.published?.sourceConfig).not.toHaveProperty('reviews');
    expect(hasReviewsSection(raw.published?.sourceConfig.sections ?? [])).toBe(false);
  });

  it('is read exactly as if it were stored in full: the editor and the public site see the defaults', async () => {
    const s = await setupPublishable(baseUrl, 'Read Arena');
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: false }) }));
    const website = expectData(await s.agent.request<BusinessWebsiteDto>('POST', '/business/website/publish'));
    const admin = expectData(await s.agent.request<BusinessWebsiteDto>('GET', '/business/website'));
    expect(admin.config.reviews).toEqual({ heading: null, description: null });
    expect(admin.hasUnpublishedChanges).toBe(false);
    const site = expectData(await new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${website.slug}`));
    expect(site.reviews).toEqual({ heading: null, description: null });
    expect(site.sections).not.toContain('REVIEWS');
  });

  it('does not count the unchanged page being saved again as a change, and writes nothing for it', async () => {
    const s = await setupPublishable(baseUrl, 'Idle Arena');
    const config = clientConfig(s.config, { enabled: false });
    expectData(await s.agent.request('PUT', '/business/website', { config }));
    const updates = () => AuditLog.countDocuments({ action: 'website.updated' });
    const before = await updates();
    const rawBefore = JSON.stringify(await rawWebsite(s.website.slug));
    expectData(await s.agent.request('PUT', '/business/website', { config }));
    expect(await updates()).toBe(before);
    expect(JSON.stringify(await rawWebsite(s.website.slug))).toBe(rawBefore);
  });
});

describe('a business that uses reviews is stored in full', () => {
  it('in the draft and, once published, in the snapshot and its source configuration', async () => {
    const s = await setupPublishable(baseUrl, 'Reviews Arena');
    const config = clientConfig(s.config, { enabled: true, heading: 'Player feedback', description: 'Tell us' });
    expectData(await s.agent.request('PUT', '/business/website', { config }));
    expectData(await s.agent.request('POST', '/business/website/publish'));
    const raw = await rawWebsite(s.website.slug);
    expect(raw.draft.reviews).toEqual({ heading: 'Player feedback', description: 'Tell us' });
    expect(raw.draft.sections.find((entry) => entry.section === 'REVIEWS')?.enabled).toBe(true);
    expect(raw.published?.content.reviews).toEqual({ heading: 'Player feedback', description: 'Tell us' });
    expect(raw.published?.content.sections).toContain('REVIEWS');
    expect(raw.published?.sourceConfig.reviews).toEqual({ heading: 'Player feedback', description: 'Tell us' });
  });

  it('keeps the text when the section is switched off again, so switching it back on restores it', async () => {
    const s = await setupPublishable(baseUrl, 'Toggle Arena');
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: true, heading: 'Player feedback' }) }));
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: false, heading: 'Player feedback' }) }));
    const raw = await rawWebsite(s.website.slug);
    expect(raw.draft.reviews).toEqual({ heading: 'Player feedback', description: null });
    expect(raw.draft.sections.find((entry) => entry.section === 'REVIEWS')?.enabled).toBe(false);
  });

  it('and goes back to the old form when the business removes the section and the text', async () => {
    const s = await setupPublishable(baseUrl, 'Removed Arena');
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: true, heading: 'Player feedback' }) }));
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: false }) }));
    const raw = await rawWebsite(s.website.slug);
    expect(raw.draft).not.toHaveProperty('reviews');
    expect(hasReviewsSection(raw.draft.sections)).toBe(false);
  });

  it('reports unpublished changes only when the review settings really differ from what is live', async () => {
    const s = await setupPublishable(baseUrl, 'Changes Arena');
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: false }) }));
    expectData(await s.agent.request('POST', '/business/website/publish'));
    const status = async () => expectData(await s.agent.request<BusinessWebsiteDto>('GET', '/business/website')).hasUnpublishedChanges;
    expect(await status()).toBe(false);
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: true, heading: 'Player feedback' }) }));
    expect(await status()).toBe(true);
    expectData(await s.agent.request('PUT', '/business/website', { config: clientConfig(s.config, { enabled: false }) }));
    expect(await status()).toBe(false);
  });
});

describe('a website written by the release before reviews', () => {
  it('is read, shown and served as before, and a read writes nothing', async () => {
    const s = await setupPublishable(baseUrl, 'Legacy Arena');
    // Written the way the previous release wrote it: eight sections, no `reviews`, and published that way.
    const legacy: WebsiteConfig = websiteConfigSchema.parse(s.config);
    const old = toStoredWebsiteConfig(legacy);
    expect('reviews' in old).toBe(false);
    await BusinessWebsite.collection.updateOne({ slug: s.website.slug }, { $set: { draft: old } });
    expectData(await s.agent.request('POST', '/business/website/publish'));
    const before = JSON.stringify(await rawWebsite(s.website.slug));

    const admin = expectData(await s.agent.request<BusinessWebsiteDto>('GET', '/business/website'));
    expect(admin.config.reviews).toEqual({ heading: null, description: null });
    expect(admin.hasUnpublishedChanges).toBe(false);
    expect(expectData(await s.agent.request<PublicWebsiteDto>('GET', '/business/website/preview')).reviews).toEqual({ heading: null, description: null });
    expect(JSON.stringify(await rawWebsite(s.website.slug))).toBe(before);
  });
});
