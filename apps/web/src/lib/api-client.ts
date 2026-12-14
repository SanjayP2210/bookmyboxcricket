import { API_V1_PREFIX, type ApiResponse, type ApiErrorDetail, type ErrorCode } from '@bookyourbox/shared';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || API_V1_PREFIX;

export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR' | 'INVALID_RESPONSE';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly details: ApiErrorDetail[] | undefined;

  constructor(status: number, code: ClientErrorCode, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  signal?: AbortSignal;
}

/** Calls the API and unwraps the standard response envelope. Throws ApiClientError on any failure. */
export async function apiRequest<TData>(path: string, options: RequestOptions = {}): Promise<TData> {
  const { method = 'GET', body, signal } = options;
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal: signal ?? null,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach the server. Check your connection.');
  }

  const payload = (await response.json().catch(() => null)) as ApiResponse<TData> | null;

  if (!payload || typeof payload !== 'object' || !('success' in payload)) {
    throw new ApiClientError(response.status, 'INVALID_RESPONSE', 'The server returned an unexpected response.');
  }

  if (!payload.success) {
    const { code, message, details } = payload.error;
    throw new ApiClientError(response.status, code, message, details);
  }

  return payload.data;
}
