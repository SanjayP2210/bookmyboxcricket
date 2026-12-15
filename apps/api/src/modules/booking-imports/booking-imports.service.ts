import { createHash } from 'node:crypto';
import {
  BOOKING_IMPORT_COLUMN_BY_FIELD,
  buildFailedRowsCsv,
  cellToText,
  reviewBookingImportMapping,
  suggestBookingImportMapping,
  validateBookingImportRows,
  type BookingImportBatchDto,
  type BookingImportCheck,
  type BookingImportColumnMapping,
  type BookingImportFileType,
  type BookingImportIssue,
  type BookingImportPreview,
  type BookingImportRowDto,
  type BookingImportSheet,
  type ListBookingImportRowsQuery,
  type ListBookingImportsQuery,
  type PaginationMeta,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { consumeRateLimits } from '../rate-limits/rate-limits.service.js';
import { checkBookingImportRows } from './booking-imports.check.js';
import { toBatchDto, toBatchDtos, toRowDtos } from './booking-imports.mapper.js';
import { BookingImportBatch, BookingImportRow } from './booking-imports.model.js';
import { ACCEPTED_MEDIA_TYPES } from './booking-imports.schemas.js';
import { buildCsvTemplate, buildXlsxTemplate } from './booking-imports.templates.js';
import { parseCsv } from './file-parsers/csv.js';
import { ImportFileError } from './file-parsers/sheet.js';
import { looksLikeZip, parseXlsx } from './file-parsers/xlsx-reader.js';

/**
 * Booking imports: templates, reading and checking an uploaded file (saves nothing), confirming an import (saves the
 * batch and its rows, no bookings), and the history and results of imports. Rows are imported by
 * booking-imports.processor.ts. Every query is scoped to the session's business.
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

/** Reads the file and checks the mapping fits it. */
function readMappedSheet(file: UploadedFile, mapping: BookingImportColumnMapping): BookingImportSheet {
  const sheet = readSheet(file);
  const review = reviewBookingImportMapping(mapping, sheet.headers);
  if (!review.isComplete) {
    throw AppError.badRequest('The column mapping does not fit this file. Map every required column once and try again.');
  }
  return sheet;
}

/** Checks a file's rows against the business's facilities, customers and bookings. Saves nothing. */
export async function checkBookingImportFile(
  tenant: TenantContext,
  userId: string,
  file: UploadedFile,
  mapping: BookingImportColumnMapping,
): Promise<BookingImportCheck> {
  await consumeRateLimits([{ key: `booking-import-check:user:${userId}`, ...PREVIEW_RATE_LIMIT }]);
  return checkBookingImportRows(tenant, readMappedSheet(file, mapping), mapping, new Date());
}

const CONFIRM_RATE_LIMIT = { limit: 30, windowMs: 15 * 60 * 1000 };

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** The batch for a repeated idempotency key: the same file and mapping get it back; anything else is refused. */
async function replayConfirmation(tenant: TenantContext, idempotencyKey: string, fileSha256: string, mapping: BookingImportColumnMapping) {
  const existing = await BookingImportBatch.findOne({ tenantId: tenant.tenantId, idempotencyKey }).lean();
  if (!existing) return null;
  if (existing.fileSha256 !== fileSha256 || JSON.stringify(existing.mapping) !== JSON.stringify(mapping)) {
    throw AppError.conflict('This import was already confirmed with a different file or mapping. Start a new import.');
  }
  return existing;
}

export interface ConfirmResult {
  batch: BookingImportBatchDto;
  /** False when the idempotency key had already been used for this file: the earlier batch is returned. */
  created: boolean;
}

/**
 * Re-reads and re-checks the file, then saves the import batch and one row record per spreadsheet row: ready rows
 * pending, invalid rows failed with their reasons. Creates no bookings: `processBookingImport` does. Repeating the
 * request with the same idempotency key returns the same batch.
 */
export async function confirmBookingImport(
  tenant: TenantContext,
  actorId: string,
  file: UploadedFile,
  mapping: BookingImportColumnMapping,
  idempotencyKey: string,
  context: RequestContext,
): Promise<ConfirmResult> {
  const fileSha256 = sha256(file.data);
  const replayed = await replayConfirmation(tenant, idempotencyKey, fileSha256, mapping);
  if (replayed) return { batch: await toBatchDto(replayed), created: false };

  await consumeRateLimits([{ key: `booking-import-confirm:user:${actorId}`, ...CONFIRM_RATE_LIMIT }]);
  const sheet = readMappedSheet(file, mapping);
  const check = await checkBookingImportRows(tenant, sheet, mapping, new Date());
  if (check.summary.readyRows === 0) {
    throw AppError.badRequest('No rows in this file can be imported. Fix the problems shown and upload it again.');
  }

  const cellsByRow = new Map(sheet.rows.map((row) => [row.rowNumber, row.cells]));
  try {
    const batchId = await runInTransaction(async (session) => {
      const [batch] = await BookingImportBatch.create(
        [
          {
            tenantId: tenant.tenantId,
            idempotencyKey,
            fileName: sheet.fileName,
            fileType: sheet.fileType,
            sheetName: sheet.sheetName,
            fileSha256,
            mapping,
            headers: sheet.headers,
            status: 'pending',
            totalRows: check.summary.totalRows,
            pendingRows: check.summary.readyRows,
            importedRows: 0,
            failedRows: check.summary.invalidRows,
            customersCreated: 0,
            createdBy: new Types.ObjectId(actorId),
          },
        ],
        { session },
      );
      if (!batch) throw new Error('The import was not saved');
      await BookingImportRow.insertMany(
        check.rows.map((row) => ({
          tenantId: tenant.tenantId,
          batchId: batch._id,
          rowNumber: row.rowNumber,
          status: row.status === 'ready' ? 'pending' : 'failed',
          cells: sheet.headers.map((_header, column) => cellToText(cellsByRow.get(row.rowNumber)?.[column])),
          values: row.values,
          failureReasons: row.status === 'ready' ? [] : row.issues.filter((issue) => issue.severity === 'error').map(describeIssue),
          processedAt: row.status === 'ready' ? null : new Date(),
        })),
        { session },
      );
      await recordAudit({
        action: 'booking_import.created',
        actorId,
        tenantId: tenant.tenantId,
        businessScoped: true,
        target: { type: 'booking_import', id: batch._id },
        details: { fileName: sheet.fileName, totalRows: check.summary.totalRows, readyRows: check.summary.readyRows },
        context,
        session,
      });
      return batch._id;
    });
    return { batch: await getBookingImport(tenant, batchId.toString()), created: true };
  } catch (error) {
    // The same key confirmed at the same moment by another request: return that batch.
    if (error instanceof Error && 'code' in error && error.code === 11000) {
      const raced = await replayConfirmation(tenant, idempotencyKey, fileSha256, mapping);
      if (raced) return { batch: await toBatchDto(raced), created: false };
    }
    throw error;
  }
}

function describeIssue(issue: BookingImportIssue): string {
  return issue.field ? `${BOOKING_IMPORT_COLUMN_BY_FIELD[issue.field].header}: ${issue.message}` : issue.message;
}

// ── History and results ────────────────────────────────────────

export async function listBookingImports(
  tenant: TenantContext,
  query: ListBookingImportsQuery,
): Promise<{ items: BookingImportBatchDto[]; meta: PaginationMeta }> {
  const filter = { tenantId: tenant.tenantId };
  const [totalItems, batches] = await Promise.all([
    BookingImportBatch.countDocuments(filter),
    BookingImportBatch.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .lean(),
  ]);
  return {
    items: await toBatchDtos(batches),
    meta: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)) },
  };
}

