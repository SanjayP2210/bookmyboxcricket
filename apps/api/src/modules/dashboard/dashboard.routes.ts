import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import { getDashboard } from './dashboard.controller.js';

/**
 * The session's active business at a glance. Booking counts need bookings.read; money figures and payment activity
 * are added only for payments.read (not Staff).
 */
export const dashboardRouter: Router = Router();

dashboardRouter.use(requireDatabase, noStore, requireAuth, requireTenant);

dashboardRouter.get('/', requirePermission('bookings.read'), getDashboard);
