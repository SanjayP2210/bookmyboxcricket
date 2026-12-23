import {
  websiteHostnameProblem,
  type ListPlatformWebsitesQuery,
  type PaginationMeta,
  type PlatformWebsiteDto,
  type RestoreWebsiteInput,
  type SuspendWebsiteInput,
  type UpdateWebsiteHostnameInput,
  type WebsiteStatus,
} from '@bookmyboxcricket/shared';
import { Types, type QueryFilter } from 'mongoose';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { Business } from '../businesses/businesses.model.js';
import { User } from '../users/users.model.js';
import { assertWebsiteUniqueIndexes } from '../websites/website-index-guard.js';
import { publishTenantWebsite, unpublishTenantWebsite, type WebsiteActor } from '../websites/website-publishing.service.js';
import { BusinessWebsite, hostnameIs, type BusinessWebsiteRecord } from '../websites/websites.model.js';
import { hasUnpublishedWebsiteChanges } from '../websites/websites.service.js';
import { toPlatformWebsiteDto, type PlatformWebsiteRefs } from './platform-websites.mapper.js';

/**
 * Platform administration of business websites, across businesses. Each action names a website by id; the tenant is
 * always read from that website record, never from the request. Platform roles get no access to the business's other
 * data through these routes.
 */

type WebsiteDoc = BusinessWebsiteRecord & { _id: Types.ObjectId };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isDuplicateKey(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

const platformActor = (actorId: string, context: RequestContext): WebsiteActor => ({ actorId, context, source: 'platform' });

async function loadWebsite(id: string): Promise<WebsiteDoc> {
  const website = await BusinessWebsite.findById(id).lean();
  if (!website) throw AppError.notFound('Website not found');
  return website;
}

/** Loads what the DTOs refer to (businesses and users) in two queries, whatever the number of websites. */
async function present(websites: WebsiteDoc[]): Promise<PlatformWebsiteDto[]> {
  const userIds = websites.flatMap((w) => [w.publishedBy, w.unpublishedBy, w.suspendedBy].filter((id) => id !== null));
  const [businesses, users, changes] = await Promise.all([
    Business.find({ _id: { $in: websites.map((w) => w.tenantId) } }).select('name status').lean(),
    userIds.length > 0 ? User.find({ _id: { $in: userIds } }).select('fullName email').lean() : [],
    Promise.all(websites.map(hasUnpublishedWebsiteChanges)),
  ]);
  const refs: PlatformWebsiteRefs = {
    businesses: new Map(businesses.map((b) => [b._id.toString(), { id: b._id.toString(), name: b.name, status: b.status }])),
    users: new Map(users.map((u) => [u._id.toString(), { id: u._id.toString(), fullName: u.fullName, email: u.email }])),
  };
  return websites.map((website, index) => toPlatformWebsiteDto(website, refs, changes[index] ?? false));
}

async function presentOne(id: Types.ObjectId | string): Promise<PlatformWebsiteDto> {
  const [dto] = await present([await loadWebsite(id.toString())]);
  if (!dto) throw AppError.notFound('Website not found');
  return dto;
}

export async function listWebsites(
  query: ListPlatformWebsitesQuery,
): Promise<{ items: PlatformWebsiteDto[]; meta: PaginationMeta }> {
  const filter: QueryFilter<BusinessWebsiteRecord> = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    const pattern = new RegExp(escapeRegExp(query.search), 'i');
    const businesses = await Business.find({ name: pattern }).select('_id').limit(500).lean();
    filter.$or = [{ tenantId: { $in: businesses.map((b) => b._id) } }, { slug: pattern }, { hostname: pattern }];
  }

  const [totalItems, websites] = await Promise.all([
    BusinessWebsite.countDocuments(filter),
    BusinessWebsite.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .lean(),
  ]);
  return {
    items: await present(websites),
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    },
  };
}

export function getWebsite(id: string): Promise<PlatformWebsiteDto> {
  return presentOne(id);
}

/** Publishes the website's current draft for the business. A suspended website must be restored first. */
export async function publishWebsite(id: string, actorId: string, context: RequestContext): Promise<PlatformWebsiteDto> {
  const website = await loadWebsite(id);
  const published = await publishTenantWebsite(website.tenantId, platformActor(actorId, context));
  return presentOne(published._id);
}

export async function unpublishWebsite(id: string, actorId: string, context: RequestContext): Promise<PlatformWebsiteDto> {
  const website = await loadWebsite(id);
  const unpublished = await unpublishTenantWebsite(website, platformActor(actorId, context));
  return presentOne(unpublished._id);
}

/**
 * Takes the website offline and blocks the business from publishing it until a Platform Admin restores it. The draft,
 * the published snapshot and every image are kept unchanged.
 */
