import { z } from 'zod';
import type { Paise } from '../money.js';
import type { UserRef } from '../users.js';
import { BOOKING_IMPORT_FIELDS, type BookingImportFileType } from './columns.js';
import type { BookingImportColumnMapping } from './mapping.js';
import type { ImportedBookingStatus, PlannedImportPayment } from './plan.js';
import type { BookingImportIssue, PreparedBookingValues } from './validate.js';

/**
 * Importing a checked file (approved 2026-12-15):
 * 1. Check: POST /booking-imports/check — the file and mapping are checked against the business's facilities,
 *    customers and bookings. Nothing is saved.
 * 2. Confirm: POST /booking-imports — the file is uploaded again and re-checked; a batch is saved with one row
 *    record per spreadsheet row (ready rows pending, invalid rows failed). No booking is created yet.
 * 3. Process: POST /booking-imports/:id/process — imports the next pending rows, each in its own transaction.
 *    Repeat until no rows are pending. Safe to repeat after an interruption.
 * There is no undo: imported bookings are corrected with the normal cancellation and refund actions.
 */

/** Request header with the column mapping as URI-encoded JSON, sent with the file on check and confirm. */
export const BOOKING_IMPORT_MAPPING_HEADER = 'X-Import-Mapping';
/** Request header with a key the browser generates once per confirmation, so a retried request imports once. */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

export const bookingImportMappingSchema = z.strictObject(
  Object.fromEntries(BOOKING_IMPORT_FIELDS.map((field) => [field, z.number().int().min(0).max(1000).nullable()])) as Record<
    (typeof BOOKING_IMPORT_FIELDS)[number],
    z.ZodNullable<z.ZodNumber>
  >,
);

export const idempotencyKeySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{16,100}$/, 'The import key is missing or invalid. Refresh the page and try again.');

// ── Check ──────────────────────────────────────────────────────

export type BookingImportCheckStatus = 'ready' | 'invalid';

export interface BookingImportRowPlan {
  facility: { id: string; name: string };
  customer: {
    /** Existing customer, or one the import will add. */
    action: 'existing' | 'new';
    /** Null for a new customer. */
    id: string | null;
    name: string;
    mobile: string | null;
    /** For a new customer: the row that adds it (this row, or an earlier row of the file that shares it). */
    addedByRow: number | null;
  };
  date: string;
  startTime: string;
  endTime: string;
  endsNextDay: boolean;
  status: ImportedBookingStatus;
  pricePaise: Paise;
  priceFromPayments: boolean;
  payments: PlannedImportPayment[];
  paymentsReceivedOn: string | null;
  balancePaise: Paise;
}

export interface BookingImportCheckRow {
  rowNumber: number;
  status: BookingImportCheckStatus;
  values: PreparedBookingValues;
  /** Null for invalid rows. */
  plan: BookingImportRowPlan | null;
  issues: BookingImportIssue[];
}

export interface BookingImportCheckSummary {
  totalRows: number;
  readyRows: number;
  invalidRows: number;
  /** Ready rows with warnings. */
  warningRows: number;
  /** Customers the import will add, each counted once however many rows it has. */
  newCustomers: number;
  completedBookings: number;
  confirmedBookings: number;
  /** Over ready rows. */
  totalPricePaise: Paise;
  totalPaymentsPaise: Paise;
}

/** Response of POST /booking-imports/check. Nothing is saved. */
export interface BookingImportCheck {
  fileName: string;
  sheetName: string | null;
  headers: string[];
  mapping: BookingImportColumnMapping;
  rows: BookingImportCheckRow[];
  summary: BookingImportCheckSummary;
}

// ── Batches ────────────────────────────────────────────────────

/** pending: saved, nothing imported yet; processing: rows are being imported; completed: no rows are pending. */
export const BOOKING_IMPORT_BATCH_STATUSES = ['pending', 'processing', 'completed'] as const;

export type BookingImportBatchStatus = (typeof BOOKING_IMPORT_BATCH_STATUSES)[number];

export const BOOKING_IMPORT_BATCH_STATUS_LABELS: Record<BookingImportBatchStatus, string> = {
  pending: 'Not started',
  processing: 'In progress',
  completed: 'Completed',
};

export const BOOKING_IMPORT_ROW_STATUSES = ['pending', 'imported', 'failed'] as const;

export type BookingImportRowStatus = (typeof BOOKING_IMPORT_ROW_STATUSES)[number];

export const BOOKING_IMPORT_ROW_STATUS_LABELS: Record<BookingImportRowStatus, string> = {
  pending: 'Pending',
  imported: 'Imported',
  failed: 'Failed',
};

export interface BookingImportBatchDto {
  id: string;
  fileName: string;
  fileType: BookingImportFileType;
  sheetName: string | null;
  status: BookingImportBatchStatus;
  totalRows: number;
  pendingRows: number;
  importedRows: number;
  failedRows: number;
  /** New customers the import added. */
  customersCreated: number;
  createdAt: string;
  createdBy: UserRef | null;
  startedAt: string | null;
  completedAt: string | null;
  /** True while a request is importing its rows (another request must wait). */
  isLocked: boolean;
}

export interface BookingImportRowDto {
  id: string;
  rowNumber: number;
  status: BookingImportRowStatus;
  /** Why the row was not imported. */
  errors: string[];
  bookingDate: string | null;
  groundName: string | null;
  customerName: string | null;
  mobileNumber: string | null;
  startTime: string | null;
  endTime: string | null;
  booking: { id: string; reference: string } | null;
  customer: { id: string; name: string; created: boolean } | null;
  processedAt: string | null;
}

/** Response of POST /booking-imports/:id/process. */
export interface BookingImportProcessResult {
  batch: BookingImportBatchDto;
  /** Rows finished by this request (imported or failed). */
  processedRows: number;
}

export const BOOKING_IMPORTS_MAX_PAGE_SIZE = 100;

export const listBookingImportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(BOOKING_IMPORTS_MAX_PAGE_SIZE).default(20),
});

export type ListBookingImportsQuery = z.infer<typeof listBookingImportsQuerySchema>;

export const listBookingImportRowsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(BOOKING_IMPORTS_MAX_PAGE_SIZE).default(25),
  status: z.enum(BOOKING_IMPORT_ROW_STATUSES).optional(),
});

export type ListBookingImportRowsQuery = z.infer<typeof listBookingImportRowsQuerySchema>;
