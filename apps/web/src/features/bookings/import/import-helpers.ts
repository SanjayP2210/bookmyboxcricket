import {
  BOOKING_IMPORT_FILE_TYPES,
  BOOKING_IMPORT_LIMITS,
  type BookingImportFileType,
  type BookingImportBatchDto,
  type BookingImportBatchStatus,
  type BookingImportCheckRow,
} from '@bookmyboxcricket/shared';
import type { BadgeTone } from '@/components/ui/Badge';

export const ACCEPTED_FILE_EXTENSIONS = BOOKING_IMPORT_FILE_TYPES.map((type) => `.${type}`).join(',');
export const MAX_FILE_MEGABYTES = BOOKING_IMPORT_LIMITS.maxFileBytes / (1024 * 1024);

/** A quick check before uploading. The API checks the file again, including its content. */
export function checkImportFile(file: Pick<File, 'name' | 'size'>): { fileType: BookingImportFileType } | { error: string } {
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  const fileType = BOOKING_IMPORT_FILE_TYPES.find((type) => type === extension);
  if (!fileType) {
    return {
      error:
        extension === 'xls'
          ? 'Old Excel files (.xls) are not supported. Save the file as .xlsx and try again.'
          : 'Choose an Excel (.xlsx) or CSV (.csv) file.',
    };
  }
  if (file.size === 0) return { error: 'This file is empty.' };
  if (file.size > BOOKING_IMPORT_LIMITS.maxFileBytes) {
    return { error: `This file is larger than ${MAX_FILE_MEGABYTES} MB. Split it into smaller files.` };
  }
  return { fileType };
}

/** "2 h", "1 h 30 min", "45 min". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export const ROW_FILTERS = ['all', 'invalid', 'warning', 'ready'] as const;

export type RowFilter = (typeof ROW_FILTERS)[number];

export const ROW_FILTER_LABELS: Record<RowFilter, string> = {
  all: 'All rows',
  invalid: 'Rows that will not import',
  warning: 'Rows to review',
  ready: 'Rows without problems',
};

/** A checked row: ready, ready with warnings to review, or invalid (it will not be imported). */
export function checkRowState(row: Pick<BookingImportCheckRow, 'status' | 'issues'>): 'ready' | 'warning' | 'invalid' {
  if (row.status === 'invalid') return 'invalid';
  return row.issues.length > 0 ? 'warning' : 'ready';
}

export function filterCheckRows<TRow extends Pick<BookingImportCheckRow, 'status' | 'issues'>>(
  rows: readonly TRow[],
  filter: RowFilter,
): TRow[] {
  return filter === 'all' ? [...rows] : rows.filter((row) => checkRowState(row) === filter);
}

/** A fresh idempotency key for one import confirmation. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

/** The error report's file name, from the uploaded file's: "December.xlsx" → "December-problems.csv". */
export function errorReportFileName(sourceFileName: string): string {
  const base = sourceFileName.replace(/\.[^.]+$/, '') || 'bookings';
  return `${base}-problems.csv`;
}

/** A link styled as a secondary button. */
export const LINK_BUTTON_CLASSES =
  'inline-flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 ring-inset hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400';

export const BATCH_STATUS_TONES: Record<BookingImportBatchStatus, BadgeTone> = {
  pending: 'neutral',
  processing: 'info',
  completed: 'success',
};

/** Rows finished (imported or failed) and the whole-number percentage of all rows. */
export function importProgress(batch: Pick<BookingImportBatchDto, 'totalRows' | 'importedRows' | 'failedRows'>) {
  const doneRows = batch.importedRows + batch.failedRows;
  const percent = batch.totalRows === 0 ? 100 : Math.floor((doneRows / batch.totalRows) * 100);
  return { doneRows, percent };
}