export async function suspendWebsite(
  id: string,
  actorId: string,
  input: SuspendWebsiteInput,
  context: RequestContext,
): Promise<PlatformWebsiteDto> {
  const website = await loadWebsite(id);
  if (website.status === 'SUSPENDED') throw AppError.conflict('This website is already suspended.');
  const actor = new Types.ObjectId(actorId);

  await runInTransaction(async (session) => {
    // Compare-and-set on the status read above: a publish or unpublish in between makes this fail instead of saving
    // the wrong status to restore to.
    const written = await BusinessWebsite.updateOne(
      { _id: website._id, tenantId: website.tenantId, status: website.status },
      {
        $set: {
          status: 'SUSPENDED',
          statusBeforeSuspension: website.status,
          suspendedAt: new Date(),
          suspendedBy: actor,
          suspensionReason: input.reason,
          updatedBy: actor,
        },
      },
      { session },
    );
    if (written.matchedCount !== 1) throw AppError.conflict('The website changed in the meantime. Reload and try again.');
    await recordAudit({
      action: 'website.suspended',
      actorId,
      tenantId: website.tenantId,
      target: { type: 'website', id: website._id },
      details: { previousStatus: website.status, status: 'SUSPENDED', source: 'platform', slug: website.slug, reason: input.reason },
      context,
      session,
    });
  });
  return presentOne(website._id);
}

/** The status a restore returns to: the one before suspension, or a safe offline status if that cannot apply. */
function restoreStatus(website: WebsiteDoc): WebsiteStatus {
  const previous = website.statusBeforeSuspension;
  const offline: WebsiteStatus = website.published ? 'UNPUBLISHED' : 'DRAFT';
  if (!previous || previous === 'SUSPENDED') return offline;
  if (previous === 'PUBLISHED' && !website.published) return offline;
  return previous;
}

/**
 * Lifts a suspension. The website returns to its status before suspension: a website that was live serves its
 * existing published snapshot again, unchanged (the draft is not republished).
 */
export async function restoreWebsite(
  id: string,
  actorId: string,
  input: RestoreWebsiteInput,
  context: RequestContext,
): Promise<PlatformWebsiteDto> {
  const website = await loadWebsite(id);
  if (website.status !== 'SUSPENDED') throw AppError.conflict('This website is not suspended.');
  const status = restoreStatus(website);
  const actor = new Types.ObjectId(actorId);

  await runInTransaction(async (session) => {
    const written = await BusinessWebsite.updateOne(
      { _id: website._id, tenantId: website.tenantId, status: 'SUSPENDED' },
      {
        $set: {
          status,
          statusBeforeSuspension: null,
          suspendedAt: null,
          suspendedBy: null,
          suspensionReason: null,
          updatedBy: actor,
        },
      },
      { session },
    );
    if (written.matchedCount !== 1) throw AppError.conflict('The website changed in the meantime. Reload and try again.');
    await recordAudit({
      action: 'website.restored',
      actorId,
      tenantId: website.tenantId,
      target: { type: 'website', id: website._id },
      details: {
        previousStatus: 'SUSPENDED',
        status,
        source: 'platform',
        slug: website.slug,
        ...(input.reason ? { reason: input.reason } : {}),
      },
      context,
      session,
    });
  });
  return presentOne(website._id);
}

const HOSTNAME_TAKEN = 'This hostname is already used by another website.';

/**
 * Records (or clears) the website's hostname: one name directly under the platform root domain
 * (`boundarybox.bookmybox.in`), never the root, a reserved name or an external domain. Unique across all websites;
 * DNS is not touched.
 */
export async function updateHostname(
  id: string,
  actorId: string,
  input: UpdateWebsiteHostnameInput,
  context: RequestContext,
): Promise<PlatformWebsiteDto> {
  const website = await loadWebsite(id);
  const { hostname } = input;
  if (hostname === website.hostname) return presentOne(website._id);
  const problem = hostname === null ? null : websiteHostnameProblem(hostname, env.PUBLIC_SITE_ROOT_DOMAIN ?? null);
  if (problem) throw AppError.validation([{ path: 'hostname', message: problem }], problem);
  // Clearing a hostname cannot collide; setting one relies on the unique hostname index.
  if (hostname !== null) await assertWebsiteUniqueIndexes();
  if (hostname !== null && (await BusinessWebsite.exists({ ...hostnameIs(hostname), _id: { $ne: website._id } }))) {
    throw AppError.conflict(HOSTNAME_TAKEN);
  }

  try {
    await runInTransaction(async (session) => {
      await BusinessWebsite.updateOne(
        { _id: website._id, tenantId: website.tenantId },
        { $set: { hostname, updatedBy: new Types.ObjectId(actorId) } },
        { session, runValidators: true },
      );
      await recordAudit({
        action: 'website.hostname_changed',
        actorId,
        tenantId: website.tenantId,
        target: { type: 'website', id: website._id },
        details: { from: website.hostname, to: hostname, source: 'platform', slug: website.slug },
        context,
        session,
      });
    });
  } catch (error) {
    // Two websites given the same hostname at the same moment: the unique index lets one win.
    if (isDuplicateKey(error)) throw AppError.conflict(HOSTNAME_TAKEN);
    throw error;
  }
  return presentOne(website._id);
}
