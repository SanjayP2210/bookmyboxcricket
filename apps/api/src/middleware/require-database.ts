import type { RequestHandler } from 'express';
import { ensureDatabaseConnected, getDatabaseStatus } from '../config/database.js';
import { AppError } from '../utils/app-error.js';
import { describeError, logEvent } from '../utils/logger.js';

/**
 * Lets a request through once the database is connected, connecting again if an earlier attempt failed, so an
 * instance recovers without a redeploy. Answers 503 when there is no database or it cannot be reached.
 */
export const requireDatabase: RequestHandler = async (req, _res, next) => {
  if (getDatabaseStatus() === 'not_configured') {
    throw AppError.serviceUnavailable('The service is unavailable because the database is not configured.');
  }
  try {
    await ensureDatabaseConnected();
  } catch (error) {
    logEvent('error', 'db.connection_failed', { requestId: req.requestId, error: describeError(error) });
    throw AppError.databaseUnavailable();
  }
  next();
};
