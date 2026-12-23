import { z } from 'zod';
import type { BookingIntervalMinutes } from './businesses.js';

/**
 * Platform roles operate the BookMyBoxCricket platform itself. They are held on the user record and are never granted
 * by belonging to a business.
 */
export const PLATFORM_ROLES = ['PLATFORM_SUPER_ADMIN'] as const;

export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  PLATFORM_SUPER_ADMIN: 'Platform Super Admin',
};

/**
 * Business roles are held per business through a membership (a user may belong to several businesses). They grant
 * permissions only inside the business the session has selected, and never imply platform access.
 */
export const BUSINESS_ROLES = ['BUSINESS_OWNER', 'BUSINESS_ADMIN', 'FACILITY_MANAGER', 'STAFF'] as const;

export type BusinessRole = (typeof BUSINESS_ROLES)[number];

export const BUSINESS_ROLE_LABELS: Record<BusinessRole, string> = {
  BUSINESS_OWNER: 'Business Owner',
  BUSINESS_ADMIN: 'Business Admin',
  FACILITY_MANAGER: 'Facility Manager',
  STAFF: 'Staff',
};

/** Permissions for operating the platform. Only platform roles grant them. */
export const PLATFORM_PERMISSIONS = [
  'platform.dashboard.read',
  'platform.users.read',
  'platform.users.manage',
  'platform.businesses.read',
  'platform.businesses.manage',
  /** Turning the Website Builder on or off for a business. Separate from `platform.businesses.manage`. */
  'platform.businesses.website-access.manage',
  /** Business public websites across all businesses. Separate from the business-level `website.*` permissions. */
  'platform.websites.view',
  'platform.websites.manage',
  'platform.websites.publish',
  'platform.websites.suspend',
  'platform.websites.transfer',
] as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

/**
 * Permissions inside one business. Only business roles (through an active membership in the session's active
 * business) grant them; platform roles do not.
 */
export const BUSINESS_PERMISSIONS = [
  'facilities.read',
  'facilities.manage',
  'customers.read',
  /** Adding a customer (Staff may, e.g. while creating a booking). Editing and archiving need customers.manage. */
  'customers.create',
  'customers.manage',
  'bookings.read',
  /** Includes the initial price and an advance payment. Changing the price afterwards needs bookings.update. */
  'bookings.create',
  'bookings.update',
  'bookings.cancel',
  'bookings.import',
  /** The payments list and money figures (collections, dues). Not Staff. */
  'payments.read',
  'payments.record',
  /** Refunds and voiding payments. */
  'payments.refund',
  /** The reports: collections, bookings, outstanding dues and customers. Not Staff. */
  'reports.read',
  /** Changing the business's settings, such as its booking interval. Owners and Admins; every member may read them. */
  'settings.manage',
  /** The business's public website: viewing its draft and preview. */
  'website.view',
  /** Editing the website's content, appearance, gallery and contact details. */
  'website.manage',
  /** Publishing and unpublishing the website. */
  'website.publish',
  /** Moderating customer reviews of the website: approve, reject, hide and delete. */
  'website.reviews.manage',
] as const;

export type BusinessPermission = (typeof BUSINESS_PERMISSIONS)[number];

/** Fine-grained permissions checked by the API. Frontend checks only hide UI. */
export const PERMISSIONS = [...PLATFORM_PERMISSIONS, ...BUSINESS_PERMISSIONS] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const PLATFORM_ROLE_PERMISSIONS: Record<PlatformRole, readonly PlatformPermission[]> = {
  PLATFORM_SUPER_ADMIN: PLATFORM_PERMISSIONS,
};

const FULL_BUSINESS_ACCESS = BUSINESS_PERMISSIONS;

/**
 * Approved 2026-12-14. Owners and admins: everything. Facility managers: facilities (read), customers, bookings and
 * payments, not importing. Staff: view, create bookings (with the initial price and an advance) and quick-add
 * customers; no price changes, cancellations or refunds, and (approved 2026-12-15) no payments list or money figures.
 * Reports (`reports.read`): owners, admins and facility managers, not Staff.
 * Website (`website.*`): owners and admins only (website builder, approved 2026-12-21); facility managers and Staff none.
 */
