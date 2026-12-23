import { z } from 'zod';
import { BUSINESS_ROLES, emailSchema, type BusinessRole } from './auth.js';
import { BOOKING_TIME_MARK_MINUTES, formatBookingInterval, timeToMinutes } from './booking-time.js';
import { SORT_ORDERS, type PasswordLink, type UserRef } from './users.js';

/**
 * A business (tenant) on the platform. Created and managed by Platform Super Admins only in Release 1; business
 * users reach it through memberships.
 */
export const BUSINESS_STATUSES = ['active', 'suspended'] as const;

export type BusinessStatus = (typeof BUSINESS_STATUSES)[number];

export const BUSINESS_STATUS_LABELS: Record<BusinessStatus, string> = {
  active: 'Active',
  suspended: 'Suspended',
};

export const MEMBERSHIP_STATUSES = ['active', 'disabled'] as const;

export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const MEMBERSHIP_STATUS_LABELS: Record<MembershipStatus, string> = {
  active: 'Active',
  disabled: 'Removed',
};

export const CURRENCIES = ['INR'] as const;

export type Currency = (typeof CURRENCIES)[number];

// ── Booking slots ──────────────────────────────────────────────

/**
 * The booking intervals a business may choose (approved 2026-12-15). One interval per business, shared by all of its
 * facilities. It is the length of every slot: see `bookingSlots`.
 */
export const BOOKING_INTERVAL_MINUTES = [30, 60, 90, 120, 150, 180] as const;

export type BookingIntervalMinutes = (typeof BOOKING_INTERVAL_MINUTES)[number];

export function isBookingInterval(value: unknown): value is BookingIntervalMinutes {
  return typeof value === 'number' && (BOOKING_INTERVAL_MINUTES as readonly number[]).includes(value);
}

export const bookingIntervalSchema = z.literal(BOOKING_INTERVAL_MINUTES, {
  error: `Choose one of: ${BOOKING_INTERVAL_MINUTES.map(formatBookingInterval).join(', ')}`,
});

/** Values a new business starts with. Each business keeps its own copy, so these are defaults, not policy. */
export const NEW_BUSINESS_DEFAULTS = {
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  bookingTimeStepMinutes: 30,
  bookingFirstSlotTime: '00:00',
  websiteAccessEnabled: true,
} as const satisfies {
  timezone: string;
  currency: Currency;
  bookingTimeStepMinutes: BookingIntervalMinutes;
  bookingFirstSlotTime: string;
  websiteAccessEnabled: boolean;
};

/**
 * A business's stored interval, or the default for a record saved before the setting existed (or holding a value no
 * longer offered), so older businesses keep working at 30 minutes.
 */
export function resolveBookingInterval(value: unknown): BookingIntervalMinutes {
  return isBookingInterval(value) ? value : NEW_BUSINESS_DEFAULTS.bookingTimeStepMinutes;
}

/** Whether a value can be a first slot time: HH:mm on the hour or half hour. */
export function isFirstSlotTime(value: unknown): value is string {
  const minutes = typeof value === 'string' ? timeToMinutes(value) : null;
  return minutes !== null && minutes % BOOKING_TIME_MARK_MINUTES === 0;
}

/** A business's stored first slot time, or the default for a record saved before the setting existed. */
export function resolveFirstSlotTime(value: unknown): string {
  return isFirstSlotTime(value) ? value : NEW_BUSINESS_DEFAULTS.bookingFirstSlotTime;
}

/** Settings a business's own Owners and Admins manage (`settings.manage`). Every member may read them. */
export const updateBusinessSettingsSchema = z
  .strictObject({
    bookingTimeStepMinutes: bookingIntervalSchema.optional(),
    bookingFirstSlotTime: z.string().refine(isFirstSlotTime, 'Choose a time on the hour or half hour, e.g. 06:00').optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined), 'Provide at least one setting to update');

export type UpdateBusinessSettingsInput = z.infer<typeof updateBusinessSettingsSchema>;

export interface BusinessSettingsDto {
  /** The booking interval, used by every facility of the business. */
  bookingTimeStepMinutes: BookingIntervalMinutes;
  /** When the day's first slot starts, HH:mm in the business's timezone. */
  bookingFirstSlotTime: string;
}

/**
 * A timezone name the runtime accepts, with its letter case corrected where the runtime lists it ("asia/dubai" →
 * "Asia/Dubai"); null when unknown. Names are otherwise kept as given: runtimes report some current IANA names by
 * legacy aliases (ICU says "Asia/Calcutta" for "Asia/Kolkata"), and the current name must not be swapped for those.
 */
export function canonicalTimeZone(value: string): string | null {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
  } catch {
    return null;
  }
  const lower = value.toLowerCase();
  return Intl.supportedValuesOf('timeZone').find((zone) => zone.toLowerCase() === lower) ?? value;
}

export const timeZoneSchema = z
  .string()
  .trim()
  .min(1, 'Select a timezone')
  .max(64, 'Select a timezone')
  .transform((value, ctx) => {
    const canonical = canonicalTimeZone(value);
    if (!canonical) {
      ctx.addIssue({ code: 'custom', message: 'Select a valid timezone' });
      return z.NEVER;
    }
    return canonical;
  });

const businessNameSchema = z.string().trim().min(2, 'Enter the business name').max(120, 'Use at most 120 characters');

/** Strict: a tenant ID or any other field the client tries to set is refused. */
export const createBusinessSchema = z.strictObject({
  name: businessNameSchema,
  timezone: timeZoneSchema.default(NEW_BUSINESS_DEFAULTS.timezone),
});

