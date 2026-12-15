import type { AuditAction, AuditLogDto } from '@bookmyboxcricket/shared';
import type { ClientSession, Types } from 'mongoose';
import type { RequestContext } from '../../utils/request-context.js';
import { toUserRef, USER_REF_FIELDS, type PopulatedUserRef } from '../users/users.mapper.js';
import { AuditLog, type AuditTargetType } from './audit-logs.model.js';

interface AuditEntry {
  action: AuditAction;
  actorId: Types.ObjectId | string | null;
  targetUserId?: Types.ObjectId | string | null;
  /** The business the action concerns. */
  tenantId?: Types.ObjectId | string | null;
  /** Set for actions business members take inside their business, as opposed to platform administration. */
  businessScoped?: boolean;
  target?: { type: AuditTargetType; id: Types.ObjectId | string };
  details?: Record<string, unknown>;
  context?: RequestContext;
  /** Writes the entry inside this transaction, so it commits or aborts with the change it records. */
  session?: ClientSession;
}

export async function recordAudit(entry: AuditEntry): Promise<void> {
  const doc = {
    action: entry.action,
    actorId: entry.actorId,
    targetUserId: entry.targetUserId ?? null,
    tenantId: entry.tenantId ?? null,
    businessScoped: entry.businessScoped ?? false,
    targetType: entry.target?.type ?? null,
    targetId: entry.target?.id ?? null,
    details: entry.details ?? null,
    ip: entry.context?.ip ?? null,
    userAgent: entry.context?.userAgent ?? null,
  };
  if (entry.session) await AuditLog.create([doc], { session: entry.session });
  else await AuditLog.create(doc);
}

interface AuditLogLean {
  _id: Types.ObjectId;
  action: AuditAction;
  actorId: PopulatedUserRef;
  targetUserId: PopulatedUserRef;
  tenantId?: { _id: Types.ObjectId; name: string } | null;
  createdAt: Date;
}

/** Recent platform administration activity. Actions taken inside a business by its members are not included. */
export async function listRecentAuditLogs(limit: number): Promise<AuditLogDto[]> {
  const logs = await AuditLog.find({ businessScoped: { $ne: true } })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .populate([
      { path: 'actorId', select: USER_REF_FIELDS },
      { path: 'targetUserId', select: USER_REF_FIELDS },
      { path: 'tenantId', select: 'name' },
    ])
    .lean<AuditLogLean[]>();

  return logs.map((log) => ({
    id: log._id.toString(),
    action: log.action,
    actor: toUserRef(log.actorId),
    target: toUserRef(log.targetUserId),
    business: log.tenantId ? { id: log.tenantId._id.toString(), name: log.tenantId.name } : null,
    createdAt: log.createdAt.toISOString(),
  }));
}
