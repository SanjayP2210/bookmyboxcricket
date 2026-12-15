import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import {
  checkFile,
  confirmImport,
  downloadFailedRows,
  downloadTemplate,
  getImport,
  listImportRows,
  listImports,
  previewFile,
  processImport,
  readUploadedFile,
} from './booking-imports.controller.js';

/**
 * Booking imports. Importing is for business owners and admins (approved 2026-12-14), so every route needs a
 * signed-in session (with its CSRF token on writes), the session's active business (an active membership in an
 * active business) and its `bookings.import` permission. The business comes only from the session; every query is
 * scoped to it.
 */
export const bookingImportsRouter: Router = Router();

bookingImportsRouter.use(requireDatabase, noStore, requireAuth, requireTenant, requirePermission('bookings.import'));

bookingImportsRouter.get('/templates/:format', downloadTemplate);
// Uploads are read only after the session, CSRF token, business and permission have been checked.
bookingImportsRouter.post('/preview', readUploadedFile, previewFile);
bookingImportsRouter.post('/check', readUploadedFile, checkFile);
bookingImportsRouter.get('/', listImports);
bookingImportsRouter.post('/', readUploadedFile, confirmImport);
bookingImportsRouter.get('/:id', getImport);
bookingImportsRouter.get('/:id/rows', listImportRows);
bookingImportsRouter.get('/:id/failed-rows.csv', downloadFailedRows);
bookingImportsRouter.post('/:id/process', processImport);
