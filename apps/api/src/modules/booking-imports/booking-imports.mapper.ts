import type { BookingImportBatchDto, BookingImportRowDto } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import { Customer } from '../customers/customers.model.js';
import { User } from '../users/users.model.js';
import { toUserRef, USER_REF_FIELDS, type PopulatedUserRef } from '../users/users.mapper.js';
import type { BookingImportBatchRecord, BookingImportRowRecord } from './booking-imports.model.js';

const toIso = (date: Date | null | undefined): string | null => (date ? date.toISOString() : null);

type BatchLean = BookingImportBatchRecord & { _id: Types.ObjectId };
type RowLean = BookingImportRowRecord & { _id: Types.ObjectId };

function batchDto(batch: BatchLean, createdBy: PopulatedUserRef, now: Date): BookingImportBatchDto {
  return {
    id: batch._id.toString(),
    fileName: batch.fileName,
    fileType: batch.fileType,
    sheetName: batch.sheetName ?? null,
    status: batch.status,
    totalRows: batch.totalRows,
    pendingRows: batch.pendingRows,
    importedRows: batch.importedRows,
    failedRows: batch.failedRows,
    customersCreated: batch.customersCreated,
    createdAt: batch.createdAt.toISOString(),
    createdBy: toUserRef(createdBy),
    startedAt: toIso(batch.startedAt),
    completedAt: toIso(batch.completedAt),
    isLocked: Boolean(batch.leaseExpiresAt && batch.leaseExpiresAt.getTime() > now.getTime()),
  };
}

/** Batches as the API returns them, with who started each. */
export async function toBatchDtos(batches: BatchLean[]): Promise<BookingImportBatchDto[]> {
  const userIds = [...new Set(batches.flatMap((batch) => (batch.createdBy ? [batch.createdBy.toString()] : [])))];
  const users = userIds.length > 0 ? await User.find({ _id: { $in: userIds } }).select(USER_REF_FIELDS).lean() : [];
  const byId = new Map(users.map((user) => [user._id.toString(), user]));
  const now = new Date();
  return batches.map((batch) => batchDto(batch, (batch.createdBy && byId.get(batch.createdBy.toString())) || null, now));
}

export async function toBatchDto(batch: BatchLean): Promise<BookingImportBatchDto> {
  const [dto] = await toBatchDtos([batch]);
  if (!dto) throw new Error('The import could not be described');
  return dto;
}

/** Rows as the API returns them, with their customers' current names. Customers are scoped to the tenant. */
export async function toRowDtos(tenantId: Types.ObjectId, rows: RowLean[]): Promise<BookingImportRowDto[]> {
  const customerIds = [...new Set(rows.flatMap((row) => (row.customerId ? [row.customerId.toString()] : [])))];
  const customers =
    customerIds.length > 0 ? await Customer.find({ tenantId, _id: { $in: customerIds } }).select('name').lean() : [];
  const names = new Map(customers.map((customer) => [customer._id.toString(), customer.name]));
  return rows.map((row) => ({
    id: row._id.toString(),
    rowNumber: row.rowNumber,
    status: row.status,
    errors: row.failureReasons ?? [],
    bookingDate: row.values.bookingDate ?? null,
    groundName: row.values.groundName ?? null,
    customerName: row.values.customerName ?? null,
    mobileNumber: row.values.mobileNumber ?? null,
    startTime: row.values.startTime ?? null,
    endTime: row.values.endTime ?? null,
    booking: row.bookingId && row.bookingReference ? { id: row.bookingId.toString(), reference: row.bookingReference } : null,
    customer: row.customerId
      ? { id: row.customerId.toString(), name: names.get(row.customerId.toString()) ?? '—', created: row.customerCreated }
      : null,
    processedAt: toIso(row.processedAt),
  }));
}
