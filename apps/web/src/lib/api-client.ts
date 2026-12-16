import {
  API_V1_PREFIX,
  CSRF_HEADER,
  type ApiErrorDetail,
  type ApiErrorResponse,
  type ApiResponse,
  type ErrorCode,
  type PaginationMeta,
} from '@bookmyboxcricket/shared';
import { onlineManager } from '@tanstack/react-query';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || API_V1_PREFIX;

/**
 * `OFFLINE`: a change was not sent because the device is offline. `NETWORK_ERROR`: no answer arrived, so a change may
 * still have been saved.
 */
export type ClientErrorCode = ErrorCode | 'OFFLINE' | 'NETWORK_ERROR' | 'INVALID_RESPONSE';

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

/** The server could not be reached: the device is offline, or the connection failed. */
export function isConnectionError(error: unknown): boolean {
  return error instanceof ApiClientError && (error.code === 'OFFLINE' || error.code === 'NETWORK_ERROR');
}

/**
 * A change whose outcome is unknown: it was sent, but the server never confirmed or refused it (lost connection,
 * gateway timeout, crash). It may have been saved, so check before sending it again.
 */
export function isUnconfirmedChange(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    (error.code === 'NETWORK_ERROR' || error.code === 'INVALID_RESPONSE' || error.code === 'INTERNAL_ERROR')
  );
}

/**
 * The session's CSRF token, held in memory only (never in storage). The session itself lives in an HttpOnly cookie
 * the browser sends automatically; the token proves a state-changing request comes from this app.
 */
let csrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: HttpMethod;
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as the raw request body (instead of `body`), with its own Content-Type and any extra headers. */
  upload?: { file: Blob; headers?: Record<string, string> };
  signal?: AbortSignal;
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const { method = 'GET', body, upload, signal } = options;
  const isChange = method !== 'GET';
  // Changes are never kept for later: offline, they fail here and nothing is sent.
  // Both must agree: the browser can be wrong, and "Try again" in the offline notice corrects the app's own state.
  if (isChange && !navigator.onLine && !onlineManager.isOnline()) {
    throw new ApiClientError(0, 'OFFLINE', 'You are offline, so nothing was saved. Reconnect and try again.');
  }
  let content: { headers: Record<string, string>; body: BodyInit } | null = null;
  if (upload) {
    content = {
      headers: { 'Content-Type': upload.file.type || 'application/octet-stream', ...upload.headers },
      body: upload.file,
    };
  } else if (body !== undefined) {
    content = { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  }

  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal: signal ?? null,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...content?.headers,
        ...(isChange && csrfToken ? { [CSRF_HEADER]: csrfToken } : {}),
      },
      ...(content ? { body: content.body } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      isChange
        ? 'The connection was lost before the server answered. Check whether your change was saved before trying again.'
        : 'Unable to reach the server. Check your connection.',
    );
  }
}

function toClientError(status: number, payload: unknown): ApiClientError {
  if (payload && typeof payload === 'object' && 'success' in payload && payload.success === false && 'error' in payload) {
    const { code, message, details } = (payload as ApiErrorResponse).error;
    return new ApiClientError(status, code, message, details);
  }
  return new ApiClientError(status, 'INVALID_RESPONSE', 'The server returned an unexpected response.');
}

async function request<TData>(path: string, options: RequestOptions): Promise<{ data: TData; meta?: PaginationMeta }> {
  const response = await send(path, options);
  const payload = (await response.json().catch(() => null)) as ApiResponse<TData> | null;

  if (!payload || typeof payload !== 'object' || !('success' in payload)) {
    throw new ApiClientError(response.status, 'INVALID_RESPONSE', 'The server returned an unexpected response.');
  }

  if (!payload.success) throw toClientError(response.status, payload);

  return payload.meta ? { data: payload.data, meta: payload.meta } : { data: payload.data };
}

export interface DownloadedFile {
  blob: Blob;
  /** From the Content-Disposition header, when the server sends one. */
  fileName: string | null;
}

/** Downloads a file endpoint. Errors still arrive as the JSON envelope and throw ApiClientError. */
export async function apiDownload(path: string, options: Pick<RequestOptions, 'signal'> = {}): Promise<DownloadedFile> {
  const response = await send(path, options);
  if (!response.ok) throw toClientError(response.status, await response.json().catch(() => null));
  const disposition = response.headers.get('Content-Disposition') ?? '';
  return { blob: await response.blob(), fileName: /filename="([^"]+)"/.exec(disposition)?.[1] ?? null };
}

/** Calls the API and unwraps the standard response envelope. Throws ApiClientError on any failure. */
export async function apiRequest<TData>(path: string, options: RequestOptions = {}): Promise<TData> {
  return (await request<TData>(path, options)).data;
}

export interface Page<TItem> {
  items: TItem[];
  meta: PaginationMeta;
}

/** For paginated list endpoints: returns the items with their pagination meta. */
export async function apiRequestPage<TItem>(path: string, options: RequestOptions = {}): Promise<Page<TItem>> {
  const { data, meta } = await request<TItem[]>(path, options);
  if (!meta) throw new ApiClientError(200, 'INVALID_RESPONSE', 'The server returned an unexpected response.');
  return { items: data, meta };
}

/** A query string from defined, non-empty values. */
export function toQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

/** A user-facing message for any error. */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiClientError) return error.message;
  return fallback;
}
