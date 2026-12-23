import type { ErrorRequestHandler } from 'express';
import type { ApiErrorResponse } from '@bookmyboxcricket/shared';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../utils/app-error.js';
import { describeError, logEvent, pathOnly } from '../utils/logger.js';

interface HttpLikeError {
  status: number;
  expose?: boolean;
  message: string;
}

function isHttpLikeError(error: unknown): error is HttpLikeError {
  return (
    error instanceof Error &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status >= 400 &&
    error.status < 500
  );
}

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

/**
 * The query never reached MongoDB: no server was reachable, or Mongoose gave up waiting for a lost connection
 * (it has no error class for that, only a message).
 */
function isDatabaseUnreachableError(error: unknown): boolean {
  return (
    error instanceof mongoose.Error.MongooseServerSelectionError ||
    error instanceof mongoose.mongo.MongoServerSelectionError ||
    (error instanceof mongoose.Error && error.message.includes('buffering timed out'))
  );
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  if (error instanceof ZodError) {
    return AppError.validation(
      error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message })),
    );
  }

  if (error instanceof mongoose.Error.ValidationError) {
    return AppError.validation(
      Object.values(error.errors).map((issue) => ({ path: issue.path, message: issue.message })),
    );
  }

  if (error instanceof mongoose.Error.CastError) {
    return AppError.badRequest(`Invalid value for "${error.path}"`);
  }

  if (isDuplicateKeyError(error)) {
    return AppError.conflict('A record with the same unique value already exists');
  }

  if (isDatabaseUnreachableError(error)) {
    return AppError.databaseUnavailable();
  }

  // Errors raised by Express/body-parser (malformed JSON, payload too large, ...).
  if (isHttpLikeError(error)) {
    return new AppError(error.status, 'BAD_REQUEST', error.expose ? error.message : 'Bad request');
  }

  return AppError.internal();
}

/** Central error handler: the only place that sends error responses. Must be registered last. */
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  const appError = toAppError(error);

  // Server errors, and rate-limit hits (a sign of someone hammering sign-in or an endpoint). Only ids and the path
  // without its query string are logged: no bodies, headers or search terms.
  if (appError.statusCode >= 500 || appError.statusCode === 429) {
    const serverError = appError.statusCode >= 500;
    logEvent(serverError ? 'error' : 'warn', serverError ? 'api.request_failed' : 'api.rate_limited', {
      requestId: req.requestId,
      vercelId: req.get('x-vercel-id') || undefined,
      method: req.method,
      path: pathOnly(req.originalUrl),
      status: appError.statusCode,
      code: appError.code,
      userId: req.auth?.user.id,
      tenantId: req.auth?.tenant?.tenantId.toString(),
      // A deliberate AppError (e.g. the database is unreachable) needs no stack; an unexpected error does.
      ...(serverError ? { error: describeError(error, { stack: !(error instanceof AppError) }) } : {}),
    });
  }

  const body: ApiErrorResponse = {
    success: false,
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details ? { details: appError.details } : {}),
    },
  };

  if (appError.retryAfterSeconds !== undefined) {
    res.setHeader('Retry-After', String(appError.retryAfterSeconds));
  }
  res.status(appError.statusCode).json(body);
};
