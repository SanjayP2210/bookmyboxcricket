/**
 * Cloudinary media: the upload policy, the folder layout and the delivery profiles, in one framework-free place so the
 * API (which signs uploads and verifies assets) and the web app (which builds delivery URLs) never disagree.
 *
 * Nothing here is a secret or a credential. Delivery URLs are built by string manipulation of a stored Cloudinary
 * address; the stored address and the public id are never changed.
 */

// ── Environments and folders ───────────────────────────────────

/**
 * Where an upload belongs. Derived on the server from trusted configuration only (never from a request), so a local or
 * preview deployment can never write into the production folders.
 */
export const MEDIA_ENVIRONMENTS = ['local', 'test', 'preview', 'production'] as const;

export type MediaEnvironment = (typeof MEDIA_ENVIRONMENTS)[number];

export function isMediaEnvironment(value: unknown): value is MediaEnvironment {
  return typeof value === 'string' && (MEDIA_ENVIRONMENTS as readonly string[]).includes(value);
}

/** The folder level that separates images from videos: `bookmybox/<environment>/<website>/<images|videos>`. */
export const MEDIA_FOLDER_KINDS = ['images', 'videos'] as const;

export type MediaFolderKind = (typeof MEDIA_FOLDER_KINDS)[number];

export const MEDIA_FOLDER_ROOT = 'bookmybox';

// ── Upload policy ──────────────────────────────────────────────

const MB = 1024 * 1024;

/**
 * Website images. 10 MB is the Cloudinary Free plan's per-image limit; a larger value would be accepted here and then
 * refused by Cloudinary. Images are also limited to `maxDimension` on either side before they are stored (an incoming
 * transformation that never enlarges), so a 12 MP phone photo is not kept at full size.
 */
export const IMAGE_UPLOAD_POLICY = {
  maxBytes: 10 * MB,
  formats: ['jpg', 'jpeg', 'png', 'webp', 'avif'],
  maxDimension: 2560,
  /** Logos and favicons never need more than this; they are only limited, never re-compressed. */
  maxBrandDimension: 1024,
  /**
   * JPEG photographs at or above this size are re-compressed on upload (`q_auto:good`). Smaller files are already
   * lean and re-encoding them can only lose quality, so they keep their bytes.
   */
  lossyMinBytes: 400 * 1024,
} as const;

/** Website videos (the foundation for a later video feature; no video media type exists yet). */
export const VIDEO_UPLOAD_POLICY = {
  maxBytes: 100 * MB,
  maxDurationSeconds: 5 * 60,
  formats: ['mp4', 'webm'],
  maxWidth: 1920,
  maxHeight: 1080,
} as const;

/** Browser content types a website image may have. Used only to choose a storage policy; Cloudinary checks the bytes. */
export const IMAGE_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;

export type ImageContentType = (typeof IMAGE_CONTENT_TYPES)[number];

/** Browser content types a website video may have. Used only to choose a storage policy; Cloudinary checks the bytes. */
export const VIDEO_CONTENT_TYPES = ['video/mp4', 'video/webm'] as const;

export type VideoContentType = (typeof VIDEO_CONTENT_TYPES)[number];

// ── Delivery profiles (images) ─────────────────────────────────

/**
 * The only widths an image is ever requested at. A small fixed ladder means each image has at most a handful of
 * derived versions on Cloudinary's CDN instead of one per call site.
 */
export const IMAGE_WIDTH_RUNGS = [160, 320, 480, 800, 1280, 1920] as const;

export const IMAGE_PROFILE_NAMES = ['thumbnail', 'card', 'content', 'hero'] as const;

export type ImageProfileName = (typeof IMAGE_PROFILE_NAMES)[number];

interface ImageProfile {
  /** Widths offered in `srcset`, ascending. Always a subset of `IMAGE_WIDTH_RUNGS`. */
  widths: readonly number[];
  /** Cloudinary quality: small logos and thumbnails get `best`, everything else the perceptual `auto`. */
  quality: 'auto' | 'auto:best';
  /** The widest CSS size this profile is meant for (used to pick a profile for a display width). */
  maxDisplayWidth: number;
}

export const IMAGE_PROFILES: Record<ImageProfileName, ImageProfile> = {
  thumbnail: { widths: [160, 320, 480], quality: 'auto:best', maxDisplayWidth: 200 },
  card: { widths: [320, 480, 800], quality: 'auto', maxDisplayWidth: 520 },
  content: { widths: [480, 800, 1280], quality: 'auto', maxDisplayWidth: 1000 },
  hero: { widths: [800, 1280, 1920], quality: 'auto', maxDisplayWidth: Number.POSITIVE_INFINITY },
};

/** The profile for an image shown at most `maxDisplayWidth` CSS pixels wide. */
export function imageProfileForWidth(maxDisplayWidth: number): ImageProfileName {
  for (const name of IMAGE_PROFILE_NAMES) {
    if (maxDisplayWidth <= IMAGE_PROFILES[name].maxDisplayWidth) return name;
  }
  return 'hero';
}

