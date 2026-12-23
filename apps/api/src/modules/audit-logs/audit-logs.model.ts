import { AUDIT_ACTIONS, type AuditAction } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

export const AUDIT_TARGET_TYPES = ['business', 'membership', 'facility', 'customer', 'booking', 'payment', 'booking_import', 'website', 'website_media', 'website_review'] as const;

export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];

/** Audit trail. Entries are append-only and never deleted by the application. */
export interface AuditLogRecord {
  action: AuditAction;
  actorId: Types.ObjectId | null;
  targetUserId: Types.ObjectId | null;
  /** The business the action concerns, if any. Absent on entries written before businesses existed. */
  tenantId?: Types.ObjectId | null;
  /** True for actions taken inside a business by its members (not shown on the platform dashboard). */
  businessScoped?: boolean;
  /** A non-user record the action concerns. */
  targetType?: AuditTargetType | null;
  targetId?: Types.ObjectId | null;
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
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', default: null },
    businessScoped: { type: Boolean, default: false },
    targetType: { type: String, enum: AUDIT_TARGET_TYPES, default: null },
    targetId: { type: Schema.Types.ObjectId, default: null },
    details: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { collection: 'audit_logs', timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ targetUserId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
// The platform's website audit history filters on the action.
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ tenantId: 1, createdAt: -1 }, { partialFilterExpression: { tenantId: { $type: 'objectId' } } });

export const AuditLog = mongoose.model<AuditLogRecord>('AuditLog', auditLogSchema);
