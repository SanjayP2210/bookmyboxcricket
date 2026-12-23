import {
  isReservedWebsiteSlug,
  isSelectableWebsiteTemplate,
  type ApplyWebsiteTemplateInput,
  toStoredWebsiteConfig,
  publishedWebsiteContentSchema,
  websiteConfigSchema,
  type ApiErrorDetail,
  type BusinessWebsiteDto,
  type UpdateWebsiteInput,
  type WebsiteConfig,
  type WebsiteMediaType,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Facility } from '../facilities/facilities.model.js';
import { User } from '../users/users.model.js';
import { getCloudinaryConfig } from './cloudinary.client.js';
import { WebsiteMedia } from './website-media.model.js';
import { assertWebsiteUniqueIndexes } from './website-index-guard.js';
import { isSafeHttpsUrl } from './website-urls.js';
import { toWebsiteDto } from './websites.mapper.js';
import { BusinessWebsite, type BusinessWebsiteRecord } from './websites.model.js';

/**
 * The session business's website. The business is always the session's tenant; no id from the client scopes a query.
 * Edits change the draft only: the published copy is written by the publish step, never here.
 */

type WebsiteDoc = BusinessWebsiteRecord & { _id: Types.ObjectId };

function isDuplicateKey(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

/** A URL-safe starting slug from the business name. Always valid: length, charset and not reserved. */
export function slugFromName(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34)
    .replace(/-+$/g, '');
  if (base.length < 3) return 'business-site';
  return isReservedWebsiteSlug(base) ? `${base}-site` : base;
}

function candidateSlug(base: string, attempt: number): string {
  if (attempt === 0) return base;
  return `${base}-${attempt < 5 ? attempt + 1 : Math.random().toString(36).slice(2, 6)}`;
}

function defaultConfig(businessName: string): WebsiteConfig {
  const config = websiteConfigSchema.parse({});
  return {
    ...config,
    hero: { ...config.hero, heading: businessName.slice(0, 120) },
    seo: { ...config.seo, title: businessName.slice(0, 70) },
  };
}

/**
 * The business's website, created as an unpublished DRAFT on first use. Safe under concurrent first requests: the
 * unique tenantId index lets exactly one insert win, and the others read its document. A slug taken by another
 * business moves on to the next candidate.
 */
async function getOrCreateWebsite(tenant: TenantContext, actorId: string, context: RequestContext): Promise<WebsiteDoc> {
  const existing = await BusinessWebsite.findOne({ tenantId: tenant.tenantId }).lean();
  if (existing) return existing;
  // Without the unique tenantId and slug indexes, concurrent first requests could create two websites.
  await assertWebsiteUniqueIndexes();

  const base = slugFromName(tenant.business.name);
  const actor = new Types.ObjectId(actorId);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      const created = await BusinessWebsite.create({
        tenantId: tenant.tenantId,
        slug: candidateSlug(base, attempt),
        status: 'DRAFT',
        draft: toStoredWebsiteConfig(defaultConfig(tenant.business.name)),
        createdBy: actor,
        updatedBy: actor,
      });
      await recordAudit({
        action: 'website.created',
        actorId,
        tenantId: tenant.tenantId,
        businessScoped: true,
        target: { type: 'website', id: created._id },
        details: { slug: created.slug },
        context,
      });
      return created.toObject();
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      // Either another request created this business's website, or the slug is taken: look again, then retry.
      const winner = await BusinessWebsite.findOne({ tenantId: tenant.tenantId }).lean();
      if (winner) return winner;
    }
  }
  throw AppError.conflict('We could not reserve a website address. Please try again.');
}

/** The website for other website services (media), created if needed. */
export function ensureWebsite(tenant: TenantContext, actorId: string, context: RequestContext): Promise<WebsiteDoc> {
  return getOrCreateWebsite(tenant, actorId, context);
}

/** True when the saved draft (or the gallery) differs from what is live. Always false before the first publish. */
export async function hasUnpublishedWebsiteChanges(website: WebsiteDoc): Promise<boolean> {
  if (!website.published) return false;
  // Both sides are read through the schema and compared in stored form, so a snapshot published before a setting existed
  // (no `reviews` yet) is not reported as changed merely because the draft now carries that setting's default.
  const published = websiteConfigSchema.safeParse(website.published.sourceConfig);
  const live = published.success ? toStoredWebsiteConfig(published.data) : website.published.sourceConfig;
  if (JSON.stringify(toStoredWebsiteConfig(websiteConfigSchema.parse(website.draft))) !== JSON.stringify(live)) return true;
  const gallery = await WebsiteMedia.find({
    tenantId: website.tenantId,
    businessWebsiteId: website._id,
    type: 'GALLERY',
    archivedAt: null,
  })
    .sort({ displayOrder: 1, createdAt: 1 })
    .select('_id')
    .lean();
  if (JSON.stringify(gallery.map((media) => media._id.toString())) !== JSON.stringify(website.published.galleryMediaIds)) return true;
  return publishedVideoDetailsChanged(website);
}

