import { z } from 'zod';
import { SPORTS, type Sport } from './sports.js';

/** A ground or box a business operates. Bookings are made against a facility. */
export const FACILITY_STATUSES = ['active', 'inactive'] as const;

export type FacilityStatus = (typeof FACILITY_STATUSES)[number];

export const FACILITY_STATUS_LABELS: Record<FacilityStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
};

/** Same limit as the import's "Ground Name" column, so every facility name can be matched by an import. */
export const FACILITY_NAME_MAX_LENGTH = 100;

/** Trimmed, with runs of whitespace collapsed: how a facility name is stored and displayed. */
export function cleanFacilityName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** The key that makes facility names unique within a business, ignoring case and spacing ("Box  A" = "box a"). */
export function facilityNameKey(name: string): string {
  return cleanFacilityName(name).toLowerCase();
}

const facilityNameSchema = z
  .string()
  .transform(cleanFacilityName)
  .pipe(z.string().min(1, 'Enter the facility name').max(FACILITY_NAME_MAX_LENGTH, `Use at most ${FACILITY_NAME_MAX_LENGTH} characters`));

/** Strict: a tenant ID or any other field the client tries to set is refused. */
export const createFacilitySchema = z.strictObject({
  name: facilityNameSchema,
  sport: z.enum(SPORTS, 'Select a sport'),
});

export type CreateFacilityInput = z.infer<typeof createFacilitySchema>;

export const updateFacilitySchema = z
  .strictObject({
    name: facilityNameSchema.optional(),
    sport: z.enum(SPORTS, 'Select a sport').optional(),
  })
  .refine((input) => input.name !== undefined || input.sport !== undefined, 'Provide at least one field to update');

export type UpdateFacilityInput = z.infer<typeof updateFacilitySchema>;

export const updateFacilityStatusSchema = z.strictObject({
  status: z.enum(FACILITY_STATUSES),
});

export type UpdateFacilityStatusInput = z.infer<typeof updateFacilityStatusSchema>;

export const listFacilitiesQuerySchema = z.object({
  status: z.enum(FACILITY_STATUSES).optional(),
});

export type ListFacilitiesQuery = z.infer<typeof listFacilitiesQuerySchema>;

export interface FacilityDto {
  id: string;
  name: string;
  sport: Sport;
  status: FacilityStatus;
  createdAt: string;
  updatedAt: string;
}
