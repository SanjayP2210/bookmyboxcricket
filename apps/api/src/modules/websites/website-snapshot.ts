import {
  publishedWebsiteContentSchema,
  type ApiErrorDetail,
  type PublishedWebsiteContent,
  type PublicWebsiteImage,
  type PublicWebsiteVideo,
  type WebsiteConfig,
  type WebsiteMediaType,
} from '@bookmyboxcricket/shared';
import { Types, type ClientSession } from 'mongoose';
import { Facility } from '../facilities/facilities.model.js';
import { WebsiteMedia, type WebsiteMediaRecord } from './website-media.model.js';
import { isCloudinaryUrl, isSafeHttpsUrl } from './website-urls.js';

export interface BuiltContent {
  content: PublishedWebsiteContent;
  /** Every image and video the content uses (logo, favicon, hero, gallery, chosen videos). */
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

/** A video's title is its alt text field; a video without one is called "Video" rather than left unnamed. */
const toVideo = (media: Media): PublicWebsiteVideo => ({
  url: media.secureUrl,
  title: media.altText ?? 'Video',
  description: media.caption,
  durationSeconds: media.durationSeconds ?? null,
});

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

  const videoIds = [...new Set([config.videos.showcase.videoId, ...config.videos.gallery.videoIds].flatMap((id) => (id ? [id.toLowerCase()] : [])))];

  const [singleMedia, galleryMedia, videoMedia, facilities] = await Promise.all([
    singleIds.length > 0 ? WebsiteMedia.find({ ...scope, _id: { $in: singleIds } }).session(session ?? null).lean() : [],
    WebsiteMedia.find({ ...scope, type: 'GALLERY' }).sort({ displayOrder: 1, createdAt: 1 }).session(session ?? null).lean(),
    videoIds.length > 0
      ? WebsiteMedia.find({ ...scope, type: 'VIDEO', _id: { $in: videoIds.map((id) => new Types.ObjectId(id)) } }).session(session ?? null).lean()
      : [],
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

  // Only videos the draft chooses, only while their section is on, and only inside this business's website (the query is
  // scoped to it): nothing else about a video, or any other video, reaches the public content.
  const videoById = new Map(videoMedia.map((media) => [media._id.toString(), media]));
  const resolveVideo = (path: string, id: string): PublicWebsiteVideo | null => {
    const media = videoById.get(id.toLowerCase());
    if (!media) {
      problems.push({ path, message: 'Choose one of your uploaded videos (the selected one is missing).' });
      return null;
    }
    if (!isCloudinaryUrl(media.secureUrl)) {
      problems.push({ path, message: 'This video is not a verified upload. Upload it again.' });
      return null;
    }
    return toVideo(media);
  };
  const enabledSections = new Set(config.sections.filter((entry) => entry.enabled).map((entry) => entry.section));
  const showcaseVideo =
    enabledSections.has('VIDEO_SHOWCASE') && config.videos.showcase.videoId
      ? resolveVideo('config.videos.showcase.videoId', config.videos.showcase.videoId)
      : null;
  const galleryVideos = enabledSections.has('VIDEO_GALLERY')
    ? config.videos.gallery.videoIds.flatMap((id, index) => {
        const video = resolveVideo(`config.videos.gallery.videoIds.${index}`, id);
        return video ? [video] : [];
      })
    : [];
  const publishedVideoIds = new Set(
    [
      ...(showcaseVideo && config.videos.showcase.videoId ? [config.videos.showcase.videoId] : []),
      ...(galleryVideos.length > 0 ? config.videos.gallery.videoIds : []),
    ].map((id) => id.toLowerCase()),
  );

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
    // A video section with nothing chosen shows nothing, so it is left out rather than published empty.
    .filter(
      (section) =>
        section !== 'TESTIMONIALS' &&
        (section !== 'BOOK_NOW' || hasBooking) &&
        (section !== 'VIDEO_SHOWCASE' || showcaseVideo !== null) &&
        (section !== 'VIDEO_GALLERY' || galleryVideos.length > 0),
    );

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
    videos: {
      showcase: { heading: config.videos.showcase.heading, description: config.videos.showcase.description, video: showcaseVideo },
      gallery: { heading: config.videos.gallery.heading, description: config.videos.gallery.description, items: galleryVideos },
    },
    bookingUrl: hasBooking ? config.bookingUrl : null,
  });

  const mediaIds = [
    ...new Set([config.logoId, config.faviconId, config.hero.imageId, ...galleryMediaIds, ...publishedVideoIds].flatMap((id) => (id ? [id.toLowerCase()] : []))),
  ];
  return { content, mediaIds, galleryMediaIds, problems };
}
