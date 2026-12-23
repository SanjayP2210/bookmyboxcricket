import {
  mediaResourceType,
  toStoredPublishedContent,
  toStoredWebsiteConfig,
  websiteConfigSchema,
  websiteSlugSchema,
  type ApiErrorDetail,
  type BusinessWebsiteDto,
  type PublicWebsiteDto,
  type WebsiteConfig,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Business } from '../businesses/businesses.model.js';
import { destroyCloudinaryAsset, getCloudinaryConfig } from './cloudinary.client.js';
import { buildWebsiteContent } from './website-snapshot.js';
import { WebsiteMedia } from './website-media.model.js';
import { BusinessWebsite, type BusinessWebsiteRecord, type PublishedWebsite } from './websites.model.js';
import { ensureWebsite, presentWebsite } from './websites.service.js';

/**
 * Publishing and previewing. The draft and the published snapshot are separate: only `publishTenantWebsite` writes
 * the snapshot, and a preview only reads. Business routes act on the session's tenant; platform routes on the tenant
 * that owns the website a Platform Admin chose.
 */

type WebsiteDoc = BusinessWebsiteRecord & { _id: Types.ObjectId };

/** Who is changing the website: a member of the business from its admin, or a Platform Admin. */
export interface WebsiteActor {
  actorId: string;
  context: RequestContext;
  source: 'business' | 'platform';
}

const suspended = (source: WebsiteActor['source']) =>
  source === 'platform'
    ? AppError.conflict('This website is suspended. Restore it before publishing or unpublishing it.')
    : new AppError(403, 'FORBIDDEN', 'Your website has been suspended by the platform, so it cannot be published. Contact your platform administrator.');

/** What must be true of the draft itself before it can go live. Documented as WEBSITE_PUBLISH_REQUIREMENTS. */
function requirementProblems(config: WebsiteConfig, businessName: string, slug: string): ApiErrorDetail[] {
  const problems: ApiErrorDetail[] = [];
  if (businessName.trim() === '') problems.push({ path: 'businessName', message: 'The business needs a name.' });
  const slugCheck = websiteSlugSchema.safeParse(slug);
  if (!slugCheck.success) problems.push({ path: 'slug', message: slugCheck.error.issues[0]?.message ?? 'Choose a valid website address.' });
  if (!config.about) problems.push({ path: 'config.about', message: 'Write the About text before publishing.' });
  if (!config.contact.phone && !config.contact.whatsapp && !config.contact.email) {
    problems.push({ path: 'config.contact.phone', message: 'Add a phone number, WhatsApp number or email so customers can reach you.' });
  }
  if (!config.sections.some((entry) => entry.enabled && entry.section !== 'TESTIMONIALS')) {
    problems.push({ path: 'config.sections', message: 'Switch on at least one section.' });
  }
  return problems;
}

/** The current draft as the public page would show it. Does not need to be valid, and changes nothing. */
export async function previewWebsite(tenant: TenantContext, actorId: string, context: RequestContext): Promise<PublicWebsiteDto> {
  const website = await ensureWebsite(tenant, actorId, context);
  const config = websiteConfigSchema.parse(website.draft);
  const { content } = await buildWebsiteContent({
    tenantId: tenant.tenantId,
    websiteId: website._id,
    businessName: tenant.business.name,
    config,
  });
  // Not published: the date is when the draft last changed.
  return { slug: website.slug, ...content, publishedAt: website.updatedAt.toISOString() };
}

export async function publishWebsite(
  tenant: TenantContext,
  actorId: string,
  context: RequestContext,
): Promise<BusinessWebsiteDto> {
  await ensureWebsite(tenant, actorId, context);
  return presentWebsite(await publishTenantWebsite(tenant.tenantId, { actorId, context, source: 'business' }));
}

/**
 * Validates the draft, freezes it as the published snapshot and makes it live. The website must already exist.
 * Platform publishes are audited as platform actions; business publishes as the business's own.
 */