/**
 * True when a video the live website shows has since been given a different title or description. The configuration
 * comparison above catches choosing, removing or reordering videos; the title and description live on the media record,
 * outside the configuration, and are frozen into the snapshot at publish, so they are compared here: each video of the
 * published configuration, as the record says now, against the published content found by its address. Records are read
 * with the tenant and website, archived ones included (a video the live site keeps showing after it was deleted).
 */
async function publishedVideoDetailsChanged(website: WebsiteDoc): Promise<boolean> {
  if (!website.published) return false;
  const source = websiteConfigSchema.safeParse(website.published.sourceConfig);
  const content = publishedWebsiteContentSchema.safeParse(website.published.content);
  if (!source.success || !content.success) return false;
  const ids = [...new Set([source.data.videos.showcase.videoId, ...source.data.videos.gallery.videoIds].flatMap((id) => (id ? [id.toLowerCase()] : [])))];
  if (ids.length === 0) return false;
  const published = new Map(
    [content.data.videos.showcase.video, ...content.data.videos.gallery.items].flatMap((video) => (video ? [[video.url, video] as const] : [])),
  );
  const records = await WebsiteMedia.find({
    tenantId: website.tenantId,
    businessWebsiteId: website._id,
    type: 'VIDEO',
    _id: { $in: ids.map((id) => new Types.ObjectId(id)) },
  })
    .select('secureUrl altText caption')
    .lean();
  return records.some((record) => {
    const video = published.get(record.secureUrl);
    // Not in the published content: its section was off, so nothing of it is live.
    return video !== undefined && (video.title !== (record.altText ?? 'Video') || video.description !== record.caption);
  });
}

/**
 * The website as the business sees it, with its publishing state: who published, and whether the saved draft (or the
 * gallery) has moved on from what is live.
 */
export async function presentWebsite(website: WebsiteDoc): Promise<BusinessWebsiteDto> {
  const [publisher, hasUnpublishedChanges] = await Promise.all([
    website.publishedBy ? User.findById(website.publishedBy).select('fullName').lean() : null,
    hasUnpublishedWebsiteChanges(website),
  ]);
  return toWebsiteDto(website, getCloudinaryConfig() !== null, {
    publishedByName: publisher?.fullName ?? null,
    hasUnpublishedChanges,
  });
}

export async function getWebsite(
  tenant: TenantContext,
  actorId: string,
  context: RequestContext,
): Promise<BusinessWebsiteDto> {
  return presentWebsite(await getOrCreateWebsite(tenant, actorId, context));
}

function urlFields(config: WebsiteConfig): { path: string; value: string | null }[] {
  return [
    { path: 'config.bookingUrl', value: config.bookingUrl },
    { path: 'config.contact.mapUrl', value: config.contact.mapUrl },
    { path: 'config.contact.facebookUrl', value: config.contact.facebookUrl },
    { path: 'config.contact.instagramUrl', value: config.contact.instagramUrl },
    { path: 'config.contact.youtubeUrl', value: config.contact.youtubeUrl },
  ];
}

/** Checks that every link is safe and every image and facility the configuration names belongs to this business. */
async function validateReferences(tenantId: Types.ObjectId, websiteId: Types.ObjectId, config: WebsiteConfig): Promise<void> {
  const problems: ApiErrorDetail[] = [];

  for (const { path, value } of urlFields(config)) {
    if (value !== null && !isSafeHttpsUrl(value)) problems.push({ path, message: 'Enter a valid https:// link' });
  }

  const images: { path: string; id: string | null; type: WebsiteMediaType }[] = [
    { path: 'config.logoId', id: config.logoId, type: 'LOGO' },
    { path: 'config.faviconId', id: config.faviconId, type: 'FAVICON' },
    { path: 'config.hero.imageId', id: config.hero.imageId, type: 'HERO' },
  ];
  const imageIds = images.flatMap((image) => (image.id ? [new Types.ObjectId(image.id)] : []));
  if (imageIds.length > 0) {
    const found = await WebsiteMedia.find({ _id: { $in: imageIds }, tenantId, businessWebsiteId: websiteId, archivedAt: null })
      .select('type')
      .lean();
    const typeById = new Map(found.map((media) => [media._id.toString(), media.type]));
    for (const image of images) {
      if (image.id && typeById.get(image.id.toLowerCase()) !== image.type) {
        problems.push({ path: image.path, message: `Choose one of your uploaded ${image.type.toLowerCase()} images` });
      }
    }
  }

  const videos: { path: string; id: string }[] = [
    ...(config.videos.showcase.videoId ? [{ path: 'config.videos.showcase.videoId', id: config.videos.showcase.videoId }] : []),
    ...config.videos.gallery.videoIds.map((id, index) => ({ path: `config.videos.gallery.videoIds.${index}`, id })),
  ];
  if (videos.length > 0) {
    const found = await WebsiteMedia.find({
      _id: { $in: videos.map((video) => new Types.ObjectId(video.id)) },
      tenantId,
      businessWebsiteId: websiteId,
      type: 'VIDEO',
      archivedAt: null,
    })
      .select('_id')
      .lean();
    const known = new Set(found.map((media) => media._id.toString()));
    for (const video of videos) {
      if (!known.has(video.id.toLowerCase())) problems.push({ path: video.path, message: 'Choose one of your uploaded videos' });
    }
  }

  const facilityIds = config.facilities.map((facility) => new Types.ObjectId(facility.facilityId));
  if (facilityIds.length > 0) {
    const count = await Facility.countDocuments({ _id: { $in: facilityIds }, tenantId });
    if (count !== facilityIds.length) problems.push({ path: 'config.facilities', message: 'One or more facilities were not found' });
  }

  if (problems.length > 0) throw AppError.validation(problems);
}

