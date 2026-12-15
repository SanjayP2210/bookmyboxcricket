import {
  BOOKING_IMPORT_FILE_TYPES,
  BOOKING_IMPORT_LIMITS,
  type BookingImportFileType,
  type PreparedBookingRow,
} from '@bookmyboxcricket/shared';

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

export const ROW_FILTERS = ['all', 'invalid', 'warning', 'valid'] as const;

export type RowFilter = (typeof ROW_FILTERS)[number];

export const ROW_FILTER_LABELS: Record<RowFilter, string> = {
  all: 'All rows',
  invalid: 'Rows with errors',
  warning: 'Rows to review',
  valid: 'Rows without problems',
};

export function filterPreparedRows(rows: readonly PreparedBookingRow[], filter: RowFilter): PreparedBookingRow[] {
  return filter === 'all' ? [...rows] : rows.filter((row) => row.status === filter);
}

/** The error report's file name, from the uploaded file's: "December.xlsx" → "December-problems.csv". */
export function errorReportFileName(sourceFileName: string): string {
  const base = sourceFileName.replace(/\.[^.]+$/, '') || 'bookings';
  return `${base}-problems.csv`;
}
