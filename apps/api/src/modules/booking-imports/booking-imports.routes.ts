import { Router } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { downloadTemplate, previewFile, readUploadedFile } from './booking-imports.controller.js';

/**
 * Booking import preparation: templates and file previews. Neither reads nor writes tenant data, so they require a
 * signed-in user only. Importing itself must add requirePermission('bookings.import') (business owners and admins,
 * through a membership) once memberships exist.
 */
export const bookingImportsRouter: Router = Router();

bookingImportsRouter.use(requireDatabase, noStore, requireAuth);

bookingImportsRouter.get('/templates/:format', downloadTemplate);
// The upload is read only after the session (and CSRF token) has been checked.
bookingImportsRouter.post('/preview', readUploadedFile, previewFile);