export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;

export const updateBusinessSchema = z
  .strictObject({
    name: businessNameSchema.optional(),
    timezone: timeZoneSchema.optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined), 'Provide at least one field to update');

export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;

const optionalReasonSchema = z
  .string()
  .trim()
  .max(500, 'Use at most 500 characters')
  .optional()
  .transform((value) => (value === '' ? undefined : value));

export const updateBusinessStatusSchema = z.strictObject({
  status: z.enum(BUSINESS_STATUSES),
  reason: optionalReasonSchema,
});

/** Turns the Website Builder on or off for a business. Strict: the business comes from the URL only. */
export const updateWebsiteAccessSchema = z.strictObject({
  enabled: z.boolean(),
  reason: optionalReasonSchema,
});

export type UpdateWebsiteAccessInput = z.infer<typeof updateWebsiteAccessSchema>;

export type UpdateBusinessStatusInput = z.infer<typeof updateBusinessStatusSchema>;

export const BUSINESS_SORT_FIELDS = ['name', 'createdAt'] as const;

export type BusinessSortField = (typeof BUSINESS_SORT_FIELDS)[number];

export const BUSINESSES_MAX_PAGE_SIZE = 100;

export const listBusinessesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(BUSINESSES_MAX_PAGE_SIZE).default(20),
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  status: z.enum(BUSINESS_STATUSES).optional(),
  sortBy: z.enum(BUSINESS_SORT_FIELDS).default('createdAt'),
  sortOrder: z.enum(SORT_ORDERS).default('desc'),
});

export type ListBusinessesQuery = z.infer<typeof listBusinessesQuerySchema>;

export interface BusinessDto {
  id: string;
  name: string;
  status: BusinessStatus;
  timezone: string;
  currency: Currency;
  bookingTimeStepMinutes: BookingIntervalMinutes;
  /** Whether the business may use the Website Builder (platform-controlled; on unless switched off). */
  websiteAccessEnabled: boolean;
  websiteAccessUpdatedAt: string | null;
  websiteAccessUpdatedBy: UserRef | null;
  /** Active memberships. */
  memberCount: number;
  createdAt: string;
  updatedAt: string;
  createdBy: UserRef | null;
  suspendedAt: string | null;
  suspendedBy: UserRef | null;
  suspendedReason: string | null;
}

// ── Members ────────────────────────────────────────────────────

const optionalNameSchema = z
  .string()
  .trim()
  .max(100, 'Use at most 100 characters')
  .optional()
  .transform((value) => (value === '' ? undefined : value))
  .refine((value) => value === undefined || value.length >= 2, 'Enter the full name');

/**
 * Adds a person to a business. An existing account (matched by email) is linked; otherwise a new account without
 * platform access is created, which needs a full name, and a one-time link is issued for them to set a password.
 */
export const addMemberSchema = z.strictObject({
  email: emailSchema,
  fullName: optionalNameSchema,
  role: z.enum(BUSINESS_ROLES, 'Select a role'),
});

export type AddMemberInput = z.infer<typeof addMemberSchema>;

export const updateMemberSchema = z
  .strictObject({
    role: z.enum(BUSINESS_ROLES, 'Select a role').optional(),
    status: z.enum(MEMBERSHIP_STATUSES).optional(),
  })
  .refine((input) => input.role !== undefined || input.status !== undefined, 'Provide a role or a status');

export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

export interface MemberUser extends UserRef {
  status: 'active' | 'disabled';
  passwordSet: boolean;
}

export interface MembershipDto {
  id: string;
  businessId: string;
  user: MemberUser;
  role: BusinessRole;
  status: MembershipStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: UserRef | null;
}

export interface AddMemberResult {
  membership: MembershipDto;
  /** True when a new account was created for this person. */
  userCreated: boolean;
  /** A one-time password link for a newly created account; null for existing accounts. */
  passwordLink: PasswordLink | null;
}

// ── Ownership transfer ─────────────────────────────────────────

export const OWNERSHIP_TRANSFER_REASON_MAX_LENGTH = 500;

/**
 * A Platform Admin hands a business from one of its active owners to another active member (approved flow): the new
 * owner becomes a Business Owner and the previous owner's membership is disabled, together or not at all. Both
 * memberships are named by id and must belong to the business in the URL. `confirm` must be sent as `true`.
 */
export const transferOwnershipSchema = z
  .strictObject({
    currentOwnerMembershipId: z.string().regex(/^[a-f\d]{24}$/i, 'Select the current owner'),
    newOwnerMembershipId: z.string().regex(/^[a-f\d]{24}$/i, 'Select the new owner'),
    reason: z
      .string()
      .trim()
      .min(5, 'Explain why ownership is being transferred (at least 5 characters)')
      .max(OWNERSHIP_TRANSFER_REASON_MAX_LENGTH, `Use at most ${OWNERSHIP_TRANSFER_REASON_MAX_LENGTH} characters`),
    confirm: z.literal(true, 'Confirm the transfer'),
  })
  .refine((input) => input.currentOwnerMembershipId.toLowerCase() !== input.newOwnerMembershipId.toLowerCase(), {
    path: ['newOwnerMembershipId'],
    message: 'Choose a different member as the new owner',
  });

export type TransferOwnershipInput = z.infer<typeof transferOwnershipSchema>;

export interface OwnershipTransferResult {
  /** The previous owner's membership, now disabled. */
  previousOwner: MembershipDto;
  /** The new owner's membership, now an active Business Owner. */
  newOwner: MembershipDto;
  transferredAt: string;
}
