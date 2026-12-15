import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import { getBusinessSettings, updateBusinessSettings } from './business-settings.controller.js';

/**
 * Settings of the session's active business (e.g. its booking interval). Every member may read them; only Owners and
 * Admins (`settings.manage`) may change them. The business comes only from the session, never from the request.
 */
export const businessSettingsRouter: Router = Router();

businessSettingsRouter.use(requireDatabase, noStore, requireAuth, requireTenant);

businessSettingsRouter.get('/', getBusinessSettings);
businessSettingsRouter.patch('/', requirePermission('settings.manage'), updateBusinessSettings);
