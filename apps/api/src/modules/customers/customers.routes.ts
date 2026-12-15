import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import {
  createCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
  updateCustomerStatus,
} from './customers.controller.js';

/**
 * Customers of the session's active business. Tenant context comes only from the session. Staff may add customers
 * (customers.create); editing, archiving and reactivating need customers.manage.
 */
export const customersRouter: Router = Router();

customersRouter.use(requireDatabase, noStore, requireAuth, requireTenant);

customersRouter.get('/', requirePermission('customers.read'), listCustomers);
customersRouter.post('/', requirePermission('customers.create'), createCustomer);
customersRouter.get('/:id', requirePermission('customers.read'), getCustomer);
customersRouter.patch('/:id', requirePermission('customers.manage'), updateCustomer);
customersRouter.patch('/:id/status', requirePermission('customers.manage'), updateCustomerStatus);
