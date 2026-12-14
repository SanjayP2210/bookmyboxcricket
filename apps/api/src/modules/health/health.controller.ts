import type { RequestHandler } from 'express';
import type { HealthStatus } from '@bookmyboxcricket/shared';
import { getDatabaseStatus } from '../../config/database.js';
import { env } from '../../config/env.js';
import { sendSuccess } from '../../utils/api-response.js';

export const getHealth: RequestHandler = (_req, res) => {
  const database = getDatabaseStatus();
  const health: HealthStatus = {
    status: database === 'connected' ? 'ok' : 'degraded',
    environment: env.NODE_ENV,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database,
  };
  sendSuccess(res, health);
};
