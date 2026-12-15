import {
  BOOKING_IMPORT_LIMITS,
  cellToText,
  isBlankCell,
  type BookingImportCell,
  type BookingImportSheetRow,
} from '@bookmyboxcricket/shared';

/** A file the user can fix: the message is safe and meant to be shown to them. */
export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportFileError';
  }
}

/** Cuts over-long text so one huge cell cannot bloat the response; validation then reports it as too long. */
export function limitCellText(text: string): string {
  return text.length > BOOKING_IMPORT_LIMITS.maxCellLength ? text.slice(0, BOOKING_IMPORT_LIMITS.maxCellLength) : text;
}

/**
 * Collects the non-blank rows of a sheet as they are read, enforcing the row and column limits early so a large
 * file fails fast instead of filling memory.
 */
export class RowCollector {
  private readonly rows: BookingImportSheetRow[] = [];

  add(rowNumber: number, cells: BookingImportCell[]): void {
    const lastFilled = cells.findLastIndex((cell) => !isBlankCell(cell));
    if (lastFilled === -1) return;
    if (lastFilled >= BOOKING_IMPORT_LIMITS.maxColumns) {
      throw new ImportFileError(`Row ${rowNumber} has more than ${BOOKING_IMPORT_LIMITS.maxColumns} columns`);
    }
    // One header row plus the data rows.
    if (this.rows.length >= BOOKING_IMPORT_LIMITS.maxDataRows + 1) {
      throw new ImportFileError(
        `The file has more than ${BOOKING_IMPORT_LIMITS.maxDataRows.toLocaleString('en-IN')} bookings. Split it into smaller files`,
      );
    }
    this.rows.push({ rowNumber, cells: cells.slice(0, lastFilled + 1).map((cell) => cell ?? null) });
  }

  /** The first non-blank row is the header; the rest are bookings, cut or padded to the header's width. */
  toSheet(): { headers: string[]; rows: BookingImportSheetRow[] } {
    const [header, ...data] = [...this.rows].sort((a, b) => a.rowNumber - b.rowNumber);
    if (!header) throw new ImportFileError('The file is empty');
    const headers = header.cells.map((cell) => cellToText(cell).trim());
    if (data.length === 0) throw new ImportFileError('The file has a header row but no bookings below it');

    return {
      headers,
      rows: data.map((row) => ({
        rowNumber: row.rowNumber,
        cells: headers.map((_header, column) => row.cells[column] ?? null),
      })),
    };
  }
}
