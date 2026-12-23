import { z } from 'zod';
import type { BusinessPermission, PlatformPermission } from './auth.js';
import type { BusinessStatus } from './businesses.js';
import type { AuditAction } from './platform.js';
import { IMAGE_CONTENT_TYPES, IMAGE_UPLOAD_POLICY, VIDEO_CONTENT_TYPES, VIDEO_UPLOAD_POLICY } from './media.js';
import type { UserRef } from './users.js';

/**
 * A business's public website. It belongs to the business (tenant), never to a user. Shared contracts only: the
 * stored model and the APIs come later.
 */

// ── Status ─────────────────────────────────────────────────────

/** SUSPENDED is set by the platform only; a business cannot publish or unpublish while it applies. */
export const WEBSITE_STATUSES = ['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'SUSPENDED'] as const;

export type WebsiteStatus = (typeof WEBSITE_STATUSES)[number];

export const WEBSITE_STATUS_LABELS: Record<WebsiteStatus, string> = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  UNPUBLISHED: 'Unpublished',
  SUSPENDED: 'Suspended',
};

// ── Permissions ────────────────────────────────────────────────

export const WEBSITE_BUSINESS_PERMISSIONS = ['website.view', 'website.manage', 'website.publish', 'website.reviews.manage'] as const satisfies readonly BusinessPermission[];

export const WEBSITE_PLATFORM_PERMISSIONS = [
  'platform.websites.view',
  'platform.websites.manage',
  'platform.websites.publish',
  'platform.websites.suspend',
  'platform.websites.transfer',
] as const satisfies readonly PlatformPermission[];

// ── Themes and templates ───────────────────────────────────────

/**
 * The original three themes. Websites created before the template gallery use them, and they keep rendering exactly
 * as before: a business is never moved to a new template without choosing one.
 */
export const LEGACY_WEBSITE_THEMES = ['MODERN_SPORTS', 'PREMIUM_SPORTS', 'CLASSIC_SPORTS'] as const;

/** The template gallery. Each has its own layout, not only its own colours (see `website-templates.ts`). */
export const WEBSITE_TEMPLATE_IDS = [
  'ARENA_PRO',
  'ELITE_CLUB',
  'CRICKET_ZONE',
  'PLAY_SPACE',
  'SPORTS_HUB',
  'URBAN_ARENA',
  'VICTORY_GROUND',
  'PRIME_SPORTS',
  'BOX_ARENA',
  'ACTIVE_CLUB',
] as const;

/**
 * Every design a website can use. Stored in the draft's `theme` field (the template id) and frozen into the published
 * snapshot. Identifiers are stable: never rename or remove one, or saved drafts and live websites stop parsing.
 */
export const WEBSITE_THEMES = [...LEGACY_WEBSITE_THEMES, ...WEBSITE_TEMPLATE_IDS] as const;

export type WebsiteTheme = (typeof WEBSITE_THEMES)[number];
export type LegacyWebsiteTheme = (typeof LEGACY_WEBSITE_THEMES)[number];
export type WebsiteTemplateId = (typeof WEBSITE_TEMPLATE_IDS)[number];

export const WEBSITE_THEME_LABELS: Record<WebsiteTheme, string> = {
  MODERN_SPORTS: 'Modern Sports',
  PREMIUM_SPORTS: 'Premium Sports',
  CLASSIC_SPORTS: 'Classic Sports',
  ARENA_PRO: 'Arena Pro',
  ELITE_CLUB: 'Elite Club',
  CRICKET_ZONE: 'Cricket Zone',
  PLAY_SPACE: 'Play Space',
  SPORTS_HUB: 'Sports Hub',
  URBAN_ARENA: 'Urban Arena',
  VICTORY_GROUND: 'Victory Ground',
  PRIME_SPORTS: 'Prime Sports',
  BOX_ARENA: 'Box Arena',
  ACTIVE_CLUB: 'Active Club',
};

const LEGACY_THEME_SET: ReadonlySet<string> = new Set(LEGACY_WEBSITE_THEMES);

export function isLegacyWebsiteTheme(theme: WebsiteTheme): theme is LegacyWebsiteTheme {
  return LEGACY_THEME_SET.has(theme);
}

/** What a new website starts with. Existing websites keep the design they have. */
export const DEFAULT_WEBSITE_THEME: WebsiteTheme = 'ARENA_PRO';

// ── Sections ───────────────────────────────────────────────────

export const WEBSITE_SECTIONS = [
  'HERO',
  'ABOUT',
  'FACILITIES',
  'GALLERY',
  'VIDEO_SHOWCASE',
  'VIDEO_GALLERY',
  'WHY_CHOOSE_US',
  'TESTIMONIALS',
  'REVIEWS',
  'CONTACT',
  'BOOK_NOW',
] as const;

export type WebsiteSection = (typeof WEBSITE_SECTIONS)[number];

export const WEBSITE_SECTION_LABELS: Record<WebsiteSection, string> = {
  HERO: 'Hero banner',
  ABOUT: 'About the business',
  FACILITIES: 'Facilities',
  GALLERY: 'Gallery',
  VIDEO_SHOWCASE: 'Video showcase',
  VIDEO_GALLERY: 'Video gallery',
  WHY_CHOOSE_US: 'Why choose us',
  TESTIMONIALS: 'Testimonials',
  REVIEWS: 'Customer reviews',
  CONTACT: 'Contact information',
  BOOK_NOW: 'Book your slot',
};

