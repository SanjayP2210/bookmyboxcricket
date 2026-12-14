import type { RequestHandler } from 'express';
import { getDatabaseStatus } from '../config/database.js';
import { AppError } from '../utils/app-error.js';

/** Fails fast (503) instead of waiting for a query timeout when no database is configured (UI preview). */
export const requireDatabase: RequestHandler = (_req, _res, next) => {
  if (getDatabaseStatus() === 'not_configured') {
    throw AppError.serviceUnavailable('Sign-in is unavailable because the database is not configured.');
  }
  next();
};
