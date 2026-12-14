import { Router } from 'express';
import { healthRouter } from '../modules/health/health.routes.js';

/** Mounts every v1 module router. Register new domain modules here. */
export const apiV1Router: Router = Router();

apiV1Router.use('/health', healthRouter);
