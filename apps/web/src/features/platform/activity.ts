import type { AuditAction, AuditLogDto } from '@bookmyboxcricket/shared';

const ACTION_TEXT: Record<AuditAction, string> = {
  'platform.super_admin_bootstrapped': 'First Super Admin account was created',
  'auth.login': 'signed in',
  'auth.logout': 'signed out',
  'auth.password_reset_requested': 'Password reset requested',
  'auth.password_set': 'set a new password',
  'auth.password_changed': 'changed their password',
  'user.created': 'created user',
  'user.updated': 'updated user',
  'user.disabled': 'disabled user',
  'user.reactivated': 'reactivated user',
  'user.password_link_issued': 'issued a password link for',
};

/** Self-actions read "Priya signed in"; actions on others read "Priya disabled user Zara". */
const SELF_ACTIONS = new Set<AuditAction>(['auth.login', 'auth.logout', 'auth.password_set', 'auth.password_changed']);

export function describeActivity(entry: AuditLogDto): string {
  const text = ACTION_TEXT[entry.action];
  const actor = entry.actor?.fullName;
  const target = entry.target?.fullName ?? 'a deleted user';

  if (!actor) {
    return entry.target ? `${text} for ${target}` : text;
  }
  if (SELF_ACTIONS.has(entry.action)) return `${actor} ${text}`;
  return `${actor} ${text} ${target}`;
}
