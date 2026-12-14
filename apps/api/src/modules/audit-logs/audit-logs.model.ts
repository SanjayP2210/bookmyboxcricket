import { AUDIT_ACTIONS, type AuditAction } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/** Platform-level audit trail. Entries are append-only and never deleted by the application. */
export interface AuditLogRecord {
  action: AuditAction;
  actorId: Types.ObjectId | null;
  targetUserId: Types.ObjectId | null;
  /** Non-secret context, e.g. which fields changed or the disable reason. Never passwords or tokens. */
  details: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
}

const auditLogSchema = new Schema<AuditLogRecord>(
  {
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    details: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { collection: 'audit_logs', timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ targetUserId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });

export const AuditLog = mongoose.model<AuditLogRecord>('AuditLog', auditLogSchema);
