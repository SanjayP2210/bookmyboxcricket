import { z } from 'zod';
import { emailSchema } from './auth.js';
import { optionalMobileNumberSchema } from './phone.js';
import { SORT_ORDERS, type UserRef } from './users.js';

/**
 * A customer of one business (approved 2026-12-15): a name is required; mobile, email and notes are optional. Names
 * may repeat. A mobile number is unique within the business while any customer, archived or not, holds it.
 * Customers are archived, never deleted, so their history is kept.
 */
export const CUSTOMER_STATUSES = ['active', 'archived'] as const;

export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const CUSTOMER_STATUS_LABELS: Record<CustomerStatus, string> = {
  active: 'Active',
  archived: 'Archived',
};

export const CUSTOMER_NAME_MAX_LENGTH = 100;
export const CUSTOMER_NOTES_MAX_LENGTH = 1000;

/** Trimmed, with runs of whitespace collapsed: how a customer name is stored and displayed. */
export function cleanCustomerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

const customerNameSchema = z
  .string()
  .transform(cleanCustomerName)
  .pipe(
    z
      .string()
      .min(2, 'Enter the customer’s name')
      .max(CUSTOMER_NAME_MAX_LENGTH, `Use at most ${CUSTOMER_NAME_MAX_LENGTH} characters`),
  );

/** Optional email: blank means none. */
const optionalEmailSchema = z
  .string()
  .nullable()
  .transform((value) => (value === null || value.trim() === '' ? null : value))
  .pipe(emailSchema.nullable());

const optionalNotesSchema = z
  .string()
  .max(CUSTOMER_NOTES_MAX_LENGTH + 100)
  .nullable()
  .transform((value) => (value === null || value.trim() === '' ? null : value.trim()))
  .pipe(z.string().max(CUSTOMER_NOTES_MAX_LENGTH, `Use at most ${CUSTOMER_NOTES_MAX_LENGTH} characters`).nullable());

/** Strict: a tenant ID, status or any other field the client tries to set is refused. */
export const createCustomerSchema = z.strictObject({
  name: customerNameSchema,
  mobile: optionalMobileNumberSchema.default(null),
  email: optionalEmailSchema.default(null),
  notes: optionalNotesSchema.default(null),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const updateCustomerSchema = z
  .strictObject({
    name: customerNameSchema.optional(),
    mobile: optionalMobileNumberSchema.optional(),
    email: optionalEmailSchema.optional(),
    notes: optionalNotesSchema.optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined), 'Provide at least one field to update');

export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const updateCustomerStatusSchema = z.strictObject({
  status: z.enum(CUSTOMER_STATUSES),
});

export type UpdateCustomerStatusInput = z.infer<typeof updateCustomerStatusSchema>;

/** The list shows active customers unless asked otherwise. */
export const CUSTOMER_STATUS_FILTERS = ['active', 'archived', 'all'] as const;

export type CustomerStatusFilter = (typeof CUSTOMER_STATUS_FILTERS)[number];

export const CUSTOMER_SORT_FIELDS = ['name', 'createdAt'] as const;

export type CustomerSortField = (typeof CUSTOMER_SORT_FIELDS)[number];

export const CUSTOMERS_MAX_PAGE_SIZE = 100;

export const listCustomersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(CUSTOMERS_MAX_PAGE_SIZE).default(20),
  /** Matches names, or mobile numbers in any format ("98765", "+91 98765 43210"). */
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  status: z.enum(CUSTOMER_STATUS_FILTERS).default('active'),
  sortBy: z.enum(CUSTOMER_SORT_FIELDS).default('name'),
  sortOrder: z.enum(SORT_ORDERS).default('asc'),
});

export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;

export interface CustomerDto {
  id: string;
  name: string;
  /** Normalised (see `normalizeMobileNumber`); display it with `formatMobileNumber`. */
  mobile: string | null;
  email: string | null;
  notes: string | null;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: UserRef | null;
  updatedBy: UserRef | null;
  archivedAt: string | null;
  archivedBy: UserRef | null;
}