async function loadBatch(tenant: TenantContext, id: string) {
  const batch = await BookingImportBatch.findOne({ _id: id, tenantId: tenant.tenantId }).lean();
  if (!batch) throw AppError.notFound('Import not found');
  return batch;
}

export async function getBookingImport(tenant: TenantContext, id: string): Promise<BookingImportBatchDto> {
  return toBatchDto(await loadBatch(tenant, id));
}

export async function listBookingImportRows(
  tenant: TenantContext,
  id: string,
  query: ListBookingImportRowsQuery,
): Promise<{ items: BookingImportRowDto[]; meta: PaginationMeta }> {
  const batch = await loadBatch(tenant, id);
  const filter = { tenantId: tenant.tenantId, batchId: batch._id, ...(query.status ? { status: query.status } : {}) };
  const [totalItems, rows] = await Promise.all([
    BookingImportRow.countDocuments(filter),
    BookingImportRow.find(filter)
      .sort({ rowNumber: 1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .lean(),
  ]);
  return {
    items: await toRowDtos(tenant.tenantId, rows),
    meta: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)) },
  };
}

/** The failed rows as CSV (UTF-8 with a byte-order mark for Excel), with a file name derived from the upload's. */
export async function buildFailedRowsFile(tenant: TenantContext, id: string): Promise<TemplateFile> {
  const batch = await loadBatch(tenant, id);
  const rows = await BookingImportRow.find({ tenantId: tenant.tenantId, batchId: batch._id, status: 'failed' })
    .sort({ rowNumber: 1 })
    .select('rowNumber failureReasons cells')
    .lean();
  const csv = buildFailedRowsCsv(
    batch.headers,
    rows.map((row) => ({ rowNumber: row.rowNumber, errors: row.failureReasons, cells: row.cells })),
  );
  const base = batch.fileName.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'bookings';
  return { fileName: `${base}-failed-rows.csv`, contentType: 'text/csv; charset=utf-8', body: Buffer.from(`﻿${csv}`, 'utf8') };
}
