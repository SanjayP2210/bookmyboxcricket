import { describe, expect, it } from 'vitest';
import {
  WEBSITE_TEMPLATES,
  WEBSITE_TEMPLATE_CATEGORIES,
  WEBSITE_TEMPLATE_CATEGORY_LABELS,
  applyWebsiteTemplateSchema,
  filterWebsiteTemplates,
  getWebsiteTemplate,
  hiddenSectionsForTemplate,
  isSelectableWebsiteTemplate,
  websiteTemplateDefinitionSchema,
  type WebsiteTemplateDefinition,
} from './website-templates.js';
import {
  LEGACY_WEBSITE_THEMES,
  WEBSITE_TEMPLATE_IDS,
  WEBSITE_THEMES,
  defaultWebsiteSections,
  isLegacyWebsiteTheme,
  publishedWebsiteContentSchema,
  websiteConfigSchema,
} from './websites.js';

describe('template registry', () => {
  it('has one valid entry for every stored theme, with unique ids', () => {
    const ids = WEBSITE_TEMPLATES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...WEBSITE_THEMES].sort());
    for (const entry of WEBSITE_TEMPLATES) {
      expect(websiteTemplateDefinitionSchema.safeParse(entry).success, entry.id).toBe(true);
      expect(getWebsiteTemplate(entry.id)).toBe(entry);
    }
  });

  it('offers ten new templates, each with its own name and screenshots', () => {
    const collection = WEBSITE_TEMPLATES.filter((entry) => !entry.isLegacy);
    expect(collection.map((entry) => entry.id)).toEqual([...WEBSITE_TEMPLATE_IDS]);
    expect(collection).toHaveLength(10);
    const images = WEBSITE_TEMPLATES.flatMap((entry) => [entry.previewImage.desktop, entry.previewImage.mobile]);
    expect(new Set(images).size).toBe(images.length);
    expect(new Set(WEBSITE_TEMPLATES.map((entry) => entry.name)).size).toBe(WEBSITE_TEMPLATES.length);
  });

  it('keeps the original three themes, marked legacy and still selectable', () => {
    for (const id of LEGACY_WEBSITE_THEMES) {
      expect(getWebsiteTemplate(id).isLegacy).toBe(true);
      expect(isLegacyWebsiteTheme(id)).toBe(true);
      expect(isSelectableWebsiteTemplate(id)).toBe(true);
    }
    expect(isLegacyWebsiteTheme('ARENA_PRO')).toBe(false);
  });

  it('labels every category and never shows testimonials, which have no data', () => {
    for (const category of WEBSITE_TEMPLATE_CATEGORIES) expect(WEBSITE_TEMPLATE_CATEGORY_LABELS[category]).toBeTruthy();
    for (const entry of WEBSITE_TEMPLATES) expect(entry.supportedSections).not.toContain('TESTIMONIALS');
  });

  it('rejects malformed entries', () => {
    const good = getWebsiteTemplate('ARENA_PRO');
    const bad: Partial<Record<keyof WebsiteTemplateDefinition, unknown>>[] = [
      { categories: [] },
      { categories: ['FOOTBALL_ONLY'] },
      { supportedSections: ['ABOUT'] },
      { previewImage: { desktop: 'https://elsewhere.example.com/x.jpg', mobile: '/templates/x-mobile.jpg' } },
      { features: ['One'] },
      { id: 'NOT_A_TEMPLATE' },
    ];
    for (const change of bad) expect(websiteTemplateDefinitionSchema.safeParse({ ...good, ...change }).success, JSON.stringify(change)).toBe(false);
  });
});

describe('filtering', () => {
  it('filters by category and lists every active template without one', () => {
    expect(filterWebsiteTemplates(WEBSITE_TEMPLATES, {})).toHaveLength(WEBSITE_TEMPLATES.length);
    const boxCricket = filterWebsiteTemplates(WEBSITE_TEMPLATES, { category: 'BOX_CRICKET' }).map((entry) => entry.id);
    expect(boxCricket).toEqual(expect.arrayContaining(['CRICKET_ZONE', 'BOX_ARENA']));
    expect(boxCricket).not.toContain('ELITE_CLUB');
    for (const category of WEBSITE_TEMPLATE_CATEGORIES) {
      const found = filterWebsiteTemplates(WEBSITE_TEMPLATES, { category });
      expect(found.length, category).toBeGreaterThan(0);
      for (const entry of found) expect(entry.categories).toContain(category);
    }
  });

  it('searches names, descriptions, features and category labels, case-insensitively', () => {
    expect(filterWebsiteTemplates(WEBSITE_TEMPLATES, { search: 'elite' }).map((entry) => entry.id)).toEqual(['ELITE_CLUB']);
    expect(filterWebsiteTemplates(WEBSITE_TEMPLATES, { search: '  SCOREBOARD ' }).map((entry) => entry.id)).toEqual(['VICTORY_GROUND']);
    expect(filterWebsiteTemplates(WEBSITE_TEMPLATES, { search: 'multi-sport' }).length).toBeGreaterThan(0);
    expect(filterWebsiteTemplates(WEBSITE_TEMPLATES, { search: 'no such design' })).toEqual([]);
    expect(filterWebsiteTemplates(WEBSITE_TEMPLATES, { category: 'MINIMAL', search: 'elite' })).toEqual([]);
  });

  it('never lists an inactive template', () => {
    const retired = { ...getWebsiteTemplate('ARENA_PRO'), isActive: false };
    expect(filterWebsiteTemplates([retired], {})).toEqual([]);
  });
});

describe('compatibility', () => {
  it('reports enabled sections a template does not show, without touching the configuration', () => {
    const sections = defaultWebsiteSections();
    expect(hiddenSectionsForTemplate('PLAY_SPACE', sections)).toEqual(['WHY_CHOOSE_US']);
    expect(hiddenSectionsForTemplate('ARENA_PRO', sections)).toEqual([]);
    const off = sections.map((entry) => (entry.section === 'WHY_CHOOSE_US' ? { ...entry, enabled: false } : entry));
    expect(hiddenSectionsForTemplate('PLAY_SPACE', off)).toEqual([]);
  });

  it('still reads drafts and snapshots saved with the original themes', () => {
    for (const theme of LEGACY_WEBSITE_THEMES) expect(websiteConfigSchema.parse({ theme }).theme).toBe(theme);
    expect(publishedWebsiteContentSchema.shape.theme.safeParse('CLASSIC_SPORTS').success).toBe(true);
    expect(publishedWebsiteContentSchema.shape.theme.safeParse('ARENA_PRO').success).toBe(true);
  });
});

describe('choosing a template', () => {
  it('accepts a selectable template only, and nothing else in the body', () => {
    expect(applyWebsiteTemplateSchema.parse({ template: 'BOX_ARENA' })).toEqual({ template: 'BOX_ARENA' });
    expect(applyWebsiteTemplateSchema.safeParse({ template: 'box_arena' }).success).toBe(false);
    expect(applyWebsiteTemplateSchema.safeParse({ template: 'SOMETHING_ELSE' }).success).toBe(false);
    expect(applyWebsiteTemplateSchema.safeParse({}).success).toBe(false);
    expect(applyWebsiteTemplateSchema.safeParse({ template: 'BOX_ARENA', tenantId: '507f1f77bcf86cd799439011' }).success).toBe(false);
    expect(applyWebsiteTemplateSchema.safeParse({ template: 'BOX_ARENA', config: { about: 'x' } }).success).toBe(false);
  });
});
