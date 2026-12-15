import {
  BOOKING_IMPORT_FILE_TYPES,
  BOOKING_IMPORT_LIMITS,
  bookingImportMappingSchema,
  idempotencyKeySchema,
  type BookingImportColumnMapping,
  type BookingImportFileType,
} from '@bookmyboxcricket/shared';
import { z } from 'zod';
import { AppError } from '../../utils/app-error.js';

export const templateParamsSchema = z.strictObject({ format: z.enum(BOOKING_IMPORT_FILE_TYPES) });

/**
 * Media types browsers report for each file type. Browsers disagree (Windows often reports CSV as
 * application/vnd.ms-excel) and may send none, so the file's content is checked as well.
 */
export const ACCEPTED_MEDIA_TYPES: Record<BookingImportFileType, readonly string[]> = {
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'],
  csv: [
    'text/csv',
    'application/csv',
    'text/x-csv',
    'text/comma-separated-values',
    'text/plain',
    'application/vnd.ms-excel',
    'application/octet-stream',
  ],
};

const fileNameSchema = z
  .string()
  .trim()
  .min(1, 'Choose a file to upload')
  .max(BOOKING_IMPORT_LIMITS.maxFileNameLength, 'The file name is too long');

export interface UploadDescription {
  fileName: string;
  fileType: BookingImportFileType;
}

/** Reads the URI-encoded file name header and the file type from its extension. */
export function parseUploadFileName(header: string | undefined): UploadDescription {
  let decoded: string;
  try {
    decoded = decodeURIComponent(header ?? '');
  } catch {
    throw AppError.badRequest('The file name could not be read');
  }
  // Keep only the base name, without control characters.
  const baseName = (decoded.split(/[\\/]/).pop() ?? '').replace(/\p{Cc}/gu, '');
  const fileName = fileNameSchema.parse(baseName);

  const extension = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  const fileType = BOOKING_IMPORT_FILE_TYPES.find((type) => type === extension);
  if (!fileType) {
    throw AppError.badRequest(
      extension === 'xls'
        ? 'Old Excel files (.xls) are not supported. Save the file as .xlsx and try again'
        : 'Upload an Excel (.xlsx) or CSV (.csv) file',
    );
  }
  return { fileName, fileType };
}

/** The media type without parameters, e.g. "text/csv; charset=utf-8" → "text/csv". */
export function parseMediaType(header: string | undefined): string {
  return (header ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

/** The column mapping from its URI-encoded JSON header. */
export function parseMappingHeader(header: string | undefined): BookingImportColumnMapping {
  if (!header) throw AppError.badRequest('Choose which column holds each field first');
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeURIComponent(header));
  } catch {
    throw AppError.badRequest('The column mapping could not be read');
  }
  const result = bookingImportMappingSchema.safeParse(parsed);
  if (!result.success) throw AppError.badRequest('The column mapping is not valid');
  return result.data;
}

export function parseIdempotencyKey(header: string | undefined): string {
  const result = idempotencyKeySchema.safeParse(header ?? '');
  if (!result.success) throw AppError.badRequest(result.error.issues[0]?.message ?? 'The import key is invalid');
  return result.data;
}

/** Upload and processing requests take no query or body parameters: a tenant ID or anything else is refused. */
export const noParamsSchema = z.strictObject({});
