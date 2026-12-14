import { z } from 'zod';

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
 * Business roles will be held per business through a membership (a user may belong to several businesses).
 * Memberships and their permissions are not implemented yet, and a business role never implies platform access.
 */
export const BUSINESS_ROLES = ['BUSINESS_OWNER', 'BUSINESS_ADMIN', 'FACILITY_MANAGER', 'STAFF'] as const;

export type BusinessRole = (typeof BUSINESS_ROLES)[number];

/** Fine-grained permissions checked by the API. Frontend checks only hide UI. */
export const PERMISSIONS = ['platform.dashboard.read', 'platform.users.read', 'platform.users.manage'] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const PLATFORM_ROLE_PERMISSIONS: Record<PlatformRole, readonly Permission[]> = {
  PLATFORM_SUPER_ADMIN: PERMISSIONS,
};

export function getPlatformPermissions(role: PlatformRole | null): Permission[] {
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

export interface AuthSession {
  user: AuthUser;
  /** Sent back in the X-CSRF-Token header on state-changing requests. Kept in memory only. */
  csrfToken: string;
}

export const CSRF_HEADER = 'X-CSRF-Token';

export interface MessageResult {
  message: string;
}
