import { emptyPublicVideos, type PublicWebsiteDto, type PublicWebsiteImage } from '@bookmyboxcricket/shared';
import type { SampleKey } from './types';

/**
 * Placeholder content for previews only. It fills what a business has not written yet so a template can be judged
 * as a whole, is always marked as sample on the page, and is never sent to the API, saved or published.
 */

const SAMPLE_IMAGE_FILES = ['floodlit-box', 'turf-pitch', 'practice-nets', 'indoor-court', 'stands', 'ball-bat'] as const;

/** Bundled illustrations (same origin, no stock photos). */
export const SAMPLE_IMAGES: PublicWebsiteImage[] = SAMPLE_IMAGE_FILES.map((file) => ({
  url: `/templates/samples/${file}.svg`,
  alt: 'Sample illustration (your photo goes here)',
  caption: null,
}));

const SAMPLE_GALLERY: PublicWebsiteImage[] = SAMPLE_IMAGES.map((image, index) => ({
  ...image,
  caption: ['Your floodlit box', 'Your pitch', 'Your practice nets', 'Your indoor court', 'Your stands', 'Your kit'][index] ?? null,
}));

const SAMPLE_ABOUT =
  'This is where your story goes. Tell players who you are, what makes your ground special and why they will love playing here. Your own text replaces this sample.';

const SAMPLE_FACILITIES: PublicWebsiteDto['facilities'] = [
  { name: 'Your main box', description: 'Describe the turf, size and lights of your first facility.' },
  { name: 'Your second box', description: 'Each facility you show appears here with its own description.' },
  { name: 'Your practice nets', description: 'Add as many facilities as you have.' },
];

const SAMPLE_WHY: PublicWebsiteDto['whyChooseUs'] = [
  { title: 'Your first reason', description: 'For example: floodlights for night games.' },
  { title: 'Your second reason', description: 'For example: easy parking.' },
  { title: 'Your third reason', description: 'For example: changing rooms.' },
  { title: 'Your fourth reason', description: 'For example: drinks and snacks.' },
];

const SAMPLE_CONTACT: PublicWebsiteDto['contact'] = {
  phone: 'Your phone number',
  whatsapp: null,
  email: 'Your email address',
  address: 'Your address',
  mapUrl: null,
  facebookUrl: null,
  instagramUrl: null,
  youtubeUrl: null,
};

const hasContact = (contact: PublicWebsiteDto['contact']) => Object.values(contact).some((value) => value !== null);

/**
 * The business's own content with sample placeholders where something is missing. Only sections the business has
 * switched on are filled: a section it turned off stays off. Returns which parts are samples, so the page can mark them.
 */
export function withSampleContent(site: PublicWebsiteDto): { site: PublicWebsiteDto; sample: Set<SampleKey> } {
  const sample = new Set<SampleKey>();
  const on = new Set(site.sections);
  const next: PublicWebsiteDto = { ...site, hero: { ...site.hero }, contact: { ...site.contact } };

  if (on.has('HERO')) {
    if (!site.tagline) {
      next.tagline = 'Your tagline goes here';
      sample.add('tagline');
    }
    if (!site.hero.image) {
      next.hero.image = SAMPLE_IMAGES[0] ?? null;
      sample.add('heroImage');
    }
  }
  if (on.has('ABOUT') && !site.about) {
    next.about = SAMPLE_ABOUT;
    sample.add('about');
  }
  if (on.has('FACILITIES') && site.facilities.length === 0) {
    next.facilities = SAMPLE_FACILITIES;
    sample.add('facilities');
  }
  if (on.has('GALLERY') && site.gallery.length === 0) {
    next.gallery = SAMPLE_GALLERY;
    sample.add('gallery');
  }
  if (on.has('WHY_CHOOSE_US') && site.whyChooseUs.length === 0) {
    next.whyChooseUs = SAMPLE_WHY;
    sample.add('whyChooseUs');
  }
  if (on.has('CONTACT') && !hasContact(site.contact)) {
    next.contact = SAMPLE_CONTACT;
    sample.add('contact');
  }
  return { site: next, sample };
}

/**
 * A complete sample website, for template screenshots and the developer showcase. Its name says it is not a real
 * business, and its booking link points at the reserved example domain.
 */
export function sampleWebsite(overrides: Partial<PublicWebsiteDto> = {}): PublicWebsiteDto {
  return {
    slug: 'your-arena',
    businessName: 'Your Arena',
    theme: 'ARENA_PRO',
    primaryColor: null,
    secondaryColor: null,
    tagline: 'Box cricket, day and night',
    about: SAMPLE_ABOUT,
    logo: null,
    favicon: null,
    hero: { heading: 'Your Arena', description: 'Floodlit boxes, practice nets and a place to play with friends. Book online in seconds.', image: SAMPLE_IMAGES[0] ?? null },
    contact: { ...SAMPLE_CONTACT, phone: '+91 00000 00000', whatsapp: null, email: 'hello@example.com', address: 'Your street, Your city' },
    facilities: SAMPLE_FACILITIES,
    gallery: SAMPLE_GALLERY,
    whyChooseUs: SAMPLE_WHY,
    sections: ['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'WHY_CHOOSE_US', 'REVIEWS', 'CONTACT', 'BOOK_NOW'],
    seo: { title: null, description: null },
    reviews: { heading: null, description: null },
    // Never sample videos: a placeholder video would be a fabricated claim, so the video sections stay out of previews.
    videos: emptyPublicVideos(),
    bookingUrl: 'https://example.com/book',
    publishedAt: '2030-01-01T00:00:00.000Z',
    ...overrides,
  };
}
