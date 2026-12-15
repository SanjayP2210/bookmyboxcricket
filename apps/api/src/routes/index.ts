import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes.js';
import { bookingImportsRouter } from '../modules/booking-imports/booking-imports.routes.js';
import { bookingsRouter } from '../modules/bookings/bookings.routes.js';
import { businessSettingsRouter } from '../modules/business-settings/business-settings.routes.js';
import { customersRouter } from '../modules/customers/customers.routes.js';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes.js';
import { facilitiesRouter } from '../modules/facilities/facilities.routes.js';
import { healthRouter } from '../modules/health/health.routes.js';
import { paymentsRouter } from '../modules/payments/payments.routes.js';
import { platformRouter } from '../modules/platform/platform.routes.js';
import { reportsRouter } from '../modules/reports/reports.routes.js';

/** Mounts every v1 module router. Register new domain modules here. */
export const apiV1Router: Router = Router();

apiV1Router.use('/health', healthRouter);
apiV1Router.use('/auth', authRouter);
apiV1Router.use('/platform', platformRouter);
apiV1Router.use('/booking-imports', bookingImportsRouter);
// Business modules: scoped to the session's active business.
apiV1Router.use('/business-settings', businessSettingsRouter);
apiV1Router.use('/facilities', facilitiesRouter);
apiV1Router.use('/customers', customersRouter);
apiV1Router.use('/bookings', bookingsRouter);
apiV1Router.use('/payments', paymentsRouter);
apiV1Router.use('/dashboard', dashboardRouter);
apiV1Router.use('/reports', reportsRouter);
