import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import { listPayments } from './payments.controller.js';

/**
 * Payment records across every booking of the session's active business. Read-only: payments, refunds and voids are
 * recorded on the booking (`/bookings/:id/...`). Needs payments.read, which Staff do not have.
 */
export const paymentsRouter: Router = Router();

paymentsRouter.use(requireDatabase, noStore, requireAuth, requireTenant);

paymentsRouter.get('/', requirePermission('payments.read'), listPayments);
