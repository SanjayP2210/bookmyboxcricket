import {
  isMediaEnvironment,
  MEDIA_FOLDER_KINDS,
  MEDIA_FOLDER_ROOT,
  websiteSlugSchema,
  type MediaEnvironment,
  type MediaFolderKind,
} from '@bookmyboxcricket/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';

/**
 * Where uploads go in Cloudinary: `bookmybox/<environment>/<website slug>/<images|videos>`.
 *
 * Every part is decided on the server. The environment comes from trusted configuration (`config/env.ts`), the slug
 * from the website of the signed-in business, and the kind from the endpoint. Nothing here reads a request, so a
 * browser can neither pick a folder nor reach another business's or another environment's folder.
 */

/** A folder part that is certainly one plain path segment: no slash, dot, space or case. */
const SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface WebsiteMediaFolderInput {
  environment: MediaEnvironment | undefined;
  websiteSlug: string;
  mediaType: MediaFolderKind;
}

/**
 * The folder for one website's images or videos. Throws instead of guessing: an unknown environment (never a silent
 * fall back to production), a slug that is not a valid website slug, or an unknown kind is a server fault, not input.
 */
export function getWebsiteMediaFolder({ environment, websiteSlug, mediaType }: WebsiteMediaFolderInput): string {
  if (!isMediaEnvironment(environment)) {
    throw AppError.serviceUnavailable('Uploads are not set up for this environment yet. Contact your platform administrator.');
  }
  const slug = websiteSlugSchema.safeParse(websiteSlug);
  if (!slug.success || !SEGMENT.test(slug.data) || slug.data !== websiteSlug) {
    throw AppError.serviceUnavailable('This website has no valid address to store files under.');
  }
  if (!(MEDIA_FOLDER_KINDS as readonly string[]).includes(mediaType)) {
    throw AppError.serviceUnavailable('Unknown media type.');
  }
  return `${MEDIA_FOLDER_ROOT}/${environment}/${slug.data}/${mediaType}`;
}

/** The environment this server uploads into, from configuration only. Undefined when it was not (and cannot be) decided. */
export function currentMediaEnvironment(): MediaEnvironment | undefined {
  return env.ASSET_ENVIRONMENT;
}

/** Tag on every new upload: it ties the Cloudinary asset to the business that was allowed to upload it. */
export function tenantMediaTag(tenantId: string): string {
  return `bmb-tenant-${tenantId}`;
}
