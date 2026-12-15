import {
  resolveBookingInterval,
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
 * The caller's own business settings. The business is always the session's tenant. Changing the booking interval
 * affects only bookings made, rescheduled or imported afterwards: existing bookings and payments are never touched.
 */

async function loadSettings(tenantId: Types.ObjectId): Promise<BusinessSettingsDto> {
  const business = await Business.findById(tenantId).select('bookingTimeStepMinutes').lean();
  if (!business) throw AppError.notFound('Business not found');
  return { bookingTimeStepMinutes: resolveBookingInterval(business.bookingTimeStepMinutes) };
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
  const { bookingTimeStepMinutes } = input;
  if (bookingTimeStepMinutes === current.bookingTimeStepMinutes) return current;

  await Business.updateOne(
    { _id: tenant.tenantId },
    { $set: { bookingTimeStepMinutes, updatedBy: new Types.ObjectId(actorId) } },
    { runValidators: true },
  );
  await recordAudit({
    action: 'business.settings_updated',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'business', id: tenant.tenantId },
    details: { bookingTimeStepMinutes: { from: current.bookingTimeStepMinutes, to: bookingTimeStepMinutes } },
    context,
  });
  return loadSettings(tenant.tenantId);
}
