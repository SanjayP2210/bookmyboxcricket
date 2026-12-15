import {
  BOOKING_IMPORT_COLUMNS,
  BOOKING_IMPORT_FIELDS,
  BOOKING_IMPORT_REQUIRED_FIELDS,
  type BookingImportField,
} from './columns.js';

/** Which file column (0-based index into the header row) holds each field. Null when not in the file. */
export type BookingImportColumnMapping = Record<BookingImportField, number | null>;

export function emptyBookingImportMapping(): BookingImportColumnMapping {
  return Object.fromEntries(BOOKING_IMPORT_FIELDS.map((field) => [field, null])) as BookingImportColumnMapping;
}

/** Case, spacing and punctuation are ignored when matching headers: "booking_date" matches "Booking Date". */
export function normalizeImportHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Maps every column whose header matches a template header. Other headers are left for the user to map. */
export function suggestBookingImportMapping(headers: readonly string[]): BookingImportColumnMapping {
  const mapping = emptyBookingImportMapping();
  const used = new Set<number>();
  for (const column of BOOKING_IMPORT_COLUMNS) {
    const wanted = normalizeImportHeader(column.header);
    const index = headers.findIndex((header, position) => !used.has(position) && normalizeImportHeader(header) === wanted);
    if (index !== -1) {
      mapping[column.field] = index;
      used.add(index);
    }
  }
  return mapping;
}

export interface BookingImportMappingReview {
  /** Required fields with no column. */
  missingRequired: BookingImportField[];
  /** Optional fields with no column; they are read as blank. */
  missingOptional: BookingImportField[];
  /** File columns with a header that no field uses; they are ignored. */
  unmatchedColumns: number[];
  /** Columns chosen for more than one field. */
  duplicateColumns: Array<{ column: number; fields: BookingImportField[] }>;
  /** Fields pointing at a column the file does not have. */
  invalidFields: BookingImportField[];
  /** True when the rows can be validated with this mapping. */
  isComplete: boolean;
}

export function reviewBookingImportMapping(
  mapping: BookingImportColumnMapping,
  headers: readonly string[],
): BookingImportMappingReview {
  const fieldsByColumn = new Map<number, BookingImportField[]>();
  const invalidFields: BookingImportField[] = [];

  for (const field of BOOKING_IMPORT_FIELDS) {
    const column = mapping[field];
    if (column === null) continue;
    if (!Number.isInteger(column) || column < 0 || column >= headers.length) {
      invalidFields.push(field);
      continue;
    }
    fieldsByColumn.set(column, [...(fieldsByColumn.get(column) ?? []), field]);
  }

  const missingRequired = BOOKING_IMPORT_REQUIRED_FIELDS.filter((field) => mapping[field] === null);
  const missingOptional = BOOKING_IMPORT_FIELDS.filter(
    (field) => mapping[field] === null && !BOOKING_IMPORT_REQUIRED_FIELDS.includes(field),
  );
  const unmatchedColumns = headers
    .map((header, column) => ({ header, column }))
    .filter(({ header, column }) => header.trim() !== '' && !fieldsByColumn.has(column))
    .map(({ column }) => column);
  const duplicateColumns = [...fieldsByColumn.entries()]
    .filter(([, fields]) => fields.length > 1)
    .map(([column, fields]) => ({ column, fields }));

  return {
    missingRequired,
    missingOptional,
    unmatchedColumns,
    duplicateColumns,
    invalidFields,
    isComplete: missingRequired.length === 0 && duplicateColumns.length === 0 && invalidFields.length === 0,
  };
}
