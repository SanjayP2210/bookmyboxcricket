import { z } from 'zod';
import { SPORTS, type Sport } from './sports.js';
import {
  WEBSITE_SECTIONS,
  WEBSITE_THEMES,
  WEBSITE_THEME_LABELS,
  isLegacyWebsiteTheme,
  type WebsiteSection,
  type WebsiteSectionConfig,
  type WebsiteTheme,
} from './websites.js';

/**
 * The website template catalogue: what each design is called, what it suits and which homepage sections it can show.
 * Shared by every business; a template controls presentation only and never holds a business's content. The web app
 * pairs each entry with its renderer (layout and theme); the API uses the catalogue to accept a template choice.
 */

// ── Categories ─────────────────────────────────────────────────

/** Browsing categories. A template can sit in several. Add a category here and give it a label: nothing else changes. */
export const WEBSITE_TEMPLATE_CATEGORIES = [
  'BOX_CRICKET',
  'SPORTS_ARENA',
  'PREMIUM_SPORTS',
  'INDOOR_SPORTS',
  'MULTI_SPORT',
  'MINIMAL',
] as const;

export type WebsiteTemplateCategory = (typeof WEBSITE_TEMPLATE_CATEGORIES)[number];

export const WEBSITE_TEMPLATE_CATEGORY_LABELS: Record<WebsiteTemplateCategory, string> = {
  BOX_CRICKET: 'Box Cricket',
  SPORTS_ARENA: 'Sports Arena',
  PREMIUM_SPORTS: 'Premium Sports',
  INDOOR_SPORTS: 'Indoor Sports',
  MULTI_SPORT: 'Multi-Sport',
  MINIMAL: 'Minimal',
};

// ── Definitions ────────────────────────────────────────────────

export interface WebsiteTemplateDefinition {
  /** Stable identifier, stored in the website's configuration. */
  id: WebsiteTheme;
  name: string;
  description: string;
  categories: readonly WebsiteTemplateCategory[];
  /** Sports the design suits. Lets future sports filter the gallery without a rewrite. */
  sports: readonly Sport[];
  /** Screenshots of the real renderer, served by the web app. */
  previewImage: { desktop: string; mobile: string };
  /** Homepage sections the layout can show. Content of other sections is kept, only not shown. */
  supportedSections: readonly WebsiteSection[];
  /** Short highlights for the gallery and preview. */
  features: readonly string[];
  /** Offered in the gallery and accepted as a new choice. An inactive template keeps rendering for websites using it. */
  isActive: boolean;
  /** One of the original three themes, listed apart from the template collection. */
  isLegacy: boolean;
}

/** Every section a template can render. Testimonials need real testimonial data, which the platform does not hold yet. */
const ALL_RENDERABLE: readonly WebsiteSection[] = WEBSITE_SECTIONS.filter((section) => section !== 'TESTIMONIALS');

const previewImage = (id: WebsiteTheme) => {
  const file = id.toLowerCase().replace(/_/g, '-');
  return { desktop: `/templates/${file}-desktop.jpg`, mobile: `/templates/${file}-mobile.jpg` };
};

function template(
  id: WebsiteTheme,
  definition: Omit<WebsiteTemplateDefinition, 'id' | 'name' | 'previewImage' | 'isLegacy' | 'isActive' | 'sports' | 'supportedSections'> &
    Partial<Pick<WebsiteTemplateDefinition, 'supportedSections' | 'sports'>>,
): WebsiteTemplateDefinition {
  return {
    id,
    name: WEBSITE_THEME_LABELS[id],
    previewImage: previewImage(id),
    sports: ['box_cricket'],
    supportedSections: ALL_RENDERABLE,
    isActive: true,
    isLegacy: isLegacyWebsiteTheme(id),
    ...definition,
  };
}

