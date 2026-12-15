import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import {
  exportBookings,
  exportCollections,
  exportCustomers,
  exportOutstandingDues,
  getBookings,
  getCollections,
  getCustomersSummary,
  getOutstandingDuesSummary,
  listCustomers,
  listOutstandingDues,
} from './reports.controller.js';

/**
 * Read-only reports of the session's active business. Every route needs reports.read (owners, admins and facility
 * managers; not Staff). Each report has a CSV export of what it shows.
 */
export const reportsRouter: Router = Router();

reportsRouter.use(requireDatabase, noStore, requireAuth, requireTenant, requirePermission('reports.read'));

reportsRouter.get('/collections', getCollections);
reportsRouter.get('/collections/export', exportCollections);
reportsRouter.get('/bookings', getBookings);
reportsRouter.get('/bookings/export', exportBookings);
reportsRouter.get('/outstanding-dues', listOutstandingDues);
reportsRouter.get('/outstanding-dues/summary', getOutstandingDuesSummary);
reportsRouter.get('/outstanding-dues/export', exportOutstandingDues);
reportsRouter.get('/customers', listCustomers);
reportsRouter.get('/customers/summary', getCustomersSummary);
reportsRouter.get('/customers/export', exportCustomers);
