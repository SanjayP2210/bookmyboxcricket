import {
  IMAGE_UPLOAD_POLICY,
  VIDEO_UPLOAD_POLICY,
  type ImageContentType,
  type MediaEnvironment,
  type WebsiteMediaType,
} from '@bookmyboxcricket/shared';
import {
  folderUploadParams,
  type CloudinaryAsset,
  type CloudinaryFolderMode,
  type UploadSpec,
} from './cloudinary.client.js';
import { getWebsiteMediaFolder, tenantMediaTag } from './media-folders.js';

/**
 * What is stored, and what is refused. Everything here is a pure function of server-side facts (the media type, the
 * environment, the website) plus two hints from the browser that can only pick between equally safe policies.
 *
 * Storage versus delivery: only an *incoming* transformation (applied before Cloudinary stores the asset) reduces
 * stored bytes. Delivery transformations (`f_auto`, `q_auto`, widths) shrink what visitors download but leave the
 * stored original as it is. So images get a conservative incoming transformation here, and delivery is handled by the
 * profiles in `packages/shared/src/media.ts`.
 */

export interface ImageUploadHints {
  mediaType: WebsiteMediaType;
  contentType?: ImageContentType | undefined;
  sizeBytes?: number | undefined;
}

/**
 * The incoming transformation for an image, or the reason it is left as it is.
 *
 * - Every image: limited to 2560 px on either side (logos and favicons to 1024 px) with `c_limit`, which never enlarges.
 *   Orientation is applied by Cloudinary by default (`a_ignore` is not used), so rotated phone photos are stored upright.
 * - JPEG photographs (gallery and hero) of at least 400 KB: also `q_auto:good`, Cloudinary's perceptual compression.
 * - Never re-compressed: PNG (may be transparent, a logo or text; `q_auto` behaviour on PNG is not documented, so it is
 *   not risked), WebP and AVIF (already web codecs; re-encoding adds loss for little gain), logos and favicons (they must
 *   stay crisp), small JPEGs (already lean), and any upload whose type is not known.
 * - Not used: `f_auto` (Cloudinary advises against it in incoming transformations) and `fl_force_strip`/`fl_strip_profile`
 *   (could shift colours of wide-gamut photos; metadata is stripped from every delivered derivative anyway).
 */
export function imageIncomingTransformation({ mediaType, contentType, sizeBytes }: ImageUploadHints): string {
  const brand = mediaType === 'LOGO' || mediaType === 'FAVICON';
  const max = brand ? IMAGE_UPLOAD_POLICY.maxBrandDimension : IMAGE_UPLOAD_POLICY.maxDimension;
  const limit = `c_limit,h_${max},w_${max}`;
  const lossy =
    !brand &&
    contentType === 'image/jpeg' &&
    sizeBytes !== undefined &&
    sizeBytes >= IMAGE_UPLOAD_POLICY.lossyMinBytes;
  return lossy ? `${limit}/q_auto:good` : limit;
}

export interface UploadContext {
  tenantId: string;
  websiteSlug: string;
  environment: MediaEnvironment | undefined;
  folderMode: CloudinaryFolderMode;
}

/** The signed fields for an image upload: this website's images folder, this business's tag, the formats and the incoming transformation. */
export function buildImageUploadSpec(context: UploadContext, hints: ImageUploadHints): UploadSpec {
  const folder = getWebsiteMediaFolder({ environment: context.environment, websiteSlug: context.websiteSlug, mediaType: 'images' });
  return {
    resourceType: 'image',
    folderParams: folderUploadParams(folder, context.folderMode),
    tags: [tenantMediaTag(context.tenantId)],
    allowedFormats: IMAGE_UPLOAD_POLICY.formats,
    transformation: imageIncomingTransformation(hints),
    maxFileSizeBytes: IMAGE_UPLOAD_POLICY.maxBytes,
  };
}

/**
 * The signed fields for a video upload. No incoming transformation: re-encoding a video on upload is synchronous work
 * that Cloudinary documents no limits for, and cannot be verified without a live upload. The limits are enforced by
 * `verifyVideoAsset` after the upload instead (an asset over them is deleted), and visitors are served the derived
 * versions from `VIDEO_PROFILES`. The stored original is kept as uploaded: this is a deliberate storage trade-off.
 */
export function buildVideoUploadSpec(context: UploadContext): UploadSpec {
  const folder = getWebsiteMediaFolder({ environment: context.environment, websiteSlug: context.websiteSlug, mediaType: 'videos' });
  return {
    resourceType: 'video',
    folderParams: folderUploadParams(folder, context.folderMode),
    tags: [tenantMediaTag(context.tenantId)],
    allowedFormats: VIDEO_UPLOAD_POLICY.formats,
    transformation: null,
    maxFileSizeBytes: VIDEO_UPLOAD_POLICY.maxBytes,
  };
}

const MB = 1024 * 1024;

/** A reason the stored image breaks the policy, or null when it is fine. */
export function verifyImageAsset(asset: Pick<CloudinaryAsset, 'format' | 'bytes'>): { message: string; destroy: boolean } | null {
  if (!(IMAGE_UPLOAD_POLICY.formats as readonly string[]).includes(asset.format)) {
    return { message: `Use a ${IMAGE_UPLOAD_POLICY.formats.join(', ').toUpperCase()} image.`, destroy: true };
  }
  if (asset.bytes > IMAGE_UPLOAD_POLICY.maxBytes) {
    return { message: `Images can be up to ${IMAGE_UPLOAD_POLICY.maxBytes / MB} MB.`, destroy: true };
  }
  return null;
}

/**
 * A reason the stored video breaks the policy, or null when it is fine. A video whose duration Cloudinary did not report
 * cannot be checked, so it is refused rather than assumed to be short enough.
 */
export function verifyVideoAsset(
  asset: Pick<CloudinaryAsset, 'format' | 'bytes' | 'width' | 'height' | 'duration'>,
): { message: string; destroy: boolean } | null {
  if (!(VIDEO_UPLOAD_POLICY.formats as readonly string[]).includes(asset.format)) {
    return { message: `Use an ${VIDEO_UPLOAD_POLICY.formats.join(' or ').toUpperCase()} video.`, destroy: true };
  }
  if (asset.bytes > VIDEO_UPLOAD_POLICY.maxBytes) {
    return { message: `Videos can be up to ${VIDEO_UPLOAD_POLICY.maxBytes / MB} MB.`, destroy: true };
  }
  if (asset.duration === null) return { message: 'We could not check the length of this video. Upload it again.', destroy: false };
  if (asset.duration > VIDEO_UPLOAD_POLICY.maxDurationSeconds) {
    return { message: `Videos can be up to ${VIDEO_UPLOAD_POLICY.maxDurationSeconds / 60} minutes.`, destroy: true };
  }
  const { width, height } = asset;
  if (width !== null && height !== null) {
    // Landscape or portrait: the long side against 1920 and the short side against 1080.
    const long = Math.max(width, height);
    const short = Math.min(width, height);
    if (long > VIDEO_UPLOAD_POLICY.maxWidth || short > VIDEO_UPLOAD_POLICY.maxHeight) {
      return { message: `Videos can be up to ${VIDEO_UPLOAD_POLICY.maxWidth}x${VIDEO_UPLOAD_POLICY.maxHeight}.`, destroy: true };
    }
  }
  return null;
}