// ── Reserved slugs ─────────────────────────────────────────────

/**
 * Slugs a business may never take, so a website address cannot collide with an application route, an API path or a
 * future hostname (`<slug>.bookmybox.in`). One catalogue for every check.
 */
export const RESERVED_WEBSITE_SLUGS = [
  'about',
  'account',
  'admin',
  'api',
  'app',
  'assets',
  'billing',
  'book',
  'booking',
  'bookings',
  'business',
  'businesses',
  'calendar',
  'cdn',
  'contact',
  'customers',
  'dashboard',
  'docs',
  'facilities',
  'forgot-password',
  'help',
  'home',
  'login',
  'logout',
  'mail',
  'more',
  'payments',
  'platform',
  'preview',
  'pricing',
  'privacy',
  'profile',
  'public',
  'reports',
  'reset-password',
  'roles',
  'schedule',
  'settings',
  'signin',
  'signup',
  'site',
  'sites',
  'status',
  'support',
  'terms',
  'users',
  'website',
  'websites',
  'www',
] as const;

const RESERVED_SLUG_SET: ReadonlySet<string> = new Set(RESERVED_WEBSITE_SLUGS);

export function isReservedWebsiteSlug(slug: string): boolean {
  return RESERVED_SLUG_SET.has(slug.trim().toLowerCase());
}

export const WEBSITE_SLUG_MIN_LENGTH = 3;
export const WEBSITE_SLUG_MAX_LENGTH = 40;

/**
 * Lowercase letters, digits and single hyphens; starts and ends with a letter or digit. Safe as a URL segment and as
 * a DNS label.
 */
export const websiteSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(WEBSITE_SLUG_MIN_LENGTH, `Use at least ${WEBSITE_SLUG_MIN_LENGTH} characters`)
  .max(WEBSITE_SLUG_MAX_LENGTH, `Use at most ${WEBSITE_SLUG_MAX_LENGTH} characters`)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens')
  .refine((slug) => !isReservedWebsiteSlug(slug), 'This address is reserved. Choose another');

// ── Configuration ──────────────────────────────────────────────

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null);

