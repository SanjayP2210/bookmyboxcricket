import {
  facilityNameKey,
  type CreateFacilityInput,
  type FacilityDto,
  type ListFacilitiesQuery,
  type UpdateFacilityInput,
  type UpdateFacilityStatusInput,
} from '@bookmyboxcricket/shared';
import { Types, type QueryFilter } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Facility, type FacilityRecord } from './facilities.model.js';

/**
 * Facilities of the caller's business. Every query filters on the session's tenantId, including loads by id: another
 * business's facility is "not found", never visible.
 */

const DUPLICATE_NAME_MESSAGE = 'A facility with this name already exists';
/** A sanity bound: businesses run a handful of grounds, so the list is not paginated. */
const MAX_FACILITIES_LISTED = 500;

type FacilityLean = FacilityRecord & { _id: Types.ObjectId };

function toFacilityDto(facility: FacilityLean): FacilityDto {
  return {
    id: facility._id.toString(),
    name: facility.name,
    sport: facility.sport,
    status: facility.status,
    createdAt: facility.createdAt.toISOString(),
    updatedAt: facility.updatedAt.toISOString(),
  };
}

async function loadFacilityOrThrow(tenantId: Types.ObjectId, id: string) {
  const facility = await Facility.findOne({ _id: id, tenantId });
  if (!facility) throw AppError.notFound('Facility not found');
  return facility;
}

async function assertNameAvailable(tenantId: Types.ObjectId, nameKey: string, exceptId?: Types.ObjectId) {
  const clash = await Facility.exists({ tenantId, nameKey, ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
  if (clash) throw AppError.validation([{ path: 'name', message: DUPLICATE_NAME_MESSAGE }], DUPLICATE_NAME_MESSAGE);
}

function auditFacility(
  tenant: TenantContext,
  actorId: string,
  action: 'facility.created' | 'facility.updated' | 'facility.status_changed',
  facilityId: Types.ObjectId,
  details: Record<string, unknown>,
  context: RequestContext,
) {
  return recordAudit({
    action,
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'facility', id: facilityId },
    details,
    context,
  });
}

export async function listFacilities(tenant: TenantContext, query: ListFacilitiesQuery): Promise<FacilityDto[]> {
  const filter: QueryFilter<FacilityRecord> = { tenantId: tenant.tenantId };
  if (query.status) filter.status = query.status;
  const facilities = await Facility.find(filter).sort({ nameKey: 1, _id: 1 }).limit(MAX_FACILITIES_LISTED).lean<FacilityLean[]>();
  return facilities.map(toFacilityDto);
}

export async function getFacility(tenant: TenantContext, id: string): Promise<FacilityDto> {
  const facility = await Facility.findOne({ _id: id, tenantId: tenant.tenantId }).lean<FacilityLean>();
  if (!facility) throw AppError.notFound('Facility not found');
  return toFacilityDto(facility);
}

export async function createFacility(
  tenant: TenantContext,
  actorId: string,
  input: CreateFacilityInput,
  context: RequestContext,
): Promise<FacilityDto> {
  const nameKey = facilityNameKey(input.name);
  await assertNameAvailable(tenant.tenantId, nameKey);
  const actor = new Types.ObjectId(actorId);
  const facility = await Facility.create({
    tenantId: tenant.tenantId,
    name: input.name,
    nameKey,
    sport: input.sport,
    status: 'active',
    createdBy: actor,
    updatedBy: actor,
  });
  await auditFacility(tenant, actorId, 'facility.created', facility._id, { name: facility.name }, context);
  return getFacility(tenant, facility.id);
}

export async function updateFacility(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: UpdateFacilityInput,
  context: RequestContext,
): Promise<FacilityDto> {
  const facility = await loadFacilityOrThrow(tenant.tenantId, id);
  const changedFields: string[] = [];

  if (input.name !== undefined && input.name !== facility.name) {
    const nameKey = facilityNameKey(input.name);
    if (nameKey !== facility.nameKey) await assertNameAvailable(tenant.tenantId, nameKey, facility._id);
    facility.name = input.name;
    facility.nameKey = nameKey;
    changedFields.push('name');
  }
  if (input.sport !== undefined && input.sport !== facility.sport) {
    facility.sport = input.sport;
    changedFields.push('sport');
  }
  if (changedFields.length === 0) return getFacility(tenant, id);

  facility.updatedBy = new Types.ObjectId(actorId);
  await facility.save();
  await auditFacility(tenant, actorId, 'facility.updated', facility._id, { fields: changedFields }, context);
  return getFacility(tenant, id);
}

/** Inactive facilities take no new bookings; existing bookings and history are kept. */
export async function setFacilityStatus(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: UpdateFacilityStatusInput,
  context: RequestContext,
): Promise<FacilityDto> {
  const facility = await loadFacilityOrThrow(tenant.tenantId, id);
  if (facility.status === input.status) return getFacility(tenant, id);

  const from = facility.status;
  facility.status = input.status;
  facility.updatedBy = new Types.ObjectId(actorId);
  await facility.save();
  await auditFacility(tenant, actorId, 'facility.status_changed', facility._id, { from, to: input.status }, context);
  return getFacility(tenant, id);
}