export const WEBSITE_TEMPLATES: readonly WebsiteTemplateDefinition[] = [
  template('ARENA_PRO', {
    description: 'A bold, dark arena look: a full-screen hero, heavy type and a booking button that cannot be missed.',
    categories: ['SPORTS_ARENA', 'BOX_CRICKET'],
    features: ['Full-screen photo hero', 'Quick-facts strip', 'Numbered facility cards', 'Mosaic gallery', 'Full-width booking band'],
  }),
  template('ELITE_CLUB', {
    description: 'A luxury club in navy and gold: an editorial hero, serif type and generous, quiet spacing.',
    categories: ['PREMIUM_SPORTS'],
    features: ['Editorial split hero', 'Centred crest navigation', 'Drop-cap story', 'Framed gallery', 'Concierge contact'],
  }),
  template('CRICKET_ZONE', {
    description: 'Green and white, built around the ground: a striped-pitch hero, a scorecard of facilities and a photo reel.',
    categories: ['BOX_CRICKET'],
    features: ['Pitch-stripe hero with oval photo', 'Contact strip above the menu', 'Scorecard facility list', 'Swipeable photo reel', 'Directions panel'],
  }),
  template('PLAY_SPACE', {
    description: 'Minimal and calm: big light type, lots of white space and nothing that is not needed.',
    categories: ['MINIMAL', 'INDOOR_SPORTS'],
    supportedSections: ['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'REVIEWS', 'CONTACT', 'BOOK_NOW'],
    features: ['Type-first hero', 'Simple text navigation', 'Clean list of facilities', 'Two-column gallery', 'Large contact links'],
  }),
  template('SPORTS_HUB', {
    description: 'A structured multi-sport hub: facility tiles in the hero, colour-coded categories and clear cards.',
    categories: ['MULTI_SPORT', 'SPORTS_ARENA'],
    features: ['Hero with facility tiles', 'Pill navigation', 'Colour-coded facility tiles', 'Square photo grid', 'Contact card grid'],
  }),
  template('URBAN_ARENA', {
    description: 'Urban and loud: asymmetric blocks, giant condensed type and a full-screen menu.',
    categories: ['SPORTS_ARENA', 'INDOOR_SPORTS'],
    features: ['Asymmetric collage hero', 'Full-screen menu', 'Staggered facility blocks', 'Irregular photo grid', 'Giant footer wordmark'],
  }),
  template('VICTORY_GROUND', {
    description: 'Match-day energy: a diagonal split hero, a scoreboard of quick facts and a league-table facility list.',
    categories: ['SPORTS_ARENA', 'BOX_CRICKET'],
    features: ['Diagonal split hero', 'Scoreboard strip', 'League-table facilities', 'Highlight-reel gallery', 'Angled call-to-action'],
  }),
  template('PRIME_SPORTS', {
    description: 'Premium and image-led: a cinematic photo hero, a see-through header and photo-backed facility cards.',
    categories: ['PREMIUM_SPORTS'],
    features: ['Cinematic photo hero', 'Transparent header', 'Photo facility cards', 'Masonry gallery', 'Photo booking band'],
  }),
  template('BOX_ARENA', {
    description: 'Made for box cricket bookings: a booking card in the hero, net-pattern backdrop and one-tap contact.',
    categories: ['BOX_CRICKET', 'INDOOR_SPORTS'],
    features: ['Booking card in the hero', 'Net-pattern backdrop', 'Bookable facility cards', 'One-tap call and WhatsApp', 'Sticky mobile booking bar'],
  }),
  template('ACTIVE_CLUB', {
    description: 'Friendly and bright: rounded shapes, a floating menu, colourful cards and snapshot-style photos.',
    categories: ['MULTI_SPORT', 'INDOOR_SPORTS'],
    features: ['Playful hero with colour shapes', 'Floating pill menu', 'Colourful rounded cards', 'Snapshot-style gallery', 'Wave booking band'],
  }),
  template('MODERN_SPORTS', {
    description: 'The original bright and bold theme.',
    categories: ['SPORTS_ARENA'],
    features: ['Original layout', 'Bold uppercase type', 'Rounded cards'],
  }),
  template('PREMIUM_SPORTS', {
    description: 'The original dark, refined theme.',
    categories: ['PREMIUM_SPORTS'],
    features: ['Original layout', 'Serif headings', 'Square corners'],
  }),
  template('CLASSIC_SPORTS', {
    description: 'The original traditional, warm theme.',
    categories: ['MINIMAL'],
    features: ['Original layout', 'Serif type', 'Modest corners'],
  }),
];

const BY_ID = new Map<WebsiteTheme, WebsiteTemplateDefinition>(WEBSITE_TEMPLATES.map((entry) => [entry.id, entry]));

/** The catalogue entry of a template. Every stored theme has one (checked by tests). */
export function getWebsiteTemplate(id: WebsiteTheme): WebsiteTemplateDefinition {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Unknown website template: ${id}`);
  return found;
}

/** True when a business may choose this template now. Templates in use keep working even when not selectable. */
export function isSelectableWebsiteTemplate(id: string): boolean {
  return BY_ID.get(id as WebsiteTheme)?.isActive === true;
}

export interface WebsiteTemplateFilter {
  /** Undefined for every category. */
  category?: WebsiteTemplateCategory | undefined;
  search?: string | undefined;
}

/** Active templates matching a category and a search over name, description, features and category names. */
export function filterWebsiteTemplates(
  templates: readonly WebsiteTemplateDefinition[],
  { category, search }: WebsiteTemplateFilter,
): WebsiteTemplateDefinition[] {
  const words = (search ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return templates.filter((entry) => {
    if (!entry.isActive) return false;
    if (category && !entry.categories.includes(category)) return false;
    if (words.length === 0) return true;
    const text = [entry.name, entry.description, ...entry.features, ...entry.categories.map((c) => WEBSITE_TEMPLATE_CATEGORY_LABELS[c])]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * Sections switched on in a configuration that a template does not show. Their content stays saved and returns with a
 * template that shows them; the gallery warns about them before a switch.
 */
export function hiddenSectionsForTemplate(id: WebsiteTheme, sections: readonly WebsiteSectionConfig[]): WebsiteSection[] {
  const supported = new Set(getWebsiteTemplate(id).supportedSections);
  return sections.filter((entry) => entry.enabled && entry.section !== 'TESTIMONIALS' && !supported.has(entry.section)).map((entry) => entry.section);
}

/** Validates a catalogue entry (used by tests, and by anyone adding a template). */
export const websiteTemplateDefinitionSchema = z.strictObject({
  id: z.enum(WEBSITE_THEMES),
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().min(10).max(200),
  categories: z.array(z.enum(WEBSITE_TEMPLATE_CATEGORIES)).min(1),
  sports: z.array(z.enum(SPORTS)).min(1),
  previewImage: z.strictObject({
    desktop: z.string().regex(/^\/templates\/[a-z0-9-]+-desktop\.jpg$/),
    mobile: z.string().regex(/^\/templates\/[a-z0-9-]+-mobile\.jpg$/),
  }),
  supportedSections: z
    .array(z.enum(WEBSITE_SECTIONS))
    .min(1)
    .refine((sections) => sections.includes('HERO'), 'Every template shows the hero'),
  features: z.array(z.string().trim().min(3).max(60)).min(3).max(8),
  isActive: z.boolean(),
  isLegacy: z.boolean(),
});

// ── Choosing a template ────────────────────────────────────────

/**
 * Switches the draft to another template. Only the template changes: every piece of content, image and section setting
 * is kept. Strict, so nothing else (no tenant id) can ride along.
 */
export const applyWebsiteTemplateSchema = z.strictObject({
  template: z.enum(WEBSITE_THEMES).refine(isSelectableWebsiteTemplate, 'This template is not available'),
});

export type ApplyWebsiteTemplateInput = z.infer<typeof applyWebsiteTemplateSchema>;
