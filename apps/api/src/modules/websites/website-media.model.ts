import { WEBSITE_MEDIA_TYPES, type WebsiteMediaType } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * An image or video of a business website, uploaded to Cloudinary (`type` VIDEO is a video, every other type an image). A record exists only after the API has verified the asset
 * with Cloudinary, so the URL is always a Cloudinary delivery URL read back from Cloudinary, never one the client
 * supplied. Every record carries the tenant and the website it belongs to.
 */
export interface WebsiteMediaRecord {
  tenantId: Types.ObjectId;
  businessWebsiteId: Types.ObjectId;
  type: WebsiteMediaType;
  cloudinaryPublicId: string;
  secureUrl: string;
  format: string;
  bytes: number;
  width: number | null;
  height: number | null;
  altText: string | null;
  caption: string | null;
  /**
   * SHA-256 and byte size of the file the browser uploaded (before Cloudinary's incoming transformation), only to stop the
   * same file being uploaded twice into one website. Reported by the browser, so a hint, never proof. Null on images
   * registered before this existed.
   */
  /** Seconds. Only videos have one, read back from Cloudinary when the video is registered. */
  durationSeconds: number | null;
  sourceSha256: string | null;
  sourceBytes: number | null;
  /** Position in the gallery (0-based). Other types keep 0. */
  displayOrder: number;
  /**
   * Set when the business removes an image the live website still shows: it leaves the draft and the media lists but
   * stays (and keeps serving) until a later publish no longer uses it, then it is deleted for good.
   */
  archivedAt: Date | null;
  uploadedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const websiteMediaSchema = new Schema<WebsiteMediaRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    businessWebsiteId: { type: Schema.Types.ObjectId, ref: 'BusinessWebsite', required: true },
    type: { type: String, enum: WEBSITE_MEDIA_TYPES, required: true },
    cloudinaryPublicId: { type: String, required: true, maxlength: 255 },
    secureUrl: {
      type: String,
      required: true,
      maxlength: 600,
      match: [/^https:\/\/res\.cloudinary\.com\//, 'Media must be served from Cloudinary'],
    },
    format: { type: String, required: true, maxlength: 10 },
    bytes: { type: Number, required: true, min: 1 },
    width: { type: Number, default: null, min: 1 },
    height: { type: Number, default: null, min: 1 },
    altText: { type: String, default: null, trim: true, maxlength: 150 },
    caption: { type: String, default: null, trim: true, maxlength: 200 },
    durationSeconds: { type: Number, default: null, min: 0 },
    sourceSha256: { type: String, default: null, match: [/^[a-f0-9]{64}$/, 'Invalid file fingerprint'] },
    sourceBytes: { type: Number, default: null, min: 1 },
    displayOrder: { type: Number, required: true, default: 0, min: 0 },
    archivedAt: { type: Date, default: null },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'website_media', timestamps: true },
);

// An asset is registered once, for one website.
websiteMediaSchema.index({ cloudinaryPublicId: 1 }, { unique: true });
// Listing a website's images in order, always inside a tenant.
websiteMediaSchema.index({ tenantId: 1, businessWebsiteId: 1, type: 1, displayOrder: 1 });

export const WebsiteMedia = mongoose.model<WebsiteMediaRecord>('WebsiteMedia', websiteMediaSchema);