/** An https URL only: no `javascript:`, `data:` or plain http links on a public page. */
const httpsUrlSchema = z
  .string()
  .trim()
  .max(500, 'Link is too long')
  // Shared code is framework-free (no DOM/Node `URL`), so check the shape: https, a host, no spaces or control chars.
  .regex(/^https:\/\/[^\s/?#]+\.[^\s/?#]+(?:[/?#]\S*)?$/i, 'Enter a link starting with https://');

const optionalUrl = z
  .union([z.literal('').transform(() => null), httpsUrlSchema])
  .nullable()
  .default(null);

/** `#rrggbb`. The colour palette is validated for contrast later; here only the format is. */
export const websiteColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1a73e8')
  .transform((value) => value.toLowerCase());

const phoneSchema = z
  .string()
  .trim()
  .max(20, 'Phone number is too long')
  .regex(/^\+?[0-9 ()-]{6,20}$/, 'Enter a valid phone number');

const optionalPhone = z
  .union([z.literal('').transform(() => null), phoneSchema])
  .nullable()
  .default(null);

const optionalEmail = z
  .union([z.literal('').transform(() => null), z.email('Enter a valid email address').max(254)])
  .nullable()
  .default(null);

/** A Cloudinary asset registered for the website (see Stage 2 models); referenced here by its record id. */
const mediaIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid media');

export const websiteSectionConfigSchema = z.strictObject({
  section: z.enum(WEBSITE_SECTIONS),
  enabled: z.boolean(),
});

export type WebsiteSectionConfig = z.infer<typeof websiteSectionConfigSchema>;

export const websiteHeroSchema = z.strictObject({
  heading: optionalText(120),
  description: optionalText(300),
  imageId: mediaIdSchema.nullable().default(null),
});

export const websiteContactSchema = z.strictObject({
  phone: optionalPhone,
  whatsapp: optionalPhone,
  email: optionalEmail,
  address: optionalText(300),
  mapUrl: optionalUrl,
  facebookUrl: optionalUrl,
  instagramUrl: optionalUrl,
  youtubeUrl: optionalUrl,
});

export const websiteFacilityDisplaySchema = z.strictObject({
  facilityId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid facility'),
  description: optionalText(300),
});

export const websiteSeoSchema = z.strictObject({
  title: optionalText(70),
  description: optionalText(160),
});

/** The customer reviews section's own text. Empty falls back to the default heading and no description. */
export const websiteReviewsSettingsSchema = z.strictObject({
  heading: optionalText(80),
  description: optionalText(200),
});

/** Most videos one website holds in its library, and most it lists in the Video Gallery (each costs storage and delivery). */
export const MAX_WEBSITE_VIDEOS = 12;
export const MAX_VIDEO_GALLERY_ITEMS = 12;

export const MAX_WEBSITE_FACILITIES = 50;
export const MAX_WHY_CHOOSE_US_ITEMS = 8;

/**
 * The two video sections: one featured video, and a list of videos in the business's order. Videos are chosen by media
 * id from the business's own uploaded videos. The headings and descriptions fall back to defaults when empty.
 */
export const websiteVideosSchema = z.strictObject({
  showcase: z
    .strictObject({
      heading: optionalText(80),
      description: optionalText(200),
      videoId: mediaIdSchema.nullable().default(null),
    })
    .default(() => ({ heading: null, description: null, videoId: null })),
  gallery: z
    .strictObject({
      heading: optionalText(80),
      description: optionalText(200),
      videoIds: z.array(mediaIdSchema).max(MAX_VIDEO_GALLERY_ITEMS).default([]),
    })
    .refine((gallery) => new Set(gallery.videoIds.map((id) => id.toLowerCase())).size === gallery.videoIds.length, {
      path: ['videoIds'],
      message: 'Each video can be listed only once',
    })
    .default(() => ({ heading: null, description: null, videoIds: [] })),
});

export type WebsiteVideosConfig = z.infer<typeof websiteVideosSchema>;

export const DEFAULT_VIDEO_SHOWCASE_HEADING = 'Watch us in action';
export const DEFAULT_VIDEO_GALLERY_HEADING = 'Videos';

export const websiteWhyChooseUsItemSchema = z.strictObject({
  title: z.string().trim().min(1, 'Title is required').max(60),
  description: optionalText(200),
});

/**
 * The editable website content (the draft, and the frozen copy that is published). Business name, facilities and
 * prices are read from their own records at render time, not copied here. Sections not listed fall back to the
 * defaults; each appears once, in the order given.
 */
export const websiteConfigSchema = z
  .strictObject({
    theme: z.enum(WEBSITE_THEMES).default(DEFAULT_WEBSITE_THEME),
    primaryColor: websiteColorSchema.nullable().default(null),
    secondaryColor: websiteColorSchema.nullable().default(null),
    tagline: optionalText(120),
    about: optionalText(2000),
    logoId: mediaIdSchema.nullable().default(null),
    faviconId: mediaIdSchema.nullable().default(null),
    hero: websiteHeroSchema.default(() => websiteHeroSchema.parse({})),
    contact: websiteContactSchema.default(() => websiteContactSchema.parse({})),
    /** Facilities shown publicly, in display order. Facilities not listed are hidden. */
    facilities: z.array(websiteFacilityDisplaySchema).max(MAX_WEBSITE_FACILITIES).default([]),
    whyChooseUs: z.array(websiteWhyChooseUsItemSchema).max(MAX_WHY_CHOOSE_US_ITEMS).default([]),
    sections: z.array(websiteSectionConfigSchema).max(WEBSITE_SECTIONS.length).default(() => defaultWebsiteSections()),
    seo: websiteSeoSchema.default(() => websiteSeoSchema.parse({})),
    reviews: websiteReviewsSettingsSchema.default(() => websiteReviewsSettingsSchema.parse({})),
    videos: websiteVideosSchema.default(() => websiteVideosSchema.parse({})),
    /** Where "Book Your Slot" leads. The button shows only when this is set. */
    bookingUrl: optionalUrl,
  })
  .refine((config) => new Set(config.sections.map((s) => s.section)).size === config.sections.length, {
    path: ['sections'],
    message: 'Each section can appear only once',
  })
  .refine((config) => new Set(config.facilities.map((f) => f.facilityId)).size === config.facilities.length, {
    path: ['facilities'],
    message: 'Each facility can be listed only once',
  });

export type WebsiteConfigInput = z.input<typeof websiteConfigSchema>;
export type WebsiteConfig = z.infer<typeof websiteConfigSchema>;

/** Sections that start off and that a business opts into, so no existing website gains a section it did not choose. */
const OPT_IN_SECTIONS: ReadonlySet<WebsiteSection> = new Set(['TESTIMONIALS', 'REVIEWS', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY']);

/**
 * Starting order and visibility for a new website. Testimonials start off: they need real testimonial data, which the
 * platform does not hold yet. Customer reviews start off too: a business opts in, so no existing website gains a
 * section it did not choose.
 */
export function defaultWebsiteSections(): WebsiteSectionConfig[] {
  return WEBSITE_SECTIONS.map((section) => ({ section, enabled: !OPT_IN_SECTIONS.has(section) }));
}

// ── Public DTO ─────────────────────────────────────────────────

export interface PublicWebsiteImage {
  url: string;
  alt: string;
  caption: string | null;
}

/**
 * A video as shown publicly: the Cloudinary address (the page derives the optimised file and poster from it), a title
 * and description. No public id, size or business id.
 */
export interface PublicWebsiteVideo {
  url: string;
  title: string;
  description: string | null;
  durationSeconds: number | null;
}

/** A facility as shown publicly. No identifier: the page needs none, and internal ids stay internal. */
export interface PublicWebsiteFacility {
  name: string;
  description: string | null;
}

export interface PublicWebsiteContact {
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  mapUrl: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  youtubeUrl: string | null;
}

/**
 * What the unauthenticated public API returns for a published website. Built only from the published snapshot and
 * public fields: never tenant or user ids, draft content, audit data or the business's settings.
 */
export interface PublicWebsiteDto {
  slug: string;
  businessName: string;
  theme: WebsiteTheme;
  primaryColor: string | null;
  secondaryColor: string | null;
  tagline: string | null;
  about: string | null;
  logo: PublicWebsiteImage | null;
  favicon: PublicWebsiteImage | null;
  hero: { heading: string | null; description: string | null; image: PublicWebsiteImage | null };
  contact: PublicWebsiteContact;
  facilities: PublicWebsiteFacility[];
  gallery: PublicWebsiteImage[];
  whyChooseUs: { title: string; description: string | null }[];
  /** Enabled sections only, in display order. */
  sections: WebsiteSection[];
  seo: { title: string | null; description: string | null };
  /** Text of the customer reviews section; the reviews themselves are fetched live (see website-reviews.ts). */
  reviews: { heading: string | null; description: string | null };
  /** The video sections: only videos the business selected, as published. */
  videos: {
    showcase: { heading: string | null; description: string | null; video: PublicWebsiteVideo | null };
    gallery: { heading: string | null; description: string | null; items: PublicWebsiteVideo[] };
  };
  /** Null hides the "Book Your Slot" button. */
  bookingUrl: string | null;
  publishedAt: string;
}

// ── Media ──────────────────────────────────────────────────────

/** What an uploaded file is used for (the media types are images, except VIDEO). Logo, favicon and hero are single images picked in the config; the gallery is a list. */
export const WEBSITE_MEDIA_TYPES = ['GALLERY', 'LOGO', 'FAVICON', 'HERO', 'VIDEO'] as const;

export type WebsiteMediaType = (typeof WEBSITE_MEDIA_TYPES)[number];

/** Cloudinary's resource type for a kind of media: videos are `video`, every image type is `image`. */
export const mediaResourceType = (type: WebsiteMediaType): 'image' | 'video' => (type === 'VIDEO' ? 'video' : 'image');

export const WEBSITE_IMAGE_FORMATS = IMAGE_UPLOAD_POLICY.formats;

export const MAX_WEBSITE_IMAGE_BYTES = IMAGE_UPLOAD_POLICY.maxBytes;
/** Most images (all image types) one website holds. Videos have their own limit, `MAX_WEBSITE_VIDEOS`. */
export const MAX_WEBSITE_MEDIA = 40;

const mediaTextSchema = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .transform((value) => (value === '' ? null : value));

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/, 'Invalid file fingerprint');

/**
 * `contentType` and `sizeBytes` only choose between storage policies that are all safe (see `imageIncomingTransformation`
 * in the API): a wrong value costs the uploader some extra stored bytes, never access to anything. Both are optional;
 * without them the image is only size-limited, never re-compressed.
 */
/** The most bytes a file of this media type may have, and the browser content types it may report. */
function uploadLimits(type: (typeof WEBSITE_MEDIA_TYPES)[number]): { maxBytes: number; contentTypes: readonly string[] } {
  return type === 'VIDEO'
    ? { maxBytes: VIDEO_UPLOAD_POLICY.maxBytes, contentTypes: VIDEO_CONTENT_TYPES }
    : { maxBytes: IMAGE_UPLOAD_POLICY.maxBytes, contentTypes: IMAGE_CONTENT_TYPES };
}

export const signWebsiteUploadSchema = z
  .strictObject({
    type: z.enum(WEBSITE_MEDIA_TYPES),
    contentType: z.enum([...IMAGE_CONTENT_TYPES, ...VIDEO_CONTENT_TYPES]).optional(),
    sizeBytes: z.number().int().min(1).max(VIDEO_UPLOAD_POLICY.maxBytes).optional(),
  })
  .superRefine((input, ctx) => {
    const { maxBytes, contentTypes } = uploadLimits(input.type);
    if (input.contentType !== undefined && !contentTypes.includes(input.contentType)) {
      ctx.addIssue({ code: 'custom', path: ['contentType'], message: input.type === 'VIDEO' ? 'Use an MP4 or WebM video' : 'Use a JPG, PNG, WebP or AVIF image' });
    }
    if (input.sizeBytes !== undefined && input.sizeBytes > maxBytes) {
      ctx.addIssue({ code: 'custom', path: ['sizeBytes'], message: `The file is too large (up to ${maxBytes / (1024 * 1024)} MB)` });
    }
  });

export type SignWebsiteUploadInput = z.infer<typeof signWebsiteUploadSchema>;

/**
 * Registers an image the browser has uploaded straight to Cloudinary. Only the public id is taken from the client;
 * everything else (URL, size, format) is read back from Cloudinary.
 */
export const registerWebsiteMediaSchema = z
  .strictObject({
  type: z.enum(WEBSITE_MEDIA_TYPES),
  publicId: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/, 'Invalid file'),
  altText: mediaTextSchema(150).nullable().default(null),
  caption: mediaTextSchema(200).nullable().default(null),
  /**
   * SHA-256 and size of the file the browser sent, kept only so the same file is not uploaded twice. The server never
   * sees the bytes of a direct upload, so this is a hint within the business's own library, not proof of content.
   */
  sourceSha256: sha256Schema.optional(),
  sourceBytes: z.number().int().min(1).max(VIDEO_UPLOAD_POLICY.maxBytes).optional(),
  })
  .refine((input) => input.sourceBytes === undefined || input.sourceBytes <= uploadLimits(input.type).maxBytes, {
    path: ['sourceBytes'],
    message: 'The file is too large',
  });

export type RegisterWebsiteMediaInput = z.infer<typeof registerWebsiteMediaSchema>;

/** Asks whether this business already has this exact file as a file of this type. */
export const checkWebsiteMediaDuplicateSchema = z
  .strictObject({
    type: z.enum(WEBSITE_MEDIA_TYPES),
    sha256: sha256Schema,
    bytes: z.number().int().min(1).max(VIDEO_UPLOAD_POLICY.maxBytes),
  })
  .refine((input) => input.bytes <= uploadLimits(input.type).maxBytes, { path: ['bytes'], message: 'The file is too large' });

export type CheckWebsiteMediaDuplicateInput = z.infer<typeof checkWebsiteMediaDuplicateSchema>;

/** New alt text and/or caption for one image. An empty string clears it. */
export const updateWebsiteMediaSchema = z
  .strictObject({ altText: mediaTextSchema(150).optional(), caption: mediaTextSchema(200).optional() })
  .refine((input) => input.altText !== undefined || input.caption !== undefined, 'Nothing to change');

export type UpdateWebsiteMediaInput = z.infer<typeof updateWebsiteMediaSchema>;

/** The complete gallery order: every gallery image id exactly once. */
export const reorderWebsiteMediaSchema = z.strictObject({
  ids: z
    .array(z.string().regex(/^[a-f\d]{24}$/i, 'Invalid media'))
    .max(MAX_WEBSITE_MEDIA)
    .refine((ids) => new Set(ids).size === ids.length, 'Each image can appear only once'),
});

export type ReorderWebsiteMediaInput = z.infer<typeof reorderWebsiteMediaSchema>;

export interface WebsiteMediaDto {
  id: string;
  type: WebsiteMediaType;
  url: string;
  altText: string | null;
  caption: string | null;
  displayOrder: number;
  width: number | null;
  height: number | null;
  bytes: number;
  format: string;
  /** Seconds; only videos have one. */
  durationSeconds: number | null;
  createdAt: string;
}

/** Everything the browser needs for one direct upload to Cloudinary. Never contains the API secret. */
export interface WebsiteUploadSignatureDto {
  uploadUrl: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  /**
   * Every other signed field (folder, allowed formats, tags, incoming transformation), to be sent exactly as given.
   * Cloudinary refuses the upload if any of them is changed or left out.
   */
  params: Record<string, string>;
  maxFileSizeBytes: number;
}

/** The business's existing image for a file it is about to upload again, or null. */
export interface WebsiteMediaDuplicateDto {
  duplicate: WebsiteMediaDto | null;
}

// ── Business website (admin) ───────────────────────────────────

/**
 * A change to the draft: the full configuration (a PUT replaces the draft) and, optionally, a new address. The
 * hostname and the published copy can never be set here, and a tenant id is not accepted.
 */
export const updateWebsiteSchema = z.strictObject({
  slug: websiteSlugSchema.optional(),
  config: websiteConfigSchema,
});

export type UpdateWebsiteInput = z.infer<typeof updateWebsiteSchema>;

export interface BusinessWebsiteDto {
  id: string;
  slug: string;
  hostname: string | null;
  status: WebsiteStatus;
  /** The draft: what the business edits. The published copy is never changed by an edit. */
  config: WebsiteConfig;
  publishedAt: string | null;
  /** False while Cloudinary credentials are missing on the server: the upload UI must stay disabled. */
  uploadsEnabled: boolean;
  publishedByName: string | null;
  unpublishedAt: string | null;
  /** True when the saved draft (or the gallery) differs from what is live. Always false before the first publish. */
  hasUnpublishedChanges: boolean;
  /** The template of the live (last published) version, or null before the first publish. */
  publishedTheme: WebsiteTheme | null;
  createdAt: string;
  updatedAt: string;
}

/** What a website with no video content publishes: both sections empty. Never filled with placeholders. */
export function emptyPublicVideos(): PublicWebsiteDto['videos'] {
  return {
    showcase: { heading: null, description: null, video: null },
    gallery: { heading: null, description: null, items: [] },
  };
}

// ── Public API ─────────────────────────────────────────────────

/** The only parameter of the public website endpoint. Same rules as a business's chosen address, reserved ones included. */
export const publicWebsiteParamsSchema = z.strictObject({ slug: websiteSlugSchema });

const publicImageSchema = z.strictObject({
  url: z.string().regex(/^https:\/\/res\.cloudinary\.com\//, 'Images are served from Cloudinary over https'),
  alt: z.string(),
  caption: z.string().nullable(),
});

const nullableText = z.string().nullable();

const publicVideoSchema = z.strictObject({
  url: z.string().regex(/^https:\/\/res\.cloudinary\.com\//, 'Videos are served from Cloudinary over https'),
  title: z.string(),
  description: z.string().nullable(),
  durationSeconds: z.number().nullable(),
});

/**
 * The exact shape of the public response. Strict: a field not listed here can never leave the server, so adding one
 * to the mapper without adding it here fails. The API validates every response against it.
 */
export const publicWebsiteSchema = z.strictObject({
  slug: z.string(),
  businessName: z.string(),
  theme: z.enum(WEBSITE_THEMES),
  primaryColor: nullableText,
  secondaryColor: nullableText,
  tagline: nullableText,
  about: nullableText,
  logo: publicImageSchema.nullable(),
  favicon: publicImageSchema.nullable(),
  hero: z.strictObject({ heading: nullableText, description: nullableText, image: publicImageSchema.nullable() }),
  contact: z.strictObject({
    phone: nullableText,
    whatsapp: nullableText,
    email: nullableText,
    address: nullableText,
    mapUrl: nullableText,
    facebookUrl: nullableText,
    instagramUrl: nullableText,
    youtubeUrl: nullableText,
  }),
  facilities: z.array(z.strictObject({ name: z.string(), description: nullableText })),
  gallery: z.array(publicImageSchema),
  whyChooseUs: z.array(z.strictObject({ title: z.string(), description: nullableText })),
  sections: z.array(z.enum(WEBSITE_SECTIONS)),
  seo: z.strictObject({ title: nullableText, description: nullableText }),
  // Snapshots published before reviews existed have no such field.
  reviews: z.strictObject({ heading: nullableText, description: nullableText }).default({ heading: null, description: null }),
  // Snapshots published before videos existed have no such field.
  videos: z
    .strictObject({
      showcase: z.strictObject({ heading: nullableText, description: nullableText, video: publicVideoSchema.nullable() }),
      gallery: z.strictObject({ heading: nullableText, description: nullableText, items: z.array(publicVideoSchema) }),
    })
    .default({ showcase: { heading: null, description: null, video: null }, gallery: { heading: null, description: null, items: [] } }),
  bookingUrl: nullableText,
  publishedAt: z.string(),
}) satisfies z.ZodType<PublicWebsiteDto>;

// ── Published snapshot ─────────────────────────────────────────

/**
 * What a publish freezes: everything the public page shows (the business name, facility names, image URLs, alt text
 * and captions included), so later edits to the draft, the business or its facilities never change a live website.
 * It is the public response without the two values known at serve time: the address and the publication date.
 */
export const publishedWebsiteContentSchema = publicWebsiteSchema.omit({ slug: true, publishedAt: true });

export type PublishedWebsiteContent = z.infer<typeof publishedWebsiteContentSchema>;

// ── Stored form ────────────────────────────────────────────────
//
// What is written to the database is not always what is parsed from it. Customer review settings are stored only once a
// business has used them (the section is on, or it has its own heading or description). A website that never did is
// stored exactly as before reviews existed, so the previous release still reads it. That is what keeps a rollback of the
// application from breaking every website that was merely saved in the meantime. Reading is unchanged: the schemas fill
// in the defaults. See docs/website-reviews.md ("Rolling back").

/** A configuration as stored: `reviews` and `videos` and their sections are left out while a business does not use them. */
export type StoredWebsiteConfig = Omit<WebsiteConfig, 'reviews' | 'videos'> & { reviews?: WebsiteConfig['reviews']; videos?: WebsiteConfig['videos'] };

/** A published snapshot's content as stored: `reviews` and `videos` are left out while unused. */
export type StoredPublishedWebsiteContent = Omit<PublishedWebsiteContent, 'reviews' | 'videos'> & {
  reviews?: PublishedWebsiteContent['reviews'];
  videos?: PublishedWebsiteContent['videos'];
};

/** True when a business has switched Customer reviews on, or given it a heading or description of its own. */
export function websiteUsesReviews(config: Pick<WebsiteConfig, 'sections' | 'reviews'>): boolean {
  return (
    config.reviews.heading !== null ||
    config.reviews.description !== null ||
    config.sections.some((entry) => entry.section === 'REVIEWS' && entry.enabled)
  );
}

/** True when a business has switched a video section on, or chosen, titled or described anything for one. */
export function websiteUsesVideos(config: Pick<WebsiteConfig, 'sections' | 'videos'>): boolean {
  const { showcase, gallery } = config.videos;
  return (
    showcase.heading !== null ||
    showcase.description !== null ||
    showcase.videoId !== null ||
    gallery.heading !== null ||
    gallery.description !== null ||
    gallery.videoIds.length > 0 ||
    config.sections.some((entry) => (entry.section === 'VIDEO_SHOWCASE' || entry.section === 'VIDEO_GALLERY') && entry.enabled)
  );
}

const isVideoSection = (section: WebsiteSection) => section === 'VIDEO_SHOWCASE' || section === 'VIDEO_GALLERY';

/** The draft (or the snapshot's source configuration) as it is written to the database. */
export function toStoredWebsiteConfig(config: WebsiteConfig): StoredWebsiteConfig {
  const reviews = websiteUsesReviews(config);
  const videos = websiteUsesVideos(config);
  if (reviews && videos) return config;
  const { reviews: reviewSettings, videos: videoSettings, ...rest } = config;
  return {
    ...rest,
    ...(reviews ? { reviews: reviewSettings } : {}),
    ...(videos ? { videos: videoSettings } : {}),
    sections: config.sections.filter((entry) => (reviews || entry.section !== 'REVIEWS') && (videos || !isVideoSection(entry.section))),
  };
}

/** The published snapshot's content as it is written to the database. */
export function toStoredPublishedContent(content: PublishedWebsiteContent): StoredPublishedWebsiteContent {
  const reviews = content.reviews.heading !== null || content.reviews.description !== null || content.sections.includes('REVIEWS');
  const { showcase, gallery } = content.videos;
  const videos =
    showcase.heading !== null ||
    showcase.description !== null ||
    showcase.video !== null ||
    gallery.heading !== null ||
    gallery.description !== null ||
    gallery.items.length > 0 ||
    content.sections.some(isVideoSection);
  if (reviews && videos) return content;
  const { reviews: reviewSettings, videos: videoContent, ...rest } = content;
  return { ...rest, ...(reviews ? { reviews: reviewSettings } : {}), ...(videos ? { videos: videoContent } : {}) };
}

/**
 * What every business must have before its website can be published. The API enforces it and answers with field-level
 * errors; the Business Admin shows the same list.
 */
export const WEBSITE_PUBLISH_REQUIREMENTS = [
  'A business name (from the business record)',
  'A valid, unreserved website address',
  'The "About" text',
  'At least one public contact method: phone, WhatsApp or email',
  'At least one section switched on',
  'Only your own uploaded images, active facilities and https links',
] as const;


// ── Platform administration ────────────────────────────────────

export const WEBSITE_HOSTNAME_MAX_LENGTH = 253;

const HOSTNAME_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/** A top-level domain: letters only, or an IDN in punycode. Excludes IP addresses, which end in digits. */
const HOSTNAME_TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/** True for a fully qualified hostname such as `www.sixers.in`: at least two labels, no scheme, port, path or wildcard. */
export function isValidWebsiteHostname(value: string): boolean {
  if (value.length === 0 || value.length > WEBSITE_HOSTNAME_MAX_LENGTH) return false;
  const labels = value.split('.');
  const tld = labels[labels.length - 1] ?? '';
  return labels.length >= 2 && labels.every((label) => HOSTNAME_LABEL.test(label)) && HOSTNAME_TLD.test(tld);
}

/**
 * A custom hostname for a business website, set by the platform only. Stored lowercase without a trailing dot.
 * Recording it changes no DNS: pointing the domain at the platform is a separate, manual step.
 */
export const websiteHostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => value.replace(/\.$/, ''))
  .refine(isValidWebsiteHostname, 'Enter a hostname like www.example.com, without https:// or a path');

/** Sets or (with null or an empty string) clears a website's hostname. */
export const updateWebsiteHostnameSchema = z.strictObject({
  hostname: z.union([z.literal('').transform(() => null), websiteHostnameSchema]).nullable(),
});

export type UpdateWebsiteHostnameInput = z.infer<typeof updateWebsiteHostnameSchema>;

export const WEBSITE_ACTION_REASON_MAX_LENGTH = 500;

/** Suspending needs a reason: it is shown to the platform team and kept in the audit history. */
export const suspendWebsiteSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(5, 'Explain why the website is being suspended (at least 5 characters)')
    .max(WEBSITE_ACTION_REASON_MAX_LENGTH, `Use at most ${WEBSITE_ACTION_REASON_MAX_LENGTH} characters`),
});

export type SuspendWebsiteInput = z.infer<typeof suspendWebsiteSchema>;

export const restoreWebsiteSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .max(WEBSITE_ACTION_REASON_MAX_LENGTH, `Use at most ${WEBSITE_ACTION_REASON_MAX_LENGTH} characters`)
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
});

