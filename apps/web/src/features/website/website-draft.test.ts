import { WEBSITE_SECTIONS, defaultWebsiteSections, websiteConfigSchema, type WebsiteConfig, type WebsiteSection } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { normalizeConfig } from './website-draft';

const order = (config: WebsiteConfig): WebsiteSection[] => config.sections.map((entry) => entry.section);
const enabledOf = (config: WebsiteConfig, section: WebsiteSection) => config.sections.find((entry) => entry.section === section)?.enabled;

/** A draft as saved before Customer reviews existed (and as stored while a business does not use them). */
const withoutReviews = (config: WebsiteConfig): WebsiteConfig => ({ ...config, sections: config.sections.filter((entry) => entry.section !== 'REVIEWS') });

describe('normalizeConfig: missing sections', () => {
  it('puts a missing Customer reviews section where a new website has it, switched off', () => {
    const stored = withoutReviews(websiteConfigSchema.parse({}));
    expect(order(stored)).toHaveLength(WEBSITE_SECTIONS.length - 1);

    const normalized = normalizeConfig(stored);
    expect(order(normalized)).toEqual([...WEBSITE_SECTIONS]);
    // Before Contact and Book Your Slot, not tacked on at the bottom.
    expect(order(normalized).indexOf('REVIEWS')).toBeLessThan(order(normalized).indexOf('CONTACT'));
    expect(enabledOf(normalized, 'REVIEWS')).toBe(false);
  });

  it('follows the section it comes after by default, wherever the business has moved things', () => {
    const base = websiteConfigSchema.parse({});
    const moved = withoutReviews({
      ...base,
      sections: [
        { section: 'CONTACT', enabled: true },
        { section: 'HERO', enabled: true },
        { section: 'TESTIMONIALS', enabled: false },
        { section: 'ABOUT', enabled: true },
        { section: 'BOOK_NOW', enabled: false },
        { section: 'FACILITIES', enabled: true },
        { section: 'GALLERY', enabled: true },
        { section: 'WHY_CHOOSE_US', enabled: true },
      ],
    });
    const sections = order(normalizeConfig(moved));
    expect(sections.indexOf('REVIEWS')).toBe(sections.indexOf('TESTIMONIALS') + 1);
    // Everything the business ordered keeps its relative order.
    expect(sections.filter((section) => section !== 'REVIEWS' && !section.startsWith('VIDEO_'))).toEqual(order(moved));
  });

  it('adds the two video sections, off, right after the gallery, to a draft stored without them', () => {
    const base = websiteConfigSchema.parse({});
    const stored = { ...base, sections: base.sections.filter((entry) => !entry.section.startsWith('VIDEO_')) };
    const normalized = normalizeConfig(stored);
    const sections = order(normalized);
    expect(sections.indexOf('VIDEO_SHOWCASE')).toBe(sections.indexOf('GALLERY') + 1);
    expect(sections.indexOf('VIDEO_GALLERY')).toBe(sections.indexOf('GALLERY') + 2);
    expect(enabledOf(normalized, 'VIDEO_SHOWCASE')).toBe(false);
    expect(enabledOf(normalized, 'VIDEO_GALLERY')).toBe(false);
    // A business that moved the gallery first keeps the video sections with it.
    const galleryFirst = normalizeConfig({ ...stored, sections: [{ section: 'GALLERY', enabled: true }, ...stored.sections.filter((entry) => entry.section !== 'GALLERY')] });
    expect(order(galleryFirst).slice(0, 3)).toEqual(['GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY']);
  });

  it('starts an empty list in the default order and leaves a complete one alone', () => {
    const empty = normalizeConfig({ ...websiteConfigSchema.parse({}), sections: [] });
    expect(order(empty)).toEqual([...WEBSITE_SECTIONS]);
    expect(empty.sections.every((entry) => entry.enabled === false)).toBe(true);

    const complete = websiteConfigSchema.parse({});
    expect(order(normalizeConfig(complete))).toEqual(order(complete));
    expect(enabledOf(normalizeConfig(complete), 'REVIEWS')).toBe(false);
  });

  it('keeps a Customer reviews section that is already there, on or off, where the business put it', () => {
    const base = websiteConfigSchema.parse({});
    const sections = defaultWebsiteSections().map((entry) => (entry.section === 'REVIEWS' ? { ...entry, enabled: true } : entry));
    const config = { ...base, sections: [{ section: 'REVIEWS' as const, enabled: true }, ...sections.filter((entry) => entry.section !== 'REVIEWS')] };
    const normalized = normalizeConfig(config);
    expect(order(normalized)[0]).toBe('REVIEWS');
    expect(enabledOf(normalized, 'REVIEWS')).toBe(true);
  });

  it('is stable: normalizing twice changes nothing', () => {
    const once = normalizeConfig(withoutReviews(websiteConfigSchema.parse({})));
    expect(normalizeConfig(once)).toEqual(once);
  });

  it('still switches Testimonials off and Book Your Slot off without a booking link', () => {
    const config = normalizeConfig({
      ...websiteConfigSchema.parse({}),
      bookingUrl: null,
      sections: [
        { section: 'TESTIMONIALS', enabled: true },
        { section: 'BOOK_NOW', enabled: true },
      ],
    });
    expect(enabledOf(config, 'TESTIMONIALS')).toBe(false);
    expect(enabledOf(config, 'BOOK_NOW')).toBe(false);
  });
});
