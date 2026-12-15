import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes.js';
import { bookingImportsRouter } from '../modules/booking-imports/booking-imports.routes.js';
import { healthRouter } from '../modules/health/health.routes.js';
import { platformRouter } from '../modules/platform/platform.routes.js';

/** Mounts every v1 module router. Register new domain modules here. */
export const apiV1Router: Router = Router();

apiV1Router.use('/health', healthRouter);
apiV1Router.use('/auth', authRouter);
apiV1Router.use('/platform', platformRouter);
apiV1Router.use('/booking-imports', bookingImportsRouter);