export type RestoreWebsiteInput = z.infer<typeof restoreWebsiteSchema>;

export const PLATFORM_WEBSITES_MAX_PAGE_SIZE = 100;

const optionalSearch = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((value) => (value === '' ? undefined : value));

/** Search matches the business name, the website address or its hostname. */
export const listPlatformWebsitesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PLATFORM_WEBSITES_MAX_PAGE_SIZE).default(20),
  search: optionalSearch,
  status: z.enum(WEBSITE_STATUSES).optional(),
});

export type ListPlatformWebsitesQuery = z.infer<typeof listPlatformWebsitesQuerySchema>;

/**
 * A business website as the platform sees it: identity, status and publishing history. Not the draft content, and
 * nothing a business keeps private.
 */
export interface PlatformWebsiteDto {
  id: string;
  business: { id: string; name: string; status: BusinessStatus };
  slug: string;
  hostname: string | null;
  status: WebsiteStatus;
  /** True once a snapshot exists: the website can be republished or restored to live without the business. */
  hasPublishedSnapshot: boolean;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  publishedBy: UserRef | null;
  unpublishedAt: string | null;
  unpublishedBy: UserRef | null;
  suspendedAt: string | null;
  suspendedBy: UserRef | null;
  suspensionReason: string | null;
  /** The status a restore returns to. Null unless suspended. */
  statusBeforeSuspension: WebsiteStatus | null;
  createdAt: string;
  updatedAt: string;
}

