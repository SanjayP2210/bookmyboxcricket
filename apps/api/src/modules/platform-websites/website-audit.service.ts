import {
  PLATFORM_WEBSITE_AUDIT_ACTIONS,
  WEBSITE_STATUSES,
  type ListWebsiteAuditQuery,
  type PaginationMeta,
  type PlatformWebsiteAuditAction,
  type PlatformWebsiteAuditEntryDto,
  type UserRef,
  type WebsiteStatus,
} from '@bookmyboxcricket/shared';
import { Types, type QueryFilter } from 'mongoose';
import { AuditLog, type AuditLogRecord } from '../audit-logs/audit-logs.model.js';
import { toUserRef, USER_REF_FIELDS, type PopulatedUserRef } from '../users/users.mapper.js';
import { User } from '../users/users.model.js';

/**
 * The platform's history of website events (publishing, suspension, hostnames) and ownership transfers, from the
 * shared audit log. Entries are mapped through an allow-list: IP addresses, user agents and any other detail stay
 * on the server.
 */

interface AuditLean {
  _id: Types.ObjectId;
  action: PlatformWebsiteAuditAction;
  actorId: PopulatedUserRef;
  tenantId: { _id: Types.ObjectId; name: string } | null;
  businessScoped?: boolean;
  details: Record<string, unknown> | null;
  createdAt: Date;
}

function text(details: Record<string, unknown>, key: string): string | null {
  const value = details[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

function status(details: Record<string, unknown>, key: string): WebsiteStatus | null {
  const value = details[key];
  return WEBSITE_STATUSES.find((candidate) => candidate === value) ?? null;
}

function objectId(details: Record<string, unknown>, key: string): string | null {
  const value = text(details, key);
  return value && Types.ObjectId.isValid(value) ? value : null;
}

export async function listWebsiteAudit(
  query: ListWebsiteAuditQuery,
): Promise<{ items: PlatformWebsiteAuditEntryDto[]; meta: PaginationMeta }> {
  const filter: QueryFilter<AuditLogRecord> = { action: query.action ?? { $in: [...PLATFORM_WEBSITE_AUDIT_ACTIONS] } };
  if (query.businessId) filter.tenantId = new Types.ObjectId(query.businessId);

  const [totalItems, logs] = await Promise.all([
    AuditLog.countDocuments(filter),
    AuditLog.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .select('action actorId tenantId businessScoped details createdAt')
      .populate([
        { path: 'actorId', select: USER_REF_FIELDS },
        { path: 'tenantId', select: 'name' },
      ])
      .lean<AuditLean[]>(),
  ]);

  // Ownership transfers name both owners by user id in their details: resolve them in one query.
  const ownerIds = logs.flatMap((log) =>
    log.action === 'business.ownership_transferred' && log.details
      ? [objectId(log.details, 'previousOwnerUserId'), objectId(log.details, 'newOwnerUserId')].filter((id) => id !== null)
      : [],
  );
  const owners = ownerIds.length > 0 ? await User.find({ _id: { $in: ownerIds } }).select(USER_REF_FIELDS).lean() : [];
  const ownerById = new Map<string, UserRef>(owners.map((u) => [u._id.toString(), { id: u._id.toString(), fullName: u.fullName, email: u.email }]));
  const owner = (details: Record<string, unknown>, key: string): UserRef | null => {
    const id = objectId(details, key);
    return id ? (ownerById.get(id) ?? null) : null;
  };

  const items = logs.map((log): PlatformWebsiteAuditEntryDto => {
    const details = log.details ?? {};
    const source = details.source === 'platform' || details.source === 'business' ? details.source : log.businessScoped ? 'business' : 'platform';
    const isHostname = log.action === 'website.hostname_changed';
    const isTransfer = log.action === 'business.ownership_transferred';
    return {
      id: log._id.toString(),
      action: log.action,
      actor: toUserRef(log.actorId),
      business: log.tenantId ? { id: log.tenantId._id.toString(), name: log.tenantId.name } : null,
      source,
      fromStatus: status(details, 'previousStatus'),
      toStatus: status(details, 'status'),
      hostname: isHostname ? { from: text(details, 'from'), to: text(details, 'to') } : null,
      previousOwner: isTransfer ? owner(details, 'previousOwnerUserId') : null,
      newOwner: isTransfer ? owner(details, 'newOwnerUserId') : null,
      reason: text(details, 'reason'),
      createdAt: log.createdAt.toISOString(),
    };
  });

  return {
    items,
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    },
  };
}
