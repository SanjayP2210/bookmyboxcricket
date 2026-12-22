import type { RequestHandler } from 'express';
import type { HealthStatus } from '@bookmyboxcricket/shared';
import { ensureDatabaseConnected, getDatabaseStatus, pingDatabase } from '../../config/database.js';
import { env } from '../../config/env.js';
import { sendSuccess } from '../../utils/api-response.js';
import { AppError } from '../../utils/app-error.js';
import { describeError, logEvent } from '../../utils/logger.js';

/**
 * Informational status for the app's own header badge, which treats any 200 as "the API is reachable". Waits for a
 * connection attempt, so the answer is the real state and no attempt is left to a suspended instance. Always 200, even
 * when degraded: monitors should use `/health/ready` instead.
 */
export const getHealth: RequestHandler = async (req, res) => {
  try {
    await ensureDatabaseConnected();
  } catch (error) {
    logEvent('error', 'db.connection_failed', { requestId: req.requestId, error: describeError(error) });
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

/**
 * Liveness: the process is up and answering. Does not touch the database, so a database outage never makes a platform
 * restart a healthy API. Always 200.
 */
export const getLive: RequestHandler = (_req, res) => {
  sendSuccess(res, { status: 'ok', uptimeSeconds: Math.round(process.uptime()), timestamp: new Date().toISOString() });
};

/**
 * Readiness: the API can serve requests, which needs the database. 200 only if the database answers a real ping,
 * otherwise 503, so an uptime monitor can alert on the status code alone.
 */
export const getReady: RequestHandler = async (req, res) => {
  try {
    await ensureDatabaseConnected();
  } catch (error) {
    logEvent('error', 'db.connection_failed', { requestId: req.requestId, error: describeError(error) });
  }
  if (!(await pingDatabase())) throw AppError.databaseUnavailable();
  const health: HealthStatus = {
    status: 'ok',
    environment: env.NODE_ENV,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database: getDatabaseStatus(),
  };
  sendSuccess(res, health);
};
