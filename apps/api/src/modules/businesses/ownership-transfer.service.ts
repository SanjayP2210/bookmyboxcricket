import type { AuthUser, OwnershipTransferResult, TransferOwnershipInput } from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { Membership } from '../memberships/memberships.model.js';
import { User } from '../users/users.model.js';
import { Business } from './businesses.model.js';
import { getMembership } from './businesses.service.js';

/**
 * Business ownership transfer (approved flow), by a Platform Admin only. The new owner, an active member of the same
 * business, becomes a Business Owner and the previous owner's membership is disabled, in one transaction with its
 * audit entry: all of it happens or none of it. Only the two memberships change; the business's bookings, customers,
 * payments and website belong to the business and are untouched.
 */

const invalid = (path: keyof TransferOwnershipInput, message: string) => AppError.validation([{ path, message }], message);

export async function transferOwnership(
  actor: AuthUser,
  businessId: string,
  input: TransferOwnershipInput,
  context: RequestContext,
): Promise<OwnershipTransferResult> {
  const actorId = new Types.ObjectId(actor.id);
  const transferredAt = new Date();

  const { tenantId, previousId, newId } = await runInTransaction(async (session) => {
    const business = await Business.findById(businessId).select('_id').session(session).lean();
    if (!business) throw AppError.notFound('Business not found');
    const tenantId = business._id;

    // Both memberships are looked up inside this business only: a membership of another business is "not a member".
    const current = await Membership.findOne({ _id: input.currentOwnerMembershipId, tenantId }).session(session).lean();
    if (!current) throw invalid('currentOwnerMembershipId', 'The current owner is not a member of this business.');
    if (current.role !== 'BUSINESS_OWNER' || current.status !== 'active') {
      throw invalid('currentOwnerMembershipId', 'Only an active Business Owner can hand over ownership.');
    }

    const next = await Membership.findOne({ _id: input.newOwnerMembershipId, tenantId }).session(session).lean();
    if (!next) throw invalid('newOwnerMembershipId', 'The new owner must be a member of this business.');
    if (next.status !== 'active') throw invalid('newOwnerMembershipId', 'The new owner must be an active member of this business.');
    if (next.userId.equals(current.userId)) throw invalid('newOwnerMembershipId', 'Choose a different member as the new owner.');
    const nextUser = await User.findById(next.userId).select('status').session(session).lean();
    if (!nextUser || nextUser.status !== 'active') {
      throw invalid('newOwnerMembershipId', 'The new owner’s account is disabled. Enable it first.');
    }

    // Each write matches only the state checked above; a concurrent change makes the whole transfer fail.
    const promoted = await Membership.updateOne(
      { _id: next._id, tenantId, status: 'active' },
      { $set: { role: 'BUSINESS_OWNER', updatedBy: actorId } },
      { session },
    );
    const disabled = await Membership.updateOne(
      { _id: current._id, tenantId, role: 'BUSINESS_OWNER', status: 'active' },
      { $set: { status: 'disabled', updatedBy: actorId } },
      { session },
    );
    if (promoted.matchedCount !== 1 || disabled.matchedCount !== 1) {
      throw AppError.conflict('The members changed in the meantime. Reload and try again.');
    }

    await recordAudit({
      action: 'business.ownership_transferred',
      actorId,
      targetUserId: next.userId,
      tenantId,
      target: { type: 'business', id: tenantId },
      details: {
        source: 'platform',
        reason: input.reason,
        previousOwnerUserId: current.userId.toString(),
        previousOwnerMembershipId: current._id.toString(),
        newOwnerUserId: next.userId.toString(),
        newOwnerMembershipId: next._id.toString(),
        newOwnerPreviousRole: next.role,
        transferredAt: transferredAt.toISOString(),
      },
      context,
      session,
    });
    return { tenantId, previousId: current._id, newId: next._id };
  });

  const [previousOwner, newOwner] = await Promise.all([getMembership(tenantId, previousId), getMembership(tenantId, newId)]);
  return { previousOwner, newOwner, transferredAt: transferredAt.toISOString() };
}
