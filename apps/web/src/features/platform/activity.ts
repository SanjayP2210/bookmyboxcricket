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
  'business.created': 'created business',
  'business.updated': 'updated business',
  'business.website_access_changed': 'changed Website Builder access for',
  'business.suspended': 'suspended business',
  'business.reactivated': 'reactivated business',
  'business.settings_updated': 'changed the settings of',
  'membership.created': 'added',
  'membership.updated': 'changed the access of',
  'facility.created': 'added a facility to',
  'facility.updated': 'updated a facility of',
  'facility.status_changed': 'changed a facility status of',
  'customer.created': 'added a customer to',
  'customer.updated': 'updated a customer of',
  'customer.archived': 'archived a customer of',
  'customer.reactivated': 'reactivated a customer of',
  'booking.created': 'made a booking in',
  'booking.updated': 'updated a booking in',
  'booking.rescheduled': 'rescheduled a booking in',
  'booking.status_changed': 'changed a booking status in',
  'booking.cancelled': 'cancelled a booking in',
  'payment.recorded': 'recorded a payment in',
  'payment.refunded': 'recorded a refund in',
  'payment.voided': 'voided a payment in',
  'booking_import.created': 'started a booking import in',
  'booking_import.completed': 'finished a booking import in',
  'website.created': 'created the website of',
  'website.updated': 'updated the website of',
  'website.published': 'published the website of',
  'website.unpublished': 'unpublished the website of',
  'website.media_registered': 'added a website image to',
  'website.media_updated': 'edited a website image of',
  'website.media_deleted': 'removed a website image from',
  'website.media_reordered': 'reordered the website gallery of',
  'website.review_approved': 'approved a customer review for',
  'website.review_rejected': 'rejected a customer review for',
  'website.review_hidden': 'hid a customer review of',
  'website.review_deleted': 'deleted a customer review of',
  'website.suspended': 'suspended the website of',
  'website.restored': 'restored the website of',
  'website.hostname_changed': 'changed the website hostname of',
  'business.ownership_transferred': 'transferred the ownership of',
};

/** Self-actions read "Priya signed in"; actions on others read "Priya disabled user Zara". */
const SELF_ACTIONS = new Set<AuditAction>(['auth.login', 'auth.logout', 'auth.password_set', 'auth.password_changed']);

const BUSINESS_ACTIONS = new Set<AuditAction>([
  'business.created',
  'business.updated',
  'business.website_access_changed',
  'business.suspended',
  'business.reactivated',
  'business.settings_updated',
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
]);

const MEMBERSHIP_ACTIONS = new Set<AuditAction>(['membership.created', 'membership.updated']);

export function describeActivity(entry: AuditLogDto): string {
  const text = ACTION_TEXT[entry.action];
  const actor = entry.actor?.fullName ?? 'Someone';
  const target = entry.target?.fullName ?? 'a deleted user';
  const business = entry.business?.name ?? 'a business';

  // "Priya created business Sixers Arena", "Priya added Zara to Sixers Arena".
  if (BUSINESS_ACTIONS.has(entry.action)) return `${actor} ${text} ${business}`;
  if (MEMBERSHIP_ACTIONS.has(entry.action)) {
    return entry.action === 'membership.created'
      ? `${actor} ${text} ${target} to ${business}`
      : `${actor} ${text} ${target} in ${business}`;
  }

  if (!entry.actor) {
    return entry.target ? `${text} for ${target}` : text;
  }
  if (SELF_ACTIONS.has(entry.action)) return `${actor} ${text}`;
  return `${actor} ${text} ${target}`;
}
