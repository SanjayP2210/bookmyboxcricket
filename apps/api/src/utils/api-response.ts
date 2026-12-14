import type { Response } from 'express';
import type { ApiSuccessResponse, PaginationMeta } from '@bookmyboxcricket/shared';

interface SendSuccessOptions {
  statusCode?: number;
  meta?: PaginationMeta;
}

/** Sends the standard success envelope. Errors are sent only by the central error handler. */
export function sendSuccess<TData>(res: Response, data: TData, options: SendSuccessOptions = {}): void {
  const body: ApiSuccessResponse<TData> = options.meta
    ? { success: true, data, meta: options.meta }
    : { success: true, data };
  res.status(options.statusCode ?? 200).json(body);
}
