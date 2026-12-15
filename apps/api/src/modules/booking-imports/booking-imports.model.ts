import {
  BOOKING_IMPORT_BATCH_STATUSES,
  BOOKING_IMPORT_FILE_TYPES,
  BOOKING_IMPORT_ROW_STATUSES,
  type BookingImportBatchStatus,
  type BookingImportColumnMapping,
  type BookingImportFileType,
  type BookingImportRowStatus,
  type PreparedBookingValues,
} from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * A confirmed spreadsheet import of one business (tenant). Created with one `BookingImportRow` per spreadsheet row;
 * its rows are then imported a few at a time (see booking-imports.processor.ts). Imports are never deleted.
 *
 * The row counters change in the same transaction as the row whose status they count, so they are always exact.
 * The lease (`leaseToken`, `leaseExpiresAt`) lets one request at a time import rows; an expired lease (a request that
 * died) can be taken over, and the next request carries on from the rows still pending.
 */
export interface BookingImportBatchRecord {
  tenantId: Types.ObjectId;
  /** Chosen by the browser for one confirmation: repeating the request returns this batch instead of a new one. */
  idempotencyKey: string;
  fileName: string;
  fileType: BookingImportFileType;
  sheetName: string | null;
  /** SHA-256 of the uploaded file, so a repeated key with a different file is refused. */
  fileSha256: string;
  mapping: BookingImportColumnMapping;
  /** The file's header row, for the failed-rows CSV. */
  headers: string[];
  status: BookingImportBatchStatus;
  totalRows: number;
  pendingRows: number;
  importedRows: number;
  failedRows: number;
  customersCreated: number;
  createdBy: Types.ObjectId | null;
  startedAt: Date | null;
  completedAt: Date | null;
  leaseToken: string | null;
  leaseExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const count = { type: Number, required: true, min: 0, default: 0 };

const batchSchema = new Schema<BookingImportBatchRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    idempotencyKey: { type: String, required: true, maxlength: 100 },
    fileName: { type: String, required: true, maxlength: 200 },
    fileType: { type: String, enum: BOOKING_IMPORT_FILE_TYPES, required: true },
    sheetName: { type: String, default: null },
    fileSha256: { type: String, required: true },
    mapping: { type: Schema.Types.Mixed, required: true },
    headers: { type: [String], required: true },
    status: { type: String, enum: BOOKING_IMPORT_BATCH_STATUSES, required: true, default: 'pending' },
    totalRows: count,
    pendingRows: count,
    importedRows: count,
    failedRows: count,
    customersCreated: count,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    leaseToken: { type: String, default: null },
    leaseExpiresAt: { type: Date, default: null },
  },
  { collection: 'booking_import_batches', timestamps: true, minimize: false },
);

batchSchema.index({ tenantId: 1, idempotencyKey: 1 }, { unique: true });
batchSchema.index({ tenantId: 1, createdAt: -1, _id: -1 });

export const BookingImportBatch = mongoose.model<BookingImportBatchRecord>('BookingImportBatch', batchSchema);

/** The parsed values a row is imported from (see `PreparedBookingValues`). */
export type StoredImportValues = PreparedBookingValues;

/**
 * One spreadsheet row of an import. Pending rows wait to be imported; a row becomes imported (with its booking) or
 * failed (with the reasons) exactly once, in the same transaction as the booking it creates.
 */
export interface BookingImportRowRecord {
  tenantId: Types.ObjectId;
  batchId: Types.ObjectId;
  rowNumber: number;
  status: BookingImportRowStatus;
  /** The row's cells as text, in file column order, for the failed-rows CSV. */
  cells: string[];
  values: StoredImportValues;
  /** Why the row was not imported. */
  failureReasons: string[];
  bookingId: Types.ObjectId | null;
  bookingReference: string | null;
  customerId: Types.ObjectId | null;
  customerCreated: boolean;
  processedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const rowSchema = new Schema<BookingImportRowRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'BookingImportBatch', required: true },
    rowNumber: { type: Number, required: true, min: 1 },
    status: { type: String, enum: BOOKING_IMPORT_ROW_STATUSES, required: true },
    cells: { type: [String], required: true },
    values: { type: Schema.Types.Mixed, required: true },
    failureReasons: { type: [String], default: [] },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
    bookingReference: { type: String, default: null },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    customerCreated: { type: Boolean, required: true, default: false },
    processedAt: { type: Date, default: null },
  },
  { collection: 'booking_import_rows', timestamps: true, minimize: false },
);

rowSchema.index({ batchId: 1, rowNumber: 1 }, { unique: true });
rowSchema.index({ tenantId: 1, batchId: 1, status: 1, rowNumber: 1 });

export const BookingImportRow = mongoose.model<BookingImportRowRecord>('BookingImportRow', rowSchema);