const CONFIG_KEYS = Object.keys(websiteConfigSchema.shape) as (keyof WebsiteConfig)[];

/** What differs, compared as stored: a review setting at its default (and absent) is not a change. */
function changedKeys(before: WebsiteConfig, after: WebsiteConfig): string[] {
  const stored = { before: toStoredWebsiteConfig(before), after: toStoredWebsiteConfig(after) };
  return CONFIG_KEYS.filter((key) => JSON.stringify(stored.before[key]) !== JSON.stringify(stored.after[key]));
}

export async function updateWebsite(
  tenant: TenantContext,
  actorId: string,
  input: UpdateWebsiteInput,
  context: RequestContext,
): Promise<BusinessWebsiteDto> {
  const website = await getOrCreateWebsite(tenant, actorId, context);
  const current = websiteConfigSchema.parse(website.draft);
  const slug = input.slug ?? website.slug;

  // A new template must be one the gallery offers. A website already on a retired template can keep saving with it.
  if (input.config.theme !== current.theme && !isSelectableWebsiteTemplate(input.config.theme)) {
    throw AppError.validation([{ path: 'config.theme', message: 'This template is not available' }]);
  }

  if (slug !== website.slug) {
    // A live or platform-suspended address is not changed by the business: links to it would break.
    if (website.status === 'PUBLISHED' || website.status === 'SUSPENDED') {
      throw AppError.conflict('Unpublish the website before changing its address.');
    }
    await assertWebsiteUniqueIndexes();
    if (await BusinessWebsite.exists({ slug, tenantId: { $ne: tenant.tenantId } })) {
      throw AppError.conflict('This website address is already taken. Choose another.');
    }
  }

  await validateReferences(tenant.tenantId, website._id, input.config);

  const changes = changedKeys(current, input.config);
  if (changes.length === 0 && slug === website.slug) return presentWebsite(website);

  try {
    // Only the draft, the address and who changed it: `published`, `status` and `hostname` are never written here.
    await BusinessWebsite.updateOne(
      { _id: website._id, tenantId: tenant.tenantId },
      { $set: { draft: toStoredWebsiteConfig(input.config), slug, updatedBy: new Types.ObjectId(actorId) } },
      { runValidators: true },
    );
  } catch (error) {
    if (isDuplicateKey(error)) throw AppError.conflict('This website address is already taken. Choose another.');
    throw error;
  }

  await recordAudit({
    action: 'website.updated',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'website', id: website._id },
    details: { changed: changes, ...(slug !== website.slug ? { slug: { from: website.slug, to: slug } } : {}) },
    context,
  });

  const updated = await BusinessWebsite.findOne({ _id: website._id, tenantId: tenant.tenantId }).lean();
  if (!updated) throw AppError.notFound('Website not found');
  return presentWebsite(updated);
}

/**
 * Switches the draft to another template. Only `draft.theme` is written, so every piece of content, image, facility
 * and section setting stays exactly as saved; content a template does not show is kept for one that does. The
 * published copy is never touched: visitors see the new design only after the business publishes.
 */
export async function applyTemplate(
  tenant: TenantContext,
  actorId: string,
  input: ApplyWebsiteTemplateInput,
  context: RequestContext,
): Promise<BusinessWebsiteDto> {
  const website = await getOrCreateWebsite(tenant, actorId, context);
  const from = websiteConfigSchema.parse(website.draft).theme;
  if (from === input.template) return presentWebsite(website);

  await BusinessWebsite.updateOne(
    { _id: website._id, tenantId: tenant.tenantId },
    { $set: { 'draft.theme': input.template, updatedBy: new Types.ObjectId(actorId) } },
    { runValidators: true },
  );

  await recordAudit({
    action: 'website.updated',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'website', id: website._id },
    details: { changed: ['theme'], template: { from, to: input.template } },
    context,
  });

  const updated = await BusinessWebsite.findOne({ _id: website._id, tenantId: tenant.tenantId }).lean();
  if (!updated) throw AppError.notFound('Website not found');
  return presentWebsite(updated);
}
