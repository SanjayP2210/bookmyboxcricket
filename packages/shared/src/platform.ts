import type { UserDto, UserRef } from './users.js';

export const AUDIT_ACTIONS = [
  'platform.super_admin_bootstrapped',
  'auth.login',
  'auth.logout',
  'auth.password_reset_requested',
  'auth.password_set',
  'auth.password_changed',
  'user.created',
  'user.updated',
  'user.disabled',
  'user.reactivated',
  'user.password_link_issued',
  'business.created',
  'business.updated',
  'business.website_access_changed',
  'business.suspended',
  'business.reactivated',
  'business.settings_updated',
  'membership.created',
  'membership.updated',
  'facility.created',
  'facility.updated',
  'facility.status_changed',
  'customer.created',
  'customer.updated',
  'customer.archived',
  'customer.reactivated',
  'booking.created',
  'booking.updated',
  'booking.rescheduled',
  'booking.status_changed',
  'booking.cancelled',
  'payment.recorded',
  'payment.refunded',
  'payment.voided',
  'booking_import.created',
  'booking_import.completed',
  'website.created',
  'website.updated',
  'website.published',
  'website.unpublished',
  'website.media_registered',
  'website.media_updated',
  'website.media_deleted',
  'website.media_reordered',
  'website.review_approved',
  'website.review_rejected',
  'website.review_hidden',
  'website.review_deleted',
  'website.suspended',
  'website.restored',
  'website.hostname_changed',
  'business.ownership_transferred',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditLogDto {
  id: string;
  action: AuditAction;
  /** Null when the action was not performed by a signed-in user (e.g. bootstrap or a password-reset request). */
  actor: UserRef | null;
  target: UserRef | null;
  /** The business the action concerns, if any. */
  business: { id: string; name: string } | null;
  createdAt: string;
}

export interface PlatformDashboard {
  totalBusinesses: number;
  totalUsers: number;
  activeUsers: number;
  disabledUsers: number;
  recentUsers: UserDto[];
  recentActivity: AuditLogDto[];
}
