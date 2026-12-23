import {
  MAX_WEBSITE_MEDIA,
  MAX_WEBSITE_VIDEOS,
  mediaResourceType,
  type CheckWebsiteMediaDuplicateInput,
  type ImageContentType,
  type RegisterWebsiteMediaInput,
  type ReorderWebsiteMediaInput,
  type SignWebsiteUploadInput,
  type UpdateWebsiteMediaInput,
  type WebsiteMediaDto,
  type WebsiteMediaDuplicateDto,
  type WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import { websiteConfigSchema } from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import {
  createUploadSignature,
  destroyCloudinaryAsset,
  fetchCloudinaryAsset,
  getCloudinaryConfig,
  tenantUploadFolder,
  type CloudinaryConfig,
} from './cloudinary.client.js';
import { currentMediaEnvironment, getWebsiteMediaFolder, tenantMediaTag } from './media-folders.js';
import { buildImageUploadSpec, buildVideoUploadSpec, verifyImageAsset, verifyVideoAsset } from './media-policy.js';
import { assertWebsiteUniqueIndexes } from './website-index-guard.js';
import { WebsiteMedia } from './website-media.model.js';
import { toWebsiteMediaDto } from './websites.mapper.js';
import { BusinessWebsite } from './websites.model.js';
import { ensureWebsite } from './websites.service.js';

function requireCloudinary(): CloudinaryConfig {
  const config = getCloudinaryConfig();
  if (!config) {
    throw AppError.serviceUnavailable('Uploads are not set up on this server yet. Contact your platform administrator.');
  }
  return config;
}

function isDuplicateKey(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

export async function listMedia(tenant: TenantContext, actorId: string, context: RequestContext): Promise<WebsiteMediaDto[]> {
  const website = await ensureWebsite(tenant, actorId, context);
  const media = await WebsiteMedia.find({ tenantId: tenant.tenantId, businessWebsiteId: website._id, archivedAt: null })
    .sort({ type: 1, displayOrder: 1, createdAt: 1 })
    .lean();
  return media.map(toWebsiteMediaDto);
}

/**
 * Signed parameters for a direct upload into this website's own folder. The folder comes from the server's environment
 * and the signed-in business's website slug, never from the request. Needs credentials; otherwise 503.
 */
export async function signUpload(
  tenant: TenantContext,
  actorId: string,
  input: SignWebsiteUploadInput,
  context: RequestContext,
): Promise<WebsiteUploadSignatureDto> {
  const config = requireCloudinary();
  const website = await ensureWebsite(tenant, actorId, context);
  const upload = { tenantId: tenant.tenantId.toString(), websiteSlug: website.slug, environment: currentMediaEnvironment(), folderMode: env.CLOUDINARY_FOLDER_MODE };
  if (input.type === 'VIDEO') {
    // Refused before a signature exists, so a full library never uploads a video it cannot register.
    const videos = await WebsiteMedia.countDocuments({ tenantId: tenant.tenantId, businessWebsiteId: website._id, type: 'VIDEO', archivedAt: null });
    if (videos >= MAX_WEBSITE_VIDEOS) throw AppError.conflict(`A website can hold up to ${MAX_WEBSITE_VIDEOS} videos. Delete one first.`);
    return createUploadSignature(config, buildVideoUploadSpec(upload));
  }
  const spec = buildImageUploadSpec(upload, {
    mediaType: input.type,
    contentType: input.contentType as ImageContentType | undefined,
    sizeBytes: input.sizeBytes,
  });
  return createUploadSignature(config, spec);
}

/**
 * The business's existing image of this type for the same file, if it has one, so the browser can reuse it instead of
 * uploading the same bytes again. Looked up inside the tenant and website only; never across businesses. The match is on
 * the fingerprint and size the browser reported when it registered that image.
 */
export async function checkDuplicate(
  tenant: TenantContext,
  actorId: string,
  input: CheckWebsiteMediaDuplicateInput,
  context: RequestContext,
): Promise<WebsiteMediaDuplicateDto> {
  const website = await ensureWebsite(tenant, actorId, context);
  const media = await WebsiteMedia.findOne({
    tenantId: tenant.tenantId,
    businessWebsiteId: website._id,
    type: input.type,
    archivedAt: null,
    sourceSha256: input.sha256,
    sourceBytes: input.bytes,
  }).lean();
  return { duplicate: media ? toWebsiteMediaDto(media) : null };
}

/**
 * Registers an image or video the browser uploaded. Only the public id comes from the client: it must sit in this
 * website's folder, and Cloudinary is asked for the asset, so type, size, duration, dimensions and URL are Cloudinary's,
 * never the client's.
 */
export async function registerMedia(
  tenant: TenantContext,
  actorId: string,
  input: RegisterWebsiteMediaInput,
  context: RequestContext,
): Promise<WebsiteMediaDto> {
  const config = requireCloudinary();
  const tenantId = tenant.tenantId.toString();
  // Checked before Cloudinary is asked anything, so a refusal leaves no half-registered image.
  await assertWebsiteUniqueIndexes();

  const website = await ensureWebsite(tenant, actorId, context);
  const resourceType = mediaResourceType(input.type);
  const isVideo = resourceType === 'video';
  const noun = isVideo ? 'video' : 'image';
  // The public id must sit in this website's folder for this kind of media in this environment. Images may also still
  // sit in the business's legacy folder; videos never did.
  const websiteFolder = getWebsiteMediaFolder({ environment: currentMediaEnvironment(), websiteSlug: website.slug, mediaType: isVideo ? 'videos' : 'images' });
  const inWebsiteFolder = input.publicId.startsWith(`${websiteFolder}/`);
  if (!inWebsiteFolder && (isVideo || !input.publicId.startsWith(`${tenantUploadFolder(tenantId)}/`))) {
    throw AppError.forbidden(`This ${noun} was not uploaded for your business.`);
  }
  const scope = { tenantId: tenant.tenantId, businessWebsiteId: website._id, archivedAt: null };
  if (isVideo) {
    if ((await WebsiteMedia.countDocuments({ ...scope, type: 'VIDEO' })) >= MAX_WEBSITE_VIDEOS) {
      throw AppError.conflict(`A website can hold up to ${MAX_WEBSITE_VIDEOS} videos. Delete one first.`);
    }
  } else if ((await WebsiteMedia.countDocuments({ ...scope, type: { $ne: 'VIDEO' } })) >= MAX_WEBSITE_MEDIA) {
    throw AppError.conflict(`A website can hold up to ${MAX_WEBSITE_MEDIA} images. Delete one first.`);
  }

  const asset = await fetchCloudinaryAsset(config, input.publicId, resourceType);
  if (!asset) throw AppError.validation([{ path: 'publicId', message: `The ${noun} was not found. Upload it again.` }]);

  const secureHost = (() => {
    try {
      return new URL(asset.secureUrl);
    } catch {
      return null;
    }
  })();
  const reject = (message: string) => AppError.validation([{ path: 'publicId', message }]);
  if (asset.publicId !== input.publicId || asset.resourceType !== resourceType) throw reject(`This is not a valid ${noun}.`);
  if (!secureHost || secureHost.protocol !== 'https:' || secureHost.hostname !== 'res.cloudinary.com') {
    throw reject(`This is not a valid ${noun}.`);
  }
  // A website-folder asset must carry the tag that was signed into its upload for this business: a slug that was freed
  // and taken by another business would otherwise let that business claim the previous owner's unregistered uploads.
  if (inWebsiteFolder && !asset.tags.includes(tenantMediaTag(tenantId))) throw AppError.forbidden(`This ${noun} was not uploaded for your business.`);
  // Format, size, duration and resolution are checked on what Cloudinary stored, never on what the browser said.
  const violation = isVideo ? verifyVideoAsset(asset) : verifyImageAsset(asset);
  if (violation) {
    if (violation.destroy) await destroyCloudinaryAsset(config, asset.publicId, resourceType);
    throw reject(violation.message);
  }

  let displayOrder = 0;
  if (input.type === 'GALLERY') {
    const last = await WebsiteMedia.findOne({ tenantId: tenant.tenantId, businessWebsiteId: website._id, type: 'GALLERY', archivedAt: null })
      .sort({ displayOrder: -1 })
      .select('displayOrder')
      .lean();
    displayOrder = last ? last.displayOrder + 1 : 0;
  }

  let media;
  try {
    media = await WebsiteMedia.create({
      tenantId: tenant.tenantId,
      businessWebsiteId: website._id,
      type: input.type,
      cloudinaryPublicId: asset.publicId,
      secureUrl: asset.secureUrl,
      format: asset.format,
      bytes: asset.bytes,
      width: asset.width,
      height: asset.height,
      altText: input.altText,
      caption: input.caption,
      durationSeconds: isVideo ? asset.duration : null,
      sourceSha256: input.sourceSha256 ?? null,
      sourceBytes: input.sourceBytes ?? null,
      displayOrder,
      uploadedBy: new Types.ObjectId(actorId),
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw AppError.conflict(`This ${noun} has already been added.`);
    throw error;
  }

  await recordAudit({
    action: 'website.media_registered',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'website_media', id: media._id },
    details: { type: input.type, bytes: asset.bytes, format: asset.format, ...(isVideo ? { durationSeconds: asset.duration } : {}) },
    context,
  });
  return toWebsiteMediaDto(media.toObject());
}

/** Changes an image's alt text and/or caption. Loaded by id and tenant, so another business's image is not found. */
export async function updateMedia(
  tenant: TenantContext,
  actorId: string,
  mediaId: string,
  input: UpdateWebsiteMediaInput,
  context: RequestContext,
): Promise<WebsiteMediaDto> {
  const changes: { altText?: string | null; caption?: string | null } = {};
  if (input.altText !== undefined) changes.altText = input.altText;
  if (input.caption !== undefined) changes.caption = input.caption;
  const media = await WebsiteMedia.findOneAndUpdate(
    { _id: mediaId, tenantId: tenant.tenantId, archivedAt: null },
    { $set: changes },
    { new: true, runValidators: true },
  ).lean();
  if (!media) throw AppError.notFound('Image not found');
  await recordAudit({
    action: 'website.media_updated',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'website_media', id: media._id },
    details: { changed: Object.keys(changes) },
    context,
  });
  return toWebsiteMediaDto(media);
}

/**
 * Removes an image. One that the draft still picks (logo, favicon, hero) is refused. One that the live website still
 * shows is not deleted but archived: it leaves the draft and the lists at once, and keeps serving until a later publish
 * no longer uses it, when it is deleted for good. Anything else is deleted. Runs in a transaction that also writes the
 * website, so it cannot race with a publish that is freezing the same image.
 */
export async function deleteMedia(
  tenant: TenantContext,
  actorId: string,
  mediaId: string,
  context: RequestContext,
): Promise<{ retained: boolean }> {
  const result = await runInTransaction(async (session) => {
    // Loaded by id AND tenant: another business's image id is simply "not found".
    const media = await WebsiteMedia.findOne({ _id: mediaId, tenantId: tenant.tenantId, archivedAt: null }).session(session).lean();
    if (!media) throw AppError.notFound('Image not found');
    const website = await BusinessWebsite.findOne({ _id: media.businessWebsiteId, tenantId: tenant.tenantId }).session(session).lean();

    const id = mediaId.toLowerCase();
    const draft = websiteConfigSchema.safeParse(website?.draft);
    const draftUses =
      draft.success && [draft.data.logoId, draft.data.faviconId, draft.data.hero.imageId].some((value) => value?.toLowerCase() === id);
    if (draftUses) throw AppError.conflict('This image is in use on the website. Choose another image first.');
    const videoUses =
      media.type === 'VIDEO' &&
      draft.success &&
      [draft.data.videos.showcase.videoId, ...draft.data.videos.gallery.videoIds].some((value) => value?.toLowerCase() === id);
    if (videoUses) throw AppError.conflict('This video is chosen on your website. Remove it from the Video showcase or Video gallery first.');

    if (website) {
      await BusinessWebsite.updateOne({ _id: website._id, tenantId: tenant.tenantId }, { $inc: { mediaLock: 1 } }, { session });
    }
    const retained = Boolean(website?.published?.mediaIds.includes(id));
    if (retained) {
      await WebsiteMedia.updateOne({ _id: media._id, tenantId: tenant.tenantId }, { $set: { archivedAt: new Date() } }, { session });
    } else {
      await WebsiteMedia.deleteOne({ _id: media._id, tenantId: tenant.tenantId }, { session });
    }
    await recordAudit({
      action: 'website.media_deleted',
      actorId,
      tenantId: tenant.tenantId,
      businessScoped: true,
      target: { type: 'website_media', id: media._id },
      details: { type: media.type, retained },
      context,
      session,
    });
    return { retained, publicId: media.cloudinaryPublicId, resourceType: mediaResourceType(media.type) };
  });

  const config = getCloudinaryConfig();
  if (config && !result.retained) await destroyCloudinaryAsset(config, result.publicId, result.resourceType);
  return { retained: result.retained };
}

/** Sets the gallery order. The list must name every gallery image of this business exactly once. */
export async function reorderMedia(
  tenant: TenantContext,
  actorId: string,
  input: ReorderWebsiteMediaInput,
  context: RequestContext,
): Promise<WebsiteMediaDto[]> {
  const website = await ensureWebsite(tenant, actorId, context);
  const scope = { tenantId: tenant.tenantId, businessWebsiteId: website._id, type: 'GALLERY' as const, archivedAt: null };
  const gallery = await WebsiteMedia.find(scope).select('_id').lean();
  const known = new Set(gallery.map((media) => media._id.toString()));
  const requested = input.ids.map((id) => id.toLowerCase());
  if (requested.length !== known.size || requested.some((id) => !known.has(id))) {
    throw AppError.conflict('The gallery has changed. Reload it and try again.');
  }

  if (requested.length > 0) {
    await WebsiteMedia.bulkWrite(
      requested.map((id, index) => ({
        updateOne: { filter: { _id: new Types.ObjectId(id), ...scope }, update: { $set: { displayOrder: index } } },
      })),
    );
  }

  await recordAudit({
    action: 'website.media_reordered',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'website', id: website._id },
    details: { count: requested.length },
    context,
  });
  return listMedia(tenant, actorId, context);
}
