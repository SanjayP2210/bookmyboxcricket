import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import {
  createFacility,
  getFacility,
  listFacilities,
  updateFacility,
  updateFacilityStatus,
} from './facilities.controller.js';

/** Facilities of the session's active business. Tenant context comes only from the session. */
export const facilitiesRouter: Router = Router();

facilitiesRouter.use(requireDatabase, noStore, requireAuth, requireTenant);

const canRead = requirePermission('facilities.read');
const canManage = requirePermission('facilities.manage');

facilitiesRouter.get('/', canRead, listFacilities);
facilitiesRouter.post('/', canManage, createFacility);
facilitiesRouter.get('/:id', canRead, getFacility);
facilitiesRouter.patch('/:id', canManage, updateFacility);
facilitiesRouter.patch('/:id/status', canManage, updateFacilityStatus);
