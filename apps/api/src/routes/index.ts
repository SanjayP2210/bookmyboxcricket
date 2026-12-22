import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes.js';
import { bookingImportsRouter } from '../modules/booking-imports/booking-imports.routes.js';
import { bookingsRouter } from '../modules/bookings/bookings.routes.js';
import { businessSettingsRouter } from '../modules/business-settings/business-settings.routes.js';
import { cspReportsRouter } from '../modules/csp-reports/csp-reports.routes.js';
import { customersRouter } from '../modules/customers/customers.routes.js';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes.js';
import { facilitiesRouter } from '../modules/facilities/facilities.routes.js';
import { healthRouter } from '../modules/health/health.routes.js';
import { paymentsRouter } from '../modules/payments/payments.routes.js';
import { platformRouter } from '../modules/platform/platform.routes.js';
import { publicSiteRouter, publicWebsitesRouter } from '../modules/public-websites/public-websites.routes.js';
import { siteHostGuard } from '../middleware/site-host-guard.js';
import { reportsRouter } from '../modules/reports/reports.routes.js';
import { websitesRouter } from '../modules/websites/websites.routes.js';

/** Mounts every v1 module router. Register new domain modules here. */
export const apiV1Router: Router = Router();

// First: a business website's own hostname reaches nothing but that website.
apiV1Router.use(siteHostGuard);
apiV1Router.use('/health', healthRouter);
apiV1Router.use('/auth', authRouter);
apiV1Router.use('/platform', platformRouter);
// Public, read-only, no session: only published data, rate limited.
apiV1Router.use('/public/websites', publicWebsitesRouter);
// The website of the request's own host (boundarybox.bookmybox.in).
apiV1Router.use('/public/site', publicSiteRouter);
// Browsers report Content-Security-Policy violations here (see docs/security-headers-and-csp.md).
apiV1Router.use('/csp-report', cspReportsRouter);
apiV1Router.use('/booking-imports', bookingImportsRouter);
// Business modules: scoped to the session's active business.
apiV1Router.use('/business-settings', businessSettingsRouter);
apiV1Router.use('/facilities', facilitiesRouter);
apiV1Router.use('/customers', customersRouter);
apiV1Router.use('/bookings', bookingsRouter);
apiV1Router.use('/payments', paymentsRouter);
apiV1Router.use('/dashboard', dashboardRouter);
apiV1Router.use('/reports', reportsRouter);
apiV1Router.use('/business/website', websitesRouter);
