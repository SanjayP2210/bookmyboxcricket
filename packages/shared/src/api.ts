/** Versioned API prefix shared by the API router and the web client. */
export const API_V1_PREFIX = '/api/v1';

export const ERROR_CODES = [
  'BAD_REQUEST',
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  /** Signed in, but no business is selected (none available, or one must be chosen first). */
  'NO_ACTIVE_BUSINESS',
  /** The platform administrator turned the Website Builder off for the session's business. */
  'WEBSITE_ACCESS_DISABLED',
  'NOT_FOUND',
  'CONFLICT',
  /** The facility already has a booking that overlaps the requested time. */
  'BOOKING_CONFLICT',
  'INVALID_CREDENTIALS',
  'ACCOUNT_DISABLED',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiSuccessResponse<TData> {
  success: true;
  data: TData;
  meta?: PaginationMeta;
}

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: ApiErrorDetail[];
  };
}

/** Every API endpoint responds with this envelope. */
export type ApiResponse<TData> = ApiSuccessResponse<TData> | ApiErrorResponse;

export type DatabaseStatus = 'connected' | 'connecting' | 'disconnected' | 'not_configured';

export interface HealthStatus {
  status: 'ok' | 'degraded';
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  database: DatabaseStatus;
}
