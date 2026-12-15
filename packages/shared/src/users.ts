import { z } from 'zod';
import { emailSchema, PLATFORM_ROLES, type PlatformRole } from './auth.js';

export const USER_STATUSES = ['active', 'disabled'] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Active',
  disabled: 'Disabled',
};

export const USER_SORT_FIELDS = ['fullName', 'email', 'createdAt', 'lastLoginAt'] as const;

export type UserSortField = (typeof USER_SORT_FIELDS)[number];

export const SORT_ORDERS = ['asc', 'desc'] as const;

export type SortOrder = (typeof SORT_ORDERS)[number];

export const USERS_MAX_PAGE_SIZE = 100;

const PHONE_PATTERN = /^\+?[0-9][0-9 -]{5,18}[0-9]$/;

const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter the full name')
  .max(100, 'Use at most 100 characters');

/** Optional phone number; an empty string clears it. */
const phoneSchema = z
  .string()
  .trim()
  .max(20, 'Use at most 20 characters')
  .refine((value) => value === '' || PHONE_PATTERN.test(value), 'Enter a valid phone number')
  .transform((value) => (value === '' ? null : value))
  .nullable();

const platformRoleSchema = z.enum(PLATFORM_ROLES, 'Select a role');

/**
 * Strict objects reject unknown keys: a business/tenant ID or any other field the client tries to set is refused,
 * never silently trusted.
 */
export const createUserSchema = z.strictObject({
  fullName: fullNameSchema,
  email: emailSchema,
  phone: phoneSchema.default(null),
  platformRole: platformRoleSchema,
  status: z.enum(USER_STATUSES).default('active'),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

/**
 * A platform role, or none: business users (who reach businesses through memberships) have no platform role.
 * An empty string, as a form's "no platform access" option sends, means none.
 */
export const optionalPlatformRoleSchema = z.union([
  platformRoleSchema,
  z.literal('').transform(() => null),
  z.null(),
]);

export const updateUserSchema = z
  .strictObject({
    fullName: fullNameSchema.optional(),
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
    platformRole: optionalPlatformRoleSchema.optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined), 'Provide at least one field to update');

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const updateUserStatusSchema = z.strictObject({
  status: z.enum(USER_STATUSES),
  reason: z
    .string()
    .trim()
    .max(500, 'Use at most 500 characters')
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
});

export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;

const optionalQueryString = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((value) => (value === '' ? undefined : value));

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(USERS_MAX_PAGE_SIZE).default(20),
  search: optionalQueryString,
  role: z.enum(PLATFORM_ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  sortBy: z.enum(USER_SORT_FIELDS).default('createdAt'),
  sortOrder: z.enum(SORT_ORDERS).default('desc'),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export interface UserRef {
  id: string;
  fullName: string;
  email: string;
}

/** A user as returned by the API. Never contains password material. */
export interface UserDto {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  platformRole: PlatformRole | null;
  status: UserStatus;
  /** False until the user has set a password through their one-time link. */
  passwordSet: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: UserRef | null;
  disabledAt: string | null;
  disabledBy: UserRef | null;
  disabledReason: string | null;
}

export const PASSWORD_LINK_PURPOSES = ['invite', 'reset'] as const;

export type PasswordLinkPurpose = (typeof PASSWORD_LINK_PURPOSES)[number];

/**
 * A one-time credential for setting a password. Returned once, to the administrator who issued it, and only its
 * hash is stored. The web app turns it into a link with the token in the URL fragment (never sent to a server).
 */
export interface PasswordLink {
  purpose: PasswordLinkPurpose;
  token: string;
  expiresAt: string;
}

export interface CreateUserResult {
  user: UserDto;
  /** Null when the account was created disabled: a link is issued when it is reactivated. */
  passwordLink: PasswordLink | null;
}
