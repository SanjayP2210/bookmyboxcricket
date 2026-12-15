import {
  BOOKING_IMPORT_FILE_NAME_HEADER,
  BOOKING_IMPORT_LIMITS,
  BOOKING_IMPORT_MAPPING_HEADER,
  IDEMPOTENCY_KEY_HEADER,
  listBookingImportRowsQuerySchema,
  listBookingImportsQuerySchema,
  type BookingImportBatchDto,
  type BookingImportCheck,
  type BookingImportPreview,
  type BookingImportProcessResult,
  type BookingImportRowDto,
} from '@bookmyboxcricket/shared';
import express, { type Request, type RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import { AppError } from '../../utils/app-error.js';
import { getRequestContext } from '../../utils/request-context.js';
import { objectIdParamsSchema } from '../../utils/validation.js';
import { processBookingImport } from './booking-imports.processor.js';
import {
  noParamsSchema,
  parseIdempotencyKey,
  parseMappingHeader,
  parseMediaType,
  parseUploadFileName,
  templateParamsSchema,
} from './booking-imports.schemas.js';
import * as service from './booking-imports.service.js';

function sendFile(res: Parameters<RequestHandler>[1], file: service.TemplateFile) {
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
  res.send(file.body);
}

export const downloadTemplate: RequestHandler = (req, res) => {
  const { format } = templateParamsSchema.parse(req.params);
  sendFile(res, service.buildBookingImportTemplate(format));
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

/** The uploaded file. The request carries nothing else: a tenant ID in the query string is refused. */
function uploadedFile(req: Request): service.UploadedFile {
  noParamsSchema.parse(req.query);
  const { fileName, fileType } = parseUploadFileName(req.get(BOOKING_IMPORT_FILE_NAME_HEADER));
  const body: unknown = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) throw AppError.badRequest('The file is empty');
  return { fileName, fileType, mediaType: parseMediaType(req.get('Content-Type')), data: body };
}

export const previewFile: RequestHandler = async (req, res) => {
  const preview = await service.previewBookingImportFile(getAuth(req).user.id, uploadedFile(req));
  sendSuccess<BookingImportPreview>(res, preview);
};

export const checkFile: RequestHandler = async (req, res) => {
  const file = uploadedFile(req);
  const mapping = parseMappingHeader(req.get(BOOKING_IMPORT_MAPPING_HEADER));
  sendSuccess<BookingImportCheck>(res, await service.checkBookingImportFile(getTenant(req), getAuth(req).user.id, file, mapping));
};

export const confirmImport: RequestHandler = async (req, res) => {
  const file = uploadedFile(req);
  const mapping = parseMappingHeader(req.get(BOOKING_IMPORT_MAPPING_HEADER));
  const idempotencyKey = parseIdempotencyKey(req.get(IDEMPOTENCY_KEY_HEADER));
  const { batch, created } = await service.confirmBookingImport(
    getTenant(req),
    getAuth(req).user.id,
    file,
    mapping,
    idempotencyKey,
    getRequestContext(req),
  );
  sendSuccess<BookingImportBatchDto>(res, batch, { statusCode: created ? 201 : 200 });
};

export const listImports: RequestHandler = async (req, res) => {
  const query = listBookingImportsQuerySchema.strict().parse(req.query);
  const { items, meta } = await service.listBookingImports(getTenant(req), query);
  sendSuccess<BookingImportBatchDto[]>(res, items, { meta });
};

export const getImport: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  noParamsSchema.parse(req.query);
  sendSuccess<BookingImportBatchDto>(res, await service.getBookingImport(getTenant(req), id));
};

export const listImportRows: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const query = listBookingImportRowsQuerySchema.strict().parse(req.query);
  const { items, meta } = await service.listBookingImportRows(getTenant(req), id, query);
  sendSuccess<BookingImportRowDto[]>(res, items, { meta });
};

export const downloadFailedRows: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  noParamsSchema.parse(req.query);
  sendFile(res, await service.buildFailedRowsFile(getTenant(req), id));
};

export const processImport: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  noParamsSchema.parse(req.query);
  noParamsSchema.optional().parse(req.body);
  const result = await processBookingImport(getTenant(req), getAuth(req).user.id, id, getRequestContext(req));
  sendSuccess<BookingImportProcessResult>(res, result);
};
