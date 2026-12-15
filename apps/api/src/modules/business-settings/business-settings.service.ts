import {
  resolveBookingInterval,
  resolveFirstSlotTime,
  type BusinessSettingsDto,
  type UpdateBusinessSettingsInput,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Business } from '../businesses/businesses.model.js';

/**
 * The caller's own business settings. The business is always the session's tenant. Changing the booking slots affects
 * only bookings made, rescheduled or imported afterwards: existing bookings and payments are never touched.
 */

async function loadSettings(tenantId: Types.ObjectId): Promise<BusinessSettingsDto> {
  const business = await Business.findById(tenantId).select('bookingTimeStepMinutes bookingFirstSlotTime').lean();
  if (!business) throw AppError.notFound('Business not found');
  return {
    bookingTimeStepMinutes: resolveBookingInterval(business.bookingTimeStepMinutes),
    bookingFirstSlotTime: resolveFirstSlotTime(business.bookingFirstSlotTime),
  };
}

export function getBusinessSettings(tenant: TenantContext): Promise<BusinessSettingsDto> {
  return loadSettings(tenant.tenantId);
}

export async function updateBusinessSettings(
  tenant: TenantContext,
  actorId: string,
  input: UpdateBusinessSettingsInput,
  context: RequestContext,
): Promise<BusinessSettingsDto> {
  const current = await loadSettings(tenant.tenantId);
  const interval = input.bookingTimeStepMinutes ?? current.bookingTimeStepMinutes;
  const firstSlot = input.bookingFirstSlotTime ?? current.bookingFirstSlotTime;
  // Only what changes is saved and audited, so two people changing different settings do not undo each other.
  const changes: Partial<BusinessSettingsDto> = {};
  const details: Record<string, { from: string | number; to: string | number }> = {};
  if (interval !== current.bookingTimeStepMinutes) {
    changes.bookingTimeStepMinutes = interval;
    details.bookingTimeStepMinutes = { from: current.bookingTimeStepMinutes, to: interval };
  }
  if (firstSlot !== current.bookingFirstSlotTime) {
    changes.bookingFirstSlotTime = firstSlot;
    details.bookingFirstSlotTime = { from: current.bookingFirstSlotTime, to: firstSlot };
  }
  if (Object.keys(changes).length === 0) return current;

  await Business.updateOne(
    { _id: tenant.tenantId },
    { $set: { ...changes, updatedBy: new Types.ObjectId(actorId) } },
    { runValidators: true },
  );
  await recordAudit({
    action: 'business.settings_updated',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'business', id: tenant.tenantId },
    details,
    context,
  });
  return loadSettings(tenant.tenantId);
}
