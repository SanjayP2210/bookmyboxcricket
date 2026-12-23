import { WEBSITE_THEMES, websiteConfigSchema, type BusinessWebsiteDto, type WebsiteMediaDto, type WebsiteTheme } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import type { WebsiteMediaRecord } from './website-media.model.js';
import type { BusinessWebsiteRecord } from './websites.model.js';

type WithId<T> = T & { _id: Types.ObjectId };

/** The live version's template, read defensively: an old or partial snapshot gives null rather than an error. */
function publishedTheme(published: unknown): WebsiteTheme | null {
  if (typeof published !== 'object' || published === null || !('content' in published)) return null;
  const { content } = published;
  const theme = typeof content === 'object' && content !== null && 'theme' in content ? content.theme : null;
  return WEBSITE_THEMES.find((entry) => entry === theme) ?? null;
}

export function toWebsiteDto(
  website: WithId<BusinessWebsiteRecord>,
  uploadsEnabled: boolean,
  state: { publishedByName: string | null; hasUnpublishedChanges: boolean },
): BusinessWebsiteDto {
  return {
    id: website._id.toString(),
    slug: website.slug,
    hostname: website.hostname,
    status: website.status,
    // Re-parsed so a configuration saved before a field existed reads with its default.
    config: websiteConfigSchema.parse(website.draft),
    publishedAt: website.publishedAt ? website.publishedAt.toISOString() : null,
    uploadsEnabled,
    publishedByName: state.publishedByName,
    unpublishedAt: website.unpublishedAt ? website.unpublishedAt.toISOString() : null,
    hasUnpublishedChanges: state.hasUnpublishedChanges,
    publishedTheme: publishedTheme(website.published),
    createdAt: website.createdAt.toISOString(),
    updatedAt: website.updatedAt.toISOString(),
  };
}

export function toWebsiteMediaDto(media: WithId<WebsiteMediaRecord>): WebsiteMediaDto {
  return {
    id: media._id.toString(),
    type: media.type,
    url: media.secureUrl,
    altText: media.altText,
    caption: media.caption,
    displayOrder: media.displayOrder,
    width: media.width,
    height: media.height,
    bytes: media.bytes,
    format: media.format,
    durationSeconds: media.durationSeconds ?? null,
    createdAt: media.createdAt.toISOString(),
  };
}