/** The events the platform's website audit history shows. */
export const PLATFORM_WEBSITE_AUDIT_ACTIONS = [
  'website.published',
  'website.unpublished',
  'website.suspended',
  'website.restored',
  'website.hostname_changed',
  'business.ownership_transferred',
] as const satisfies readonly AuditAction[];

export type PlatformWebsiteAuditAction = (typeof PLATFORM_WEBSITE_AUDIT_ACTIONS)[number];

export const PLATFORM_WEBSITE_AUDIT_ACTION_LABELS: Record<PlatformWebsiteAuditAction, string> = {
  'website.published': 'Published',
  'website.unpublished': 'Unpublished',
  'website.suspended': 'Suspended',
  'website.restored': 'Restored',
  'website.hostname_changed': 'Hostname changed',
  'business.ownership_transferred': 'Ownership transferred',
};

export const listWebsiteAuditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PLATFORM_WEBSITES_MAX_PAGE_SIZE).default(20),
  action: z.enum(PLATFORM_WEBSITE_AUDIT_ACTIONS).optional(),
  businessId: z
    .string()
    .regex(/^[a-f\d]{24}$/i, 'Invalid business')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type ListWebsiteAuditQuery = z.infer<typeof listWebsiteAuditQuerySchema>;

/**
 * One website-related audit event. Built from an allow-list of fields: no IP addresses, user agents, draft content or
 * internal record ids beyond the business.
 */
