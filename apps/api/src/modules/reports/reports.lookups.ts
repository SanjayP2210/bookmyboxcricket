import {
  localDayRange,
  REPORT_EXPORT_MAX_ROWS,
  type PaginationMeta,
  type ReportCustomerRef,
  type ReportFacilityRef,
} from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Customer } from '../customers/customers.model.js';
import { Facility } from '../facilities/facilities.model.js';

/** UTC bounds of a local from–to range (both inclusive) in the business's timezone. */
export function periodBounds(tenant: TenantContext, range: { from: string; to: string }): { $gte: Date; $lt: Date } {
  const timeZone = tenant.business.timezone;
  return { $gte: localDayRange(range.from, timeZone).start, $lt: localDayRange(range.to, timeZone).end };
}

const unique = (ids: readonly Types.ObjectId[]) => [...new Map(ids.map((id) => [id.toString(), id])).values()];

/** Names of the business's facilities with these ids. Another business's ids find nothing. */
export async function facilityRefs(tenant: TenantContext, ids: readonly Types.ObjectId[]): Promise<Map<string, ReportFacilityRef>> {
  if (ids.length === 0) return new Map();
  const facilities = await Facility.find({ tenantId: tenant.tenantId, _id: { $in: unique(ids) } })
    .select('name')
    .lean();
  return new Map(facilities.map((facility) => [facility._id.toString(), { id: facility._id.toString(), name: facility.name }]));
}

/** Names and mobiles of the business's customers with these ids. */
export async function customerRefs(tenant: TenantContext, ids: readonly Types.ObjectId[]): Promise<Map<string, ReportCustomerRef>> {
  if (ids.length === 0) return new Map();
  const customers = await Customer.find({ tenantId: tenant.tenantId, _id: { $in: unique(ids) } })
    .select('name mobile')
    .lean();
  return new Map(
    customers.map((customer) => [customer._id.toString(), { id: customer._id.toString(), name: customer.name, mobile: customer.mobile ?? null }]),
  );
}

// Facilities and customers are never deleted; the fallbacks only guard against inconsistent data.
export const unknownFacility = (id: Types.ObjectId | null | undefined): ReportFacilityRef => ({
  id: id?.toString() ?? '',
  name: 'Unknown facility',
});

export function paginationMeta(page: number, pageSize: number, totalItems: number): PaginationMeta {
  return { page, pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / pageSize)) };
}

/** Exports read one row past the cap to tell a full export from a truncated one, and refuse the latter. */
export const EXPORT_READ_LIMIT = REPORT_EXPORT_MAX_ROWS + 1;

export function assertExportSize(rows: number): void {
  if (rows > REPORT_EXPORT_MAX_ROWS) {
    throw AppError.badRequest(`This export has more than ${REPORT_EXPORT_MAX_ROWS} rows. Narrow the filters and try again.`);
  }
}
