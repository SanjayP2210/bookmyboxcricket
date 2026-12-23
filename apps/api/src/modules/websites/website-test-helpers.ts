import type { BusinessWebsiteDto, FacilityDto, WebsiteMediaType } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import { createTestBusiness, expectData, signedInBusinessUser, type TestAgent } from '../../test/helpers.js';
import { WebsiteMedia } from './website-media.model.js';

let counter = 0;
export const nextEmail = (prefix: string) => `${prefix}${(counter += 1)}@example.com`;

/** An image record of a website, as if uploaded and verified. */
export async function seedMedia(
  tenantId: Types.ObjectId,
  websiteId: string,
  type: WebsiteMediaType = 'GALLERY',
  displayOrder = 0,
  label = `seed-${(counter += 1)}`,
) {
  return WebsiteMedia.create({
    tenantId,
    businessWebsiteId: websiteId,
    type,
    cloudinaryPublicId: `pub-${label}-${(counter += 1)}`,
    secureUrl: `https://res.cloudinary.com/demo-cloud/image/upload/${label}.png`,
    format: 'png',
    bytes: 1234,
    width: 800,
    height: 600,
    altText: `${label} alt`,
    caption: `${label} caption`,
    displayOrder,
  });
}

/**
 * A business whose draft is complete enough to publish: an owner, an active and an inactive facility, a logo, a hero
 * image and two gallery images, and a draft that uses them. Nothing is published yet.
 */
export async function setupPublishable(baseUrl: () => string, name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  const { agent, user } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', nextEmail('owner'));
  const active = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const inactive = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box B', sport: 'box_cricket' }));
  expectData(await agent.request('PATCH', `/facilities/${inactive.id}/status`, { status: 'inactive' }));

  const website = expectData(await agent.request<BusinessWebsiteDto>('GET', '/business/website'));
  const logo = await seedMedia(business._id, website.id, 'LOGO', 0, 'logo');
  const hero = await seedMedia(business._id, website.id, 'HERO', 0, 'hero');
  const g1 = await seedMedia(business._id, website.id, 'GALLERY', 0, 'g1');
  const g2 = await seedMedia(business._id, website.id, 'GALLERY', 1, 'g2');

  const config = {
    theme: 'PREMIUM_SPORTS',
    primaryColor: '#112233',
    tagline: 'Published tagline',
    about: 'Published about',
    logoId: logo.id,
    hero: { heading: 'Welcome', description: 'Play here', imageId: hero.id },
    contact: { phone: '+91 98765 43210', email: 'hello@sixers.example.com', mapUrl: 'https://maps.example.com/s' },
    facilities: [{ facilityId: active.id, description: 'Turf pitch' }],
    whyChooseUs: [{ title: 'Floodlights', description: null }],
    sections: [
      { section: 'GALLERY', enabled: true },
      { section: 'HERO', enabled: true },
      { section: 'ABOUT', enabled: false },
      { section: 'FACILITIES', enabled: true },
      { section: 'TESTIMONIALS', enabled: true },
      { section: 'BOOK_NOW', enabled: true },
    ],
    seo: { title: 'Sixers Arena | Box cricket', description: 'Book a box' },
    bookingUrl: 'https://book.example.com/sixers',
  };
  expectData(await agent.request<BusinessWebsiteDto>('PUT', '/business/website', { config }));
  return { business, agent: agent as TestAgent, user, website, active, inactive, logo, hero, g1, g2, config };
}

/** A video record of a website, as if uploaded and verified. */
export async function seedVideo(tenantId: Types.ObjectId, websiteId: string, label = `video-${(counter += 1)}`, overrides: { altText?: string | null; caption?: string | null } = {}) {
  return WebsiteMedia.create({
    tenantId,
    businessWebsiteId: websiteId,
    type: 'VIDEO',
    cloudinaryPublicId: `bookmybox/test/vid/videos/${label}-${(counter += 1)}`,
    secureUrl: `https://res.cloudinary.com/demo-cloud/video/upload/v1/bookmybox/test/vid/videos/${label}.mp4`,
    format: 'mp4',
    bytes: 5_000_000,
    width: 1280,
    height: 720,
    durationSeconds: 42,
    altText: overrides.altText === undefined ? `${label} title` : overrides.altText,
    caption: overrides.caption === undefined ? `${label} description` : overrides.caption,
    displayOrder: 0,
  });
}
