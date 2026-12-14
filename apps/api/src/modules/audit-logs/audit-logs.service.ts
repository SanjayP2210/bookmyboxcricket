import type { AuditAction, AuditLogDto } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import type { RequestContext } from '../../utils/request-context.js';
import { AuditLog } from './audit-logs.model.js';
import { toUserRef, USER_REF_FIELDS, type PopulatedUserRef } from '../users/users.mapper.js';

interface AuditEntry {
  action: AuditAction;
  actorId: Types.ObjectId | string | null;
  targetUserId?: Types.ObjectId | string | null;
  details?: Record<string, unknown>;
  context?: RequestContext;
}

export async function recordAudit(entry: AuditEntry): Promise<void> {
  await AuditLog.create({
    action: entry.action,
    actorId: entry.actorId,
    targetUserId: entry.targetUserId ?? null,
    details: entry.details ?? null,
    ip: entry.context?.ip ?? null,
    userAgent: entry.context?.userAgent ?? null,
  });
}

interface AuditLogLean {
  _id: Types.ObjectId;
  action: AuditAction;
  actorId: PopulatedUserRef;
  targetUserId: PopulatedUserRef;
  createdAt: Date;
}

export async function listRecentAuditLogs(limit: number): Promise<AuditLogDto[]> {
  const logs = await AuditLog.find()
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .populate([
      { path: 'actorId', select: USER_REF_FIELDS },
      { path: 'targetUserId', select: USER_REF_FIELDS },
    ])
    .lean<AuditLogLean[]>();

  return logs.map((log) => ({
    id: log._id.toString(),
    action: log.action,
    actor: toUserRef(log.actorId),
    target: toUserRef(log.targetUserId),
    createdAt: log.createdAt.toISOString(),
  }));
}