export interface PlatformWebsiteAuditEntryDto {
  id: string;
  action: PlatformWebsiteAuditAction;
  actor: UserRef | null;
  business: { id: string; name: string } | null;
  /** Who acted: a Platform Admin, or a member of the business from its own admin. */
  source: 'platform' | 'business';
  fromStatus: WebsiteStatus | null;
  toStatus: WebsiteStatus | null;
  hostname: { from: string | null; to: string | null } | null;
  previousOwner: UserRef | null;
  newOwner: UserRef | null;
  reason: string | null;
  createdAt: string;
}

// ── Site hostnames ─────────────────────────────────────────────

/**
 * Business websites are served on subdomains of one platform root domain (e.g. `boundarybox.bookmybox.in` under
 * `bookmybox.in`), configured per deployment, never hardcoded. Only a single label directly under the root can be a
 * website: never the root itself, a reserved name (`www`, `api`, `admin`, `app` and the rest of
 * RESERVED_WEBSITE_SLUGS) or a deeper or external domain. `localhost` is accepted as a root for local development,
 * where browsers resolve `*.localhost` to this machine.
 */
export function isValidSiteRootDomain(root: string): boolean {
  return siteRootDomainProblem(root) === null;
}

/**
 * Hosting domains shared by every customer of the provider. The platform's own deployment is a name directly under
 * one of them (`bookmyboxcricket.vercel.app`), so using the shared domain as the root would make that name look like a
 * business website and hide the admin app; and a name under it cannot get subdomains of its own. Business hostnames
 * need a domain the platform owns.
 */
