import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { API_V1_PREFIX } from '@bookmyboxcricket/shared';
import { env } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { requestId } from './middleware/request-id.js';
import { notFoundHandler } from './middleware/not-found.js';
import { apiV1Router } from './routes/index.js';

export interface CreateAppOptions {
  /** Origins allowed to call the API cross-origin. Same-origin requests never need to be listed. */
  corsOrigins?: string[];
}

export function createApp({ corsOrigins = env.CORS_ORIGINS }: CreateAppOptions = {}): Express {
  const app = express();

  // Behind one trusted proxy, take the client IP it appended to X-Forwarded-For (rate limiting, audit logs).
  app.set('trust proxy', env.TRUST_PROXY ? 1 : false);

  app.use(requestId);
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true }));
  app.use(express.json({ limit: '100kb' }));

  app.use(API_V1_PREFIX, apiV1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
