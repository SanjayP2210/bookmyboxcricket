import {
  publishedWebsiteContentSchema,
  type ApiErrorDetail,
  type PublishedWebsiteContent,
  type PublicWebsiteImage,
  type WebsiteConfig,
  type WebsiteMediaType,
} from '@bookmyboxcricket/shared';
import { Types, type ClientSession } from 'mongoose';
import { Facility } from '../facilities/facilities.model.js';
import { WebsiteMedia, type WebsiteMediaRecord } from './website-media.model.js';
import { isCloudinaryUrl, isSafeHttpsUrl } from './website-urls.js';

export interface BuiltContent {
  content: PublishedWebsiteContent;
  /** Every image the content uses (logo, favicon, hero, gallery). */
  mediaIds: string[];
  galleryMediaIds: string[];
  /** What stops this content from being published. Empty means it can be. A preview ignores them. */
  problems: ApiErrorDetail[];
}

interface BuildInput {
  tenantId: Types.ObjectId;
  websiteId: Types.ObjectId;
  businessName: string;
  config: WebsiteConfig;
  session?: ClientSession | undefined;
}

type Media = WebsiteMediaRecord & { _id: Types.ObjectId };

const toImage = (media: Media): PublicWebsiteImage => ({ url: media.secureUrl, alt: media.altText ?? '', caption: media.caption });

/**
 * Turns a draft configuration into exactly what the public page shows, resolving images and facilities from the
 * business's own records (always with the tenant). Used to freeze a snapshot when publishing, and unchanged to build
 * a preview of the draft, so a preview shows what publishing would publish. Anything invalid is left out of the
 * content and reported in `problems`.
 */
export async function buildWebsiteContent({ tenantId, websiteId, businessName, config, session }: BuildInput): Promise<BuiltContent> {
  const problems: ApiErrorDetail[] = [];
  const scope = { tenantId, businessWebsiteId: websiteId, archivedAt: null };

  const singles: { path: string; id: string | null; type: WebsiteMediaType }[] = [
    { path: 'config.logoId', id: config.logoId, type: 'LOGO' },
    { path: 'config.faviconId', id: config.faviconId, type: 'FAVICON' },
    { path: 'config.hero.imageId', id: config.hero.imageId, type: 'HERO' },
  ];
  const singleIds = singles.flatMap((single) => (single.id ? [new Types.ObjectId(single.id)] : []));

  const [singleMedia, galleryMedia, facilities] = await Promise.all([
    singleIds.length > 0 ? WebsiteMedia.find({ ...scope, _id: { $in: singleIds } }).session(session ?? null).lean() : [],
    WebsiteMedia.find({ ...scope, type: 'GALLERY' }).sort({ displayOrder: 1, createdAt: 1 }).session(session ?? null).lean(),
    config.facilities.length > 0
      ? Facility.find({ tenantId, _id: { $in: config.facilities.map((entry) => new Types.ObjectId(entry.facilityId)) } })
          .select('name status')
          .session(session ?? null)
          .lean()
      : [],
  ]);

  const byId = new Map(singleMedia.map((media) => [media._id.toString(), media]));
  const single = (path: string, id: string | null, type: WebsiteMediaType): PublicWebsiteImage | null => {
    if (!id) return null;
    const media = byId.get(id.toLowerCase());
    if (!media || media.type !== type) {
      problems.push({ path, message: `Choose one of your uploaded ${type.toLowerCase()} images (the selected one is missing or the wrong kind).` });
      return null;
    }
    if (!isCloudinaryUrl(media.secureUrl)) {
      problems.push({ path, message: 'This image is not a verified upload. Upload it again.' });
      return null;
    }
    return toImage(media);
  };
  const logo = single('config.logoId', config.logoId, 'LOGO');
  const favicon = single('config.faviconId', config.faviconId, 'FAVICON');
  const heroImage = single('config.hero.imageId', config.hero.imageId, 'HERO');

  const gallery: PublicWebsiteImage[] = [];
  const galleryMediaIds: string[] = [];
  for (const media of galleryMedia) {
    if (!isCloudinaryUrl(media.secureUrl)) {
      problems.push({ path: 'gallery', message: 'A gallery image is not a verified upload. Delete it and upload it again.' });
      continue;
    }
    gallery.push(toImage(media));
    galleryMediaIds.push(media._id.toString());
  }

  const facilityById = new Map(facilities.map((facility) => [facility._id.toString(), facility]));
  const publicFacilities: PublishedWebsiteContent['facilities'] = [];
  config.facilities.forEach((entry, index) => {
    const path = `config.facilities.${index}`;
    const facility = facilityById.get(entry.facilityId.toLowerCase());
    if (!facility) problems.push({ path, message: 'This facility was not found.' });
    else if (facility.status !== 'active') problems.push({ path, message: `${facility.name} is inactive. Hide it or make it active.` });
    else publicFacilities.push({ name: facility.name, description: entry.description });
  });

  for (const [path, value] of [
    ['config.bookingUrl', config.bookingUrl],
    ['config.contact.mapUrl', config.contact.mapUrl],
    ['config.contact.facebookUrl', config.contact.facebookUrl],
    ['config.contact.instagramUrl', config.contact.instagramUrl],
    ['config.contact.youtubeUrl', config.contact.youtubeUrl],
  ] as const) {
    if (value !== null && !isSafeHttpsUrl(value)) problems.push({ path, message: 'Enter a valid https:// link' });
  }

  const hasBooking = config.bookingUrl !== null && isSafeHttpsUrl(config.bookingUrl);
  const sections = config.sections
    .filter((entry) => entry.enabled)
    .map((entry) => entry.section)
    // Testimonials need real data, which does not exist; Book Your Slot needs a valid https link.
    .filter((section) => section !== 'TESTIMONIALS' && (section !== 'BOOK_NOW' || hasBooking));

  const content = publishedWebsiteContentSchema.parse({
    businessName,
    theme: config.theme,
    primaryColor: config.primaryColor,
    secondaryColor: config.secondaryColor,
    tagline: config.tagline,
    about: config.about,
    logo,
    favicon,
    hero: { heading: config.hero.heading, description: config.hero.description, image: heroImage },
    contact: { ...config.contact },
    facilities: publicFacilities,
    gallery,
    whyChooseUs: config.whyChooseUs.map((item) => ({ title: item.title, description: item.description })),
    sections,
    seo: { title: config.seo.title, description: config.seo.description },
    reviews: { heading: config.reviews.heading, description: config.reviews.description },
    bookingUrl: hasBooking ? config.bookingUrl : null,
  });

  const mediaIds = [...new Set([config.logoId, config.faviconId, config.hero.imageId, ...galleryMediaIds].flatMap((id) => (id ? [id.toLowerCase()] : [])))];
  return { content, mediaIds, galleryMediaIds, problems };
}
