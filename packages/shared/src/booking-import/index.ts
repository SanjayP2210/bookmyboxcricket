export * from './batches.js';
export * from './columns.js';
export * from './mapping.js';
export * from './plan.js';
export * from './report.js';
export * from './validate.js';
export * from './values.js';

import type { BookingImportColumnMapping, BookingImportMappingReview } from './mapping.js';
import type { BookingImportSheet, BookingImportSummary } from './validate.js';

/** Request header carrying the uploaded file's name, URI-encoded. The request body is the file itself. */
export const BOOKING_IMPORT_FILE_NAME_HEADER = 'X-File-Name';

/**
 * Response of POST /booking-imports/preview: the parsed sheet and a suggested column mapping. The browser re-runs
 * `validateBookingImportRows` when the user changes the mapping. Nothing is saved.
 */
export interface BookingImportPreview {
  sheet: BookingImportSheet;
  suggestedMapping: BookingImportColumnMapping;
  mappingReview: BookingImportMappingReview;
  /** Validation summary for the suggested mapping; null until every required column is mapped. */
  summary: BookingImportSummary | null;
}
