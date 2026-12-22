import type { BusinessStatus, PlatformWebsiteDto, UserRef } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import type { BusinessWebsiteRecord } from '../websites/websites.model.js';

export interface PlatformWebsiteRefs {
  businesses: Map<string, { id: string; name: string; status: BusinessStatus }>;
  users: Map<string, UserRef>;
}

const toIso = (date: Date | null | undefined): string | null => (date ? date.toISOString() : null);

/** Explicit allow-list: no draft content, snapshot, media or internal locking fields leave the server. */
export function toPlatformWebsiteDto(
  website: BusinessWebsiteRecord & { _id: Types.ObjectId },
  refs: PlatformWebsiteRefs,
  hasUnpublishedChanges: boolean,
): PlatformWebsiteDto {
  const user = (id: Types.ObjectId | null | undefined): UserRef | null => (id ? (refs.users.get(id.toString()) ?? null) : null);
  const tenantId = website.tenantId.toString();
  return {
    id: website._id.toString(),
    // A website whose business record is missing still lists, so it can be found and suspended.
    business: refs.businesses.get(tenantId) ?? { id: tenantId, name: 'Unknown business', status: 'suspended' },
    slug: website.slug,
    hostname: website.hostname,
    status: website.status,
    hasPublishedSnapshot: website.published !== null,
    hasUnpublishedChanges,
    publishedAt: toIso(website.publishedAt),
    publishedBy: user(website.publishedBy),
    unpublishedAt: toIso(website.unpublishedAt),
    unpublishedBy: user(website.unpublishedBy),
    suspendedAt: toIso(website.suspendedAt),
    suspendedBy: user(website.suspendedBy),
    suspensionReason: website.suspensionReason ?? null,
    statusBeforeSuspension: website.status === 'SUSPENDED' ? (website.statusBeforeSuspension ?? null) : null,
    createdAt: website.createdAt.toISOString(),
    updatedAt: website.updatedAt.toISOString(),
  };
}