/** `https://res.cloudinary.com/<cloud>/<resource>/upload/<rest>`: a plain delivery URL of an uploaded asset. */
const IMAGE_UPLOAD_URL = /^(https:\/\/res\.cloudinary\.com\/[^/?#]+\/image\/upload\/)([^?#]+)$/;
const VIDEO_UPLOAD_URL = /^(https:\/\/res\.cloudinary\.com\/[^/?#]+\/video\/upload\/)([^?#]+)$/;
/** A transformation segment such as `w_800,h_600` or `f_auto`: short option names joined by commas. */
const TRANSFORMATION = /^[a-z]{1,3}_[^/,]+(?:,[a-z]{1,3}_[^/,]+)*$/;

/** The part after `/upload/`, or null when the URL is not a plain upload URL or already carries a transformation. */
function untransformedPath(url: string, pattern: RegExp): { prefix: string; rest: string } | null {
  const match = pattern.exec(url);
  const prefix = match?.[1];
  const rest = match?.[2];
  if (!prefix || !rest) return null;
  const [firstSegment = ''] = rest.split('/');
  if (TRANSFORMATION.test(firstSegment)) return null;
  return { prefix, rest };
}

/** One delivery URL of an image at a given width: automatic format, quality of the profile, never enlarged. */
export function imageDeliveryUrl(url: string, profile: ImageProfileName, width: number): string {
  const parts = untransformedPath(url, IMAGE_UPLOAD_URL);
  if (!parts) return url;
  return `${parts.prefix}f_auto,q_${IMAGE_PROFILES[profile].quality},c_limit,w_${width}/${parts.rest}`;
}

export interface ResponsiveImage {
  /** The fallback `src`: the largest width of the profile that the display size can use. */
  src: string;
  /** Null when the URL is not a plain Cloudinary upload (it is then used as it is). */
  srcSet: string | null;
  sizes: string | null;
}

/**
 * Delivery attributes for an image shown at most `maxDisplayWidth` CSS pixels wide: the profile's widths as a `srcset`
 * and a `sizes` that lets the browser pick. A URL that is not a plain Cloudinary upload, or that already carries a
 * transformation (so is already optimised), is returned as it is with no `srcset`.
 */
export function responsiveImage(url: string, maxDisplayWidth: number, profileOverride?: ImageProfileName): ResponsiveImage {
  const name = profileOverride ?? imageProfileForWidth(maxDisplayWidth);
  const profile = IMAGE_PROFILES[name];
  if (!untransformedPath(url, IMAGE_UPLOAD_URL)) return { src: url, srcSet: null, sizes: null };
  const widths = profile.widths;
  // The fallback is the smallest rung that covers twice the display width (sharp screens), else the largest.
  const fallback = widths.find((width) => width >= maxDisplayWidth * 2) ?? widths[widths.length - 1] ?? 800;
  return {
    src: imageDeliveryUrl(url, name, fallback),
    srcSet: widths.map((width) => `${imageDeliveryUrl(url, name, width)} ${width}w`).join(', '),
    sizes: `(min-width: ${maxDisplayWidth}px) ${maxDisplayWidth}px, 100vw`,
  };
}

// ── Delivery profiles (videos) ─────────────────────────────────

export const VIDEO_PROFILE_NAMES = ['standard', 'high-quality'] as const;

export type VideoProfileName = (typeof VIDEO_PROFILE_NAMES)[number];

/**
 * `f_auto:video` lets Cloudinary choose the container and codec the browser supports. Both profiles limit the size
 * without enlarging; neither changes the stored original.
 */
export const VIDEO_PROFILES: Record<VideoProfileName, { transformation: string }> = {
  standard: { transformation: 'f_auto:video,q_auto,c_limit,w_1280' },
  'high-quality': { transformation: 'f_auto:video,q_auto:best,c_limit,w_1920' },
};

/** The poster is a still of the video, requested at one of the image widths. */
export const VIDEO_POSTER_DEFAULTS = { aspectRatio: '16:9', startOffsetSeconds: 1, width: 800 } as const;

/**
 * A video delivery URL for a profile, or the URL unchanged when it is not a plain Cloudinary video upload. The file
 * extension is dropped: with an explicit `.mp4` or `.webm` Cloudinary delivers exactly that format, whereas `f_auto:video`
 * on the bare public id lets it choose the container and codec the browser supports (documented for video: "f_auto:video
 * works without an extension"). The player falls back to the stored address if the derived one cannot be played.
 */
export function videoDeliveryUrl(url: string, profile: VideoProfileName = 'standard'): string {
  const parts = untransformedPath(url, VIDEO_UPLOAD_URL);
  if (!parts) return url;
  return `${parts.prefix}${VIDEO_PROFILES[profile].transformation}/${parts.rest.replace(/\.[A-Za-z0-9]{2,5}$/, '')}`;
}

/**
 * A poster still for a video, derived from the video's own address (no separate stored asset): a frame at
 * `startOffsetSeconds`, cropped to a fixed aspect ratio so every card is the same shape, as a compressed JPEG (the
 * explicit `.jpg` selects an image; `f_auto` is left out because it would conflict with it).
 * Returns null when the URL is not a plain Cloudinary video upload.
 */
export function videoPosterUrl(
  url: string,
  options: { width?: number; aspectRatio?: string; startOffsetSeconds?: number } = {},
): string | null {
  const parts = untransformedPath(url, VIDEO_UPLOAD_URL);
  if (!parts) return null;
  const width = options.width ?? VIDEO_POSTER_DEFAULTS.width;
  const ratio = options.aspectRatio ?? VIDEO_POSTER_DEFAULTS.aspectRatio;
  const offset = options.startOffsetSeconds ?? VIDEO_POSTER_DEFAULTS.startOffsetSeconds;
  const withoutExtension = parts.rest.replace(/\.[A-Za-z0-9]{2,5}$/, '');
  return `${parts.prefix}so_${offset},q_auto,c_fill,ar_${ratio},w_${width}/${withoutExtension}.jpg`;
}
