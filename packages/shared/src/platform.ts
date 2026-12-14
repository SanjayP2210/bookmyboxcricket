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
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditLogDto {
  id: string;
  action: AuditAction;
  /** Null when the action was not performed by a signed-in user (e.g. bootstrap or a password-reset request). */
  actor: UserRef | null;
  target: UserRef | null;
  createdAt: string;
}

export interface PlatformDashboard {
  /** Null until the Businesses module exists: there is no business data to count yet. */
  totalBusinesses: number | null;
  totalUsers: number;
  activeUsers: number;
  disabledUsers: number;
  recentUsers: UserDto[];
  recentActivity: AuditLogDto[];
}
