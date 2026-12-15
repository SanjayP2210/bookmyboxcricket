import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import { downloadTemplate, previewFile, readUploadedFile } from './booking-imports.controller.js';

/**
 * Booking import preparation: templates and file previews, which save nothing. Importing is for business owners and
 * admins (approved 2026-12-14), so every route needs the session's active business and its `bookings.import`
 * permission.
 */
export const bookingImportsRouter: Router = Router();

bookingImportsRouter.use(requireDatabase, noStore, requireAuth, requireTenant, requirePermission('bookings.import'));

bookingImportsRouter.get('/templates/:format', downloadTemplate);
// The upload is read only after the session, CSRF token, business and permission have been checked.
bookingImportsRouter.post('/preview', readUploadedFile, previewFile);
