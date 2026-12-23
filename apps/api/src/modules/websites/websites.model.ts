import {
  WEBSITE_STATUSES,
  WEBSITE_THEMES,
  type StoredPublishedWebsiteContent,
  type StoredWebsiteConfig,
  type WebsiteStatus,
} from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * The frozen copy the public site serves, written only by the publish step, never by a draft edit. `content` is
 * everything the public page shows (business name, facility names, image URLs and all), so nothing on a live website
 * depends on records that can change afterwards.
 */
export interface PublishedWebsite {
  version: 1;
  content: StoredPublishedWebsiteContent;
  /** The draft as it was when published, to tell later whether the draft has moved on. */
  sourceConfig: StoredWebsiteConfig;
  /** Every image the snapshot uses. They cannot be deleted while this snapshot holds them. */
  mediaIds: string[];
  /** The gallery as published: image ids in display order. */
  galleryMediaIds: string[];
}

/**
 * A business's public website: one per business (tenant). It belongs to the business, never to a user: `createdBy`
 * and `updatedBy` only record who acted, and no access is derived from them. The business's name, facilities and
 * images are referenced, not copied, so the Business model stays the single source of truth.
 */
export interface BusinessWebsiteRecord {
  tenantId: Types.ObjectId;
  /** The public address segment (`/sites/<slug>`, later `<slug>.bookmybox.in`). Globally unique. */
  slug: string;
  /** Future custom hostname. Set by the platform only; unique when present. */
  hostname: string | null;
  status: WebsiteStatus;
  /** What the business edits. Validated by `websiteConfigSchema` before every write; stored via `toStoredWebsiteConfig`. */
  draft: StoredWebsiteConfig;
  published: PublishedWebsite | null;
  publishedAt: Date | null;
  publishedBy: Types.ObjectId | null;
  unpublishedAt: Date | null;
  unpublishedBy: Types.ObjectId | null;
  /** Set by the platform when it suspends the website; cleared on restore. */
  suspendedAt: Date | null;
  suspendedBy: Types.ObjectId | null;
  suspensionReason: string | null;
  /** The status a restore returns to. Null unless suspended. */
  statusBeforeSuspension: WebsiteStatus | null;
  /**
   * Incremented by every publish and every image deletion. Both write this document, so two such transactions on one
   * website conflict and run one after the other, and a publish never freezes an image a delete is removing.
   */
  mediaLock: number;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const businessWebsiteSchema = new Schema<BusinessWebsiteRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    slug: { type: String, required: true, trim: true, lowercase: true, minlength: 3, maxlength: 40 },
    hostname: { type: String, default: null, trim: true, lowercase: true, maxlength: 253 },
    status: { type: String, enum: WEBSITE_STATUSES, required: true, default: 'DRAFT' },
    draft: {
      type: Schema.Types.Mixed,
      required: true,
      validate: {
        validator: (value: unknown) =>
          typeof value === 'object' &&
          value !== null &&
          (WEBSITE_THEMES as readonly unknown[]).includes((value as { theme?: unknown }).theme),
        message: 'The draft configuration is invalid',
      },
    },
    published: { type: Schema.Types.Mixed, default: null },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    unpublishedAt: { type: Date, default: null },
    unpublishedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    suspendedAt: { type: Date, default: null },
    suspendedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    suspensionReason: { type: String, default: null, maxlength: 500 },
    statusBeforeSuspension: { type: String, enum: [...WEBSITE_STATUSES, null], default: null },
    mediaLock: { type: Number, required: true, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'business_websites', timestamps: true },
);

// One website per business. Concurrent first requests race on this index; the loser reads the winner's document.
businessWebsiteSchema.index({ tenantId: 1 }, { unique: true });
// The public lookup: by slug.
businessWebsiteSchema.index({ slug: 1 }, { unique: true });
// Hostname-based resolution later. Unique only where set (a partial index, so businesses without one do not collide).
businessWebsiteSchema.index({ hostname: 1 }, { unique: true, partialFilterExpression: { hostname: { $type: 'string' } } });
businessWebsiteSchema.index({ status: 1, updatedAt: -1 });

/**
 * Filter for the website with this hostname. It states the type because the hostname index is partial
 * (`{ hostname: { $type: 'string' } }`): MongoDB only uses a partial index for a query that contains its filter, and a
 * plain equality does not count. Without `$type` the lookup scans every published website instead of one key.
 */
export const hostnameIs = (hostname: string) => ({ hostname: { $eq: hostname, $type: 'string' as const } });

export const BusinessWebsite = mongoose.model<BusinessWebsiteRecord>('BusinessWebsite', businessWebsiteSchema);
