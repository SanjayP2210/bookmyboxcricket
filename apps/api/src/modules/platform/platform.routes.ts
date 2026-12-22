import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { businessesRouter } from '../businesses/businesses.routes.js';
import { platformWebsitesRouter } from '../platform-websites/platform-websites.routes.js';
import { usersRouter } from '../users/users.routes.js';
import { getDashboard } from './platform.controller.js';

/** Platform administration. Every route requires a signed-in user; each route checks its own permission. */
export const platformRouter: Router = Router();

platformRouter.use(requireDatabase, noStore, requireAuth);

platformRouter.get('/dashboard', requirePermission('platform.dashboard.read'), getDashboard);
platformRouter.use('/users', usersRouter);
platformRouter.use('/businesses', businessesRouter);
platformRouter.use('/websites', platformWebsitesRouter);