export const BUSINESS_ROLE_PERMISSIONS: Record<BusinessRole, readonly BusinessPermission[]> = {
  BUSINESS_OWNER: FULL_BUSINESS_ACCESS,
  BUSINESS_ADMIN: FULL_BUSINESS_ACCESS,
  FACILITY_MANAGER: [
    'facilities.read',
    'customers.read',
    'customers.create',
    'customers.manage',
    'bookings.read',
    'bookings.create',
    'bookings.update',
    'bookings.cancel',
    'payments.read',
    'payments.record',
    'payments.refund',
    'reports.read',
  ],
  STAFF: ['facilities.read', 'customers.read', 'customers.create', 'bookings.read', 'bookings.create', 'payments.record'],
};

/** The Website Builder permissions: a business whose access is switched off by the platform holds none of them. */
export const WEBSITE_PERMISSIONS = ['website.view', 'website.manage', 'website.publish', 'website.reviews.manage'] as const satisfies readonly BusinessPermission[];

export const WEBSITE_ACCESS_DISABLED_MESSAGE =
  'Website Builder access has been disabled for this business by the platform administrator. Please contact BookMyBox support for assistance.';

/**
 * The role's permissions in a business. `websiteAccessEnabled` is the business's platform-controlled Website Builder
 * switch (default on): when off, the `website.*` permissions are withheld from every role.
 */
export function getBusinessPermissions(role: BusinessRole | null, websiteAccessEnabled = true): BusinessPermission[] {
  if (!role) return [];
  const permissions = [...BUSINESS_ROLE_PERMISSIONS[role]];
  return websiteAccessEnabled
    ? permissions
    : permissions.filter((permission) => !(WEBSITE_PERMISSIONS as readonly string[]).includes(permission));
}

export function getPlatformPermissions(role: PlatformRole | null): PlatformPermission[] {
  return role ? [...PLATFORM_ROLE_PERMISSIONS[role]] : [];
}

export function hasPermission(permissions: readonly Permission[], permission: Permission): boolean {
  return permissions.includes(permission);
}

// ── Credentials ────────────────────────────────────────────────

export const PASSWORD_MIN_LENGTH = 12;
/** Upper bound keeps hashing cost bounded. */
export const PASSWORD_MAX_LENGTH = 128;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));

/** Policy for new passwords. */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters`);

/** An existing password: only bounded, never re-validated against the current policy. */
const existingPasswordSchema = z
  .string()
  .min(1, 'Password is required')
  .max(PASSWORD_MAX_LENGTH, 'Password is too long');

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: existingPasswordSchema,
  rememberMe: z.boolean().default(false),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.strictObject({
  token: z.string().trim().min(20, 'This link is invalid').max(200, 'This link is invalid'),
  password: newPasswordSchema,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z
  .strictObject({
    currentPassword: existingPasswordSchema,
    newPassword: newPasswordSchema,
  })
  .refine((input) => input.currentPassword !== input.newPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from your current one',
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// ── Responses ──────────────────────────────────────────────────

/** The signed-in user as the API sees them. Permissions are computed on the server. */
export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  platformRole: PlatformRole | null;
  permissions: Permission[];
  lastLoginAt: string | null;
}

/** A business the signed-in user can switch to: an active membership in an active business. */
export interface BusinessAccess {
  id: string;
  name: string;
  role: BusinessRole;
}

/** The business the session is working in. Chosen on the server; business data is scoped to it. */
export interface ActiveBusiness extends BusinessAccess {
  /** IANA timezone in which the business's dates and times are interpreted. */
  timezone: string;
  currency: string;
  /** The business's booking interval: one value for all of its facilities. */
  bookingTimeStepMinutes: BookingIntervalMinutes;
  /** When the day's first slot starts, HH:mm. */
  bookingFirstSlotTime: string;
  /** Whether the platform allows this business to use the Website Builder (on unless switched off). */
  websiteAccessEnabled: boolean;
}

export interface AuthSession {
  /** `permissions` combine the platform role with the active business's role. */
  user: AuthUser;
  /** Sent back in the X-CSRF-Token header on state-changing requests. Kept in memory only. */
  csrfToken: string;
  /** Null when no business is selected: either the user has none, or they must choose one of several. */
  activeBusiness: ActiveBusiness | null;
  /** Every business the user can switch to, by name. */
  businesses: BusinessAccess[];
}

export const switchBusinessSchema = z.strictObject({
  businessId: z.string().regex(/^[a-f\d]{24}$/i, 'Select a business'),
});

export type SwitchBusinessInput = z.infer<typeof switchBusinessSchema>;

export const CSRF_HEADER = 'X-CSRF-Token';

export interface MessageResult {
  message: string;
}
