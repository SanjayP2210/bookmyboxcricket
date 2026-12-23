import {
  publicWebsiteSchema,
  publishedWebsiteContentSchema,
  type PublicWebsiteDto,
} from '@bookmyboxcricket/shared';
import { normalizeRequestHost, siteLabelFromHost } from '@bookmyboxcricket/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import { Business } from '../businesses/businesses.model.js';
import { BusinessWebsite, hostnameIs } from '../websites/websites.model.js';

/**
 * The public face of a business website. Served only from the published snapshot, which holds everything the page
 * shows (business name, facility names, images), frozen when the business published. The draft is never read, and no
 * business, facility or media record is looked up, so editing any of them changes nothing here until the next publish.
 * The only live checks are that the website is published and its business is not suspended.
 */

const notFound = () => AppError.notFound('Website not found');

export function getPublicWebsite(slug: string): Promise<PublicWebsiteDto> {
  return servePublished({ slug });
}

export type PublishedWebsiteFilter = { slug: string } | ReturnType<typeof hostnameIs>;

/**
 * The website assigned to the host the visitor asked for. Only an exact match of a single label under the configured
 * root domain is looked up; the host picks a published website and nothing else (no tenant id is read from anywhere).
 */
export function getPublicWebsiteByHost(rawHost: string | null): Promise<PublicWebsiteDto> {
  const filter = siteHostFilter(rawHost);
  if (!filter) return Promise.reject(notFound());
  return servePublished(filter);
}

/** The lookup filter for a business site host, or null for anything that is not exactly one label under the root domain. */
export function siteHostFilter(rawHost: string | null): ReturnType<typeof hostnameIs> | null {
  const root = env.PUBLIC_SITE_ROOT_DOMAIN;
  const host = normalizeRequestHost(rawHost);
  if (!root || !host || siteLabelFromHost(host, root) === null) return null;
  return hostnameIs(host);
}

async function servePublished(filter: PublishedWebsiteFilter): Promise<PublicWebsiteDto> {
  // Unknown, never published, unpublished and suspended all look the same from outside.
  const website = await BusinessWebsite.findOne({ ...filter, status: 'PUBLISHED' }).lean();
  if (!website?.published || !website.publishedAt) throw notFound();

  // A snapshot that does not match the contract is not served.
  const content = publishedWebsiteContentSchema.safeParse(website.published.content);
  if (!content.success) throw notFound();

  // A suspended business is not public, whatever its website says.
  if (!(await Business.exists({ _id: website.tenantId, status: 'active' }))) throw notFound();

  // The strict schema is the allow-list: nothing outside it can be sent.
  return publicWebsiteSchema.parse({ slug: website.slug, ...content.data, publishedAt: website.publishedAt.toISOString() });
}
