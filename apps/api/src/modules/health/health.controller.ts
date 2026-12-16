import type { RequestHandler } from 'express';
import type { HealthStatus } from '@bookmyboxcricket/shared';
import { ensureDatabaseConnected, getDatabaseStatus } from '../../config/database.js';
import { env } from '../../config/env.js';
import { sendSuccess } from '../../utils/api-response.js';

/** Waits for a connection attempt, so the answer is the real state and no attempt is left to a suspended instance. */
export const getHealth: RequestHandler = async (_req, res) => {
  try {
    await ensureDatabaseConnected();
  } catch (error) {
    console.error('[db] Connection attempt failed', error);
  }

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