export const SHARED_HOSTING_DOMAINS = ['vercel.app'] as const;

/** Why a value cannot be the website root domain, or null if it can. */
export function siteRootDomainProblem(root: string): string | null {
  if (root === 'localhost') return null;
  if (!isValidWebsiteHostname(root)) return 'Use a bare domain such as bookmybox.in (no scheme, port or path), or localhost for local development';
  const shared = SHARED_HOSTING_DOMAINS.find((domain) => root === domain || root.endsWith(`.${domain}`));
  if (shared) {
    return `${shared} cannot be the website root domain: business subdomains need a domain you own. Leave it unset to use /sites/<slug> addresses`;
  }
  return null;
}

/**
 * The host a request was made to, lowercase, without port or trailing dot. Null for anything that is not a plain DNS
 * name (IP literals in brackets, junk). A comma-separated forwarded value uses its first entry.
 */
export function normalizeRequestHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const first = (raw.split(',')[0] ?? '').trim().toLowerCase();
  if (first.startsWith('[')) return null;
  const host = first.replace(/:\d+$/, '').replace(/\.$/, '');
  return /^[a-z0-9.-]{1,253}$/.test(host) ? host : null;
}

/** The website label of a site host (`boundarybox` for `boundarybox.bookmybox.in`), or null if it is not one. */
export function siteLabelFromHost(host: string, rootDomain: string): string | null {
  const suffix = `.${rootDomain}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  if (label.includes('.')) return null;
  const parsed = websiteSlugSchema.safeParse(label);
  return parsed.success && parsed.data === label ? label : null;
}

/**
 * Why a (format-valid, normalised) hostname cannot be assigned to a website, or null if it can. The API enforces it;
 * without a configured root domain no hostname can be assigned.
 */
export function websiteHostnameProblem(hostname: string, rootDomain: string | null): string | null {
  if (!rootDomain) return 'Website hostnames are not set up on this server yet.';
  const example = `boundarybox.${rootDomain}`;
  if (hostname === rootDomain) return 'The platform’s own domain cannot be assigned to a website.';
  if (!hostname.endsWith(`.${rootDomain}`)) return `Use a subdomain of ${rootDomain}, such as ${example}. Other domains are not supported yet.`;
  const label = hostname.slice(0, -(rootDomain.length + 1));
  if (label.includes('.')) return `Use a single name before .${rootDomain}, such as ${example}.`;
  if (isReservedWebsiteSlug(label)) return 'This name is reserved for the platform. Choose another.';
  const parsed = websiteSlugSchema.safeParse(label);
  if (!parsed.success) return `The name before .${rootDomain}: ${parsed.error.issues[0]?.message ?? 'is not valid'}.`;
  return null;
}