export async function publishTenantWebsite(tenantId: Types.ObjectId, by: WebsiteActor): Promise<WebsiteDoc> {
  const { actorId, context, source } = by;
  const actor = new Types.ObjectId(actorId);

  // One transaction: validate, freeze, switch on and audit together, or none of it. The write to `mediaLock` makes a
  // concurrent image deletion conflict with this publish, so the snapshot never holds an image that is being deleted.
  const { orphans } = await runInTransaction(async (session) => {
    const website = await BusinessWebsite.findOne({ tenantId }).session(session).lean();
    if (!website) throw AppError.notFound('Website not found');
    if (website.status === 'SUSPENDED') throw suspended(source);
    const business = await Business.findOne({ _id: tenantId, status: 'active' }).select('name').session(session).lean();
    if (!business) throw AppError.forbidden('This business is suspended, so its website cannot be published.');

    const parsed = websiteConfigSchema.safeParse(website.draft);
    if (!parsed.success) {
      throw AppError.validation(parsed.error.issues.map((issue) => ({ path: `config.${issue.path.join('.')}`, message: issue.message })));
    }
    const config = parsed.data;
    const built = await buildWebsiteContent({
      tenantId,
      websiteId: website._id,
      businessName: business.name,
      config,
      session,
    });
    const problems = [...requirementProblems(config, business.name, website.slug), ...built.problems];
    if (problems.length > 0) throw AppError.validation(problems, 'The website cannot be published yet');

    const snapshot: PublishedWebsite = {
      version: 1,
      content: toStoredPublishedContent(built.content),
      sourceConfig: toStoredWebsiteConfig(config),
      mediaIds: built.mediaIds,
      galleryMediaIds: built.galleryMediaIds,
    };
    const publishedAt = new Date();
    const written = await BusinessWebsite.updateOne(
      { _id: website._id, tenantId, status: { $ne: 'SUSPENDED' } },
      {
        $set: { published: snapshot, status: 'PUBLISHED', publishedAt, publishedBy: actor, updatedBy: actor },
        $inc: { mediaLock: 1 },
      },
      { session },
    );
    if (written.matchedCount !== 1) throw suspended(source);

    // Images the business removed that the old snapshot still held are no longer needed: delete them for good.
    const orphaned = await WebsiteMedia.find({
      tenantId,
      businessWebsiteId: website._id,
      archivedAt: { $ne: null },
      _id: { $nin: built.mediaIds.map((id) => new Types.ObjectId(id)) },
    })
      .session(session)
      .select('cloudinaryPublicId type')
      .lean();
    if (orphaned.length > 0) {
      await WebsiteMedia.deleteMany({ _id: { $in: orphaned.map((media) => media._id) }, tenantId }, { session });
    }

    await recordAudit({
      action: 'website.published',
      actorId,
      tenantId,
      businessScoped: source === 'business',
      target: { type: 'website', id: website._id },
      details: {
        previousStatus: website.status,
        status: 'PUBLISHED',
        source,
        slug: website.slug,
        wasPublishedBefore: website.published !== null,
        galleryImages: built.galleryMediaIds.length,
        facilities: built.content.facilities.length,
      },
      context,
      session,
    });
    return { orphans: orphaned.map((media) => ({ publicId: media.cloudinaryPublicId, resourceType: mediaResourceType(media.type) })) };
  });

  const cloudinary = getCloudinaryConfig();
  if (cloudinary) await Promise.all(orphans.map((orphan) => destroyCloudinaryAsset(cloudinary, orphan.publicId, orphan.resourceType)));

  const updated = await BusinessWebsite.findOne({ tenantId }).lean();
  if (!updated) throw AppError.notFound('Website not found');
  return updated;
}

/** Takes the website off the public internet. The snapshot, the draft and every image are kept for republishing. */
export async function unpublishWebsite(
  tenant: TenantContext,
  actorId: string,
  context: RequestContext,
): Promise<BusinessWebsiteDto> {
  const website = await ensureWebsite(tenant, actorId, context);
  if (website.status === 'SUSPENDED') {
    throw new AppError(403, 'FORBIDDEN', 'Your website has been suspended by the platform. Contact your platform administrator.');
  }
  return presentWebsite(await unpublishTenantWebsite(website, { actorId, context, source: 'business' }));
}

/** Takes a published website offline. Only a PUBLISHED website matches, so a suspended one is never changed here. */
export async function unpublishTenantWebsite(website: WebsiteDoc, by: WebsiteActor): Promise<WebsiteDoc> {
  const { actorId, context, source } = by;
  const { tenantId } = website;
  const actor = new Types.ObjectId(actorId);
  const unpublishedAt = new Date();
  const written = await BusinessWebsite.updateOne(
    { _id: website._id, tenantId, status: 'PUBLISHED' },
    { $set: { status: 'UNPUBLISHED', unpublishedAt, unpublishedBy: actor, updatedBy: actor } },
  );
  if (written.matchedCount !== 1) {
    if (await BusinessWebsite.exists({ _id: website._id, tenantId, status: 'SUSPENDED' })) throw suspended(source);
    throw AppError.conflict('The website is not published.');
  }

  await recordAudit({
    action: 'website.unpublished',
    actorId,
    tenantId,
    businessScoped: source === 'business',
    target: { type: 'website', id: website._id },
    details: { previousStatus: 'PUBLISHED', status: 'UNPUBLISHED', source, slug: website.slug },
    context,
  });
  const updated = await BusinessWebsite.findOne({ _id: website._id, tenantId }).lean();
  if (!updated) throw AppError.notFound('Website not found');
  return updated;
}
