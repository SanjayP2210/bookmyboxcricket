import type { ApiErrorDetail, ErrorCode } from '@bookmyboxcricket/shared';

/** Operational error with an HTTP status and a stable error code. Throw it from services/controllers. */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details: ApiErrorDetail[] | undefined;
  /** Sent as the Retry-After header (seconds) when set. */
  retryAfterSeconds: number | undefined;

  constructor(statusCode: number, code: ErrorCode, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  static badRequest(message = 'Bad request', details?: ApiErrorDetail[]): AppError {
    return new AppError(400, 'BAD_REQUEST', message, details);
  }

  static validation(details: ApiErrorDetail[], message = 'Request validation failed'): AppError {
    return new AppError(400, 'VALIDATION_ERROR', message, details);
  }

  static unauthorized(message = 'Authentication required'): AppError {
    return new AppError(401, 'UNAUTHORIZED', message);
  }

  static invalidCredentials(): AppError {
    return new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  static accountDisabled(): AppError {
    return new AppError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Contact your platform administrator.');
  }

  static forbidden(message = 'You do not have permission to perform this action'): AppError {
    return new AppError(403, 'FORBIDDEN', message);
  }

  static notFound(message = 'Resource not found'): AppError {
    return new AppError(404, 'NOT_FOUND', message);
  }

  static conflict(message = 'Resource already exists'): AppError {
    return new AppError(409, 'CONFLICT', message);
  }

  static rateLimited(retryAfterSeconds: number): AppError {
    const error = new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait a few minutes and try again.');
    error.retryAfterSeconds = retryAfterSeconds;
    return error;
  }

  static serviceUnavailable(message = 'Service temporarily unavailable'): AppError {
    return new AppError(503, 'SERVICE_UNAVAILABLE', message);
  }

  static databaseUnavailable(): AppError {
    return AppError.serviceUnavailable('We could not reach the database. Please try again in a few minutes.');
  }

  static internal(message = 'An unexpected error occurred'): AppError {
    return new AppError(500, 'INTERNAL_ERROR', message);
  }
}
