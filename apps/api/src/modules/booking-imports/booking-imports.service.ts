import {
  reviewBookingImportMapping,
  suggestBookingImportMapping,
  validateBookingImportRows,
  type BookingImportFileType,
  type BookingImportPreview,
  type BookingImportSheet,
} from '@bookmyboxcricket/shared';
import { AppError } from '../../utils/app-error.js';
import { consumeRateLimits } from '../rate-limits/rate-limits.service.js';
import { ACCEPTED_MEDIA_TYPES } from './booking-imports.schemas.js';
import { buildCsvTemplate, buildXlsxTemplate } from './booking-imports.templates.js';
import { parseCsv } from './file-parsers/csv.js';
import { ImportFileError } from './file-parsers/sheet.js';
import { looksLikeZip, parseXlsx } from './file-parsers/xlsx-reader.js';

/**
 * Booking import preparation: templates, and reading and checking an uploaded file. Nothing here writes booking,
 * customer or payment data; importing waits for those modules.
 */

export interface TemplateFile {
  fileName: string;
  contentType: string;
  body: Buffer;
}

const TEMPLATE_BASE_NAME = 'bookmyboxcricket-booking-import-template';

export function buildBookingImportTemplate(format: BookingImportFileType): TemplateFile {
  if (format === 'xlsx') {
    return {
      fileName: `${TEMPLATE_BASE_NAME}.xlsx`,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      body: Buffer.from(buildXlsxTemplate()),
    };
  }
  return {
    fileName: `${TEMPLATE_BASE_NAME}.csv`,
    contentType: 'text/csv; charset=utf-8',
    body: Buffer.from(buildCsvTemplate(), 'utf8'),
  };
}

/** Parsing is CPU-bound, so each user gets a generous but bounded number of previews. */
const PREVIEW_RATE_LIMIT = { limit: 60, windowMs: 15 * 60 * 1000 };

export interface UploadedFile {
  fileName: string;
  fileType: BookingImportFileType;
  mediaType: string;
  data: Buffer;
}

function readSheet(file: UploadedFile): BookingImportSheet {
  if (!ACCEPTED_MEDIA_TYPES[file.fileType].includes(file.mediaType)) {
    throw AppError.badRequest(`The file's type (${file.mediaType || 'unknown'}) does not match a .${file.fileType} file`);
  }
  // The content must match the extension: an .xlsx is a zip package, a CSV is not.
  if ((file.fileType === 'xlsx') !== looksLikeZip(file.data)) {
    throw AppError.badRequest(`This file's content is not a valid .${file.fileType} file`);
  }

  try {
    if (file.fileType === 'xlsx') {
      const { sheetName, dateSystem, headers, rows } = parseXlsx(file.data);
      return { fileName: file.fileName, fileType: 'xlsx', sheetName, headers, rows, dateSystem };
    }
    const { headers, rows } = parseCsv(file.data);
    return { fileName: file.fileName, fileType: 'csv', sheetName: null, headers, rows, dateSystem: '1900' };
  } catch (error) {
    if (error instanceof ImportFileError) throw AppError.badRequest(error.message);
    throw error;
  }
}

/** Reads an uploaded spreadsheet and suggests a column mapping. Saves nothing. */
export async function previewBookingImportFile(userId: string, file: UploadedFile): Promise<BookingImportPreview> {
  await consumeRateLimits([{ key: `booking-import-preview:user:${userId}`, ...PREVIEW_RATE_LIMIT }]);

  const sheet = readSheet(file);
  const suggestedMapping = suggestBookingImportMapping(sheet.headers);
  const mappingReview = reviewBookingImportMapping(suggestedMapping, sheet.headers);
  return {
    sheet,
    suggestedMapping,
    mappingReview,
    summary: mappingReview.isComplete ? validateBookingImportRows(sheet, suggestedMapping).summary : null,
  };
}
