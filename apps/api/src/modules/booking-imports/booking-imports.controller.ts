import { BOOKING_IMPORT_FILE_NAME_HEADER, BOOKING_IMPORT_LIMITS, type BookingImportPreview } from '@bookmyboxcricket/shared';
import express, { type RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { sendSuccess } from '../../utils/api-response.js';
import { AppError } from '../../utils/app-error.js';
import { parseMediaType, parseUploadFileName, templateParamsSchema } from './booking-imports.schemas.js';
import { buildBookingImportTemplate, previewBookingImportFile } from './booking-imports.service.js';

export const downloadTemplate: RequestHandler = (req, res) => {
  const { format } = templateParamsSchema.parse(req.params);
  const file = buildBookingImportTemplate(format);
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
  res.send(file.body);
};

const rawBody = express.raw({ type: () => true, limit: BOOKING_IMPORT_LIMITS.maxFileBytes, inflate: false });
const maxMegabytes = BOOKING_IMPORT_LIMITS.maxFileBytes / (1024 * 1024);

/** Reads the request body as the file's bytes, with a size limit and a clear message when it is exceeded. */
export const readUploadedFile: RequestHandler = (req, res, next) => {
  rawBody(req, res, (error?: unknown) => {
    if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
      next(new AppError(413, 'BAD_REQUEST', `The file is larger than ${maxMegabytes} MB. Split it into smaller files`));
      return;
    }
    next(error);
  });
};

export const previewFile: RequestHandler = async (req, res) => {
  const { fileName, fileType } = parseUploadFileName(req.get(BOOKING_IMPORT_FILE_NAME_HEADER));
  const body: unknown = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) throw AppError.badRequest('The file is empty');

  const preview = await previewBookingImportFile(getAuth(req).user.id, {
    fileName,
    fileType,
    mediaType: parseMediaType(req.get('Content-Type')),
    data: body,
  });
  sendSuccess<BookingImportPreview>(res, preview);
};
