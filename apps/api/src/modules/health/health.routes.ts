import { Router } from 'express';
import { noStore } from '../../middleware/no-store.js';
import { getHealth, getLive, getReady } from './health.controller.js';

export const healthRouter: Router = Router();

healthRouter.get('/', getHealth);
// For monitors: liveness never touches the database; readiness needs it and answers 503 without it.
healthRouter.get('/live', noStore, getLive);
healthRouter.get('/ready', noStore, getReady);
