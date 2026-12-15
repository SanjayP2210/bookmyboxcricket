/**
 * The booking import spreadsheet: its columns, the template that documents them and the limits on uploads.
 * Rows are parsed and validated here; the API matches them to facilities and customers and imports them.
 */

export const BOOKING_IMPORT_FIELDS = [
  'bookingDate',
  'groundName',
  'customerName',
  'mobileNumber',
  'startTime',
  'endTime',
  'advance',
  'cash',
  'online',
  'notes',
  /** Optional and last, so files made from the first template (without it) still import. */
  'price',
] as const;

export type BookingImportField = (typeof BOOKING_IMPORT_FIELDS)[number];

/** The amount columns, in template order. */
export const BOOKING_IMPORT_AMOUNT_FIELDS = ['advance', 'cash', 'online'] as const satisfies readonly BookingImportField[];

export type BookingImportAmountField = (typeof BOOKING_IMPORT_AMOUNT_FIELDS)[number];

export interface BookingImportColumn {
  field: BookingImportField;
  /** The exact template header. */
  header: string;
  required: boolean;
  /** The accepted format, for the instructions. */
  format: string;
  description: string;
}

export const BOOKING_IMPORT_COLUMNS: readonly BookingImportColumn[] = [
  {
    field: 'bookingDate',
    header: 'Booking Date',
    required: true,
    format: 'YYYY-MM-DD, e.g. 2026-12-13',
    description: 'The date the booking starts. Past dates are allowed.',
  },
  {
    field: 'groundName',
    header: 'Ground Name',
    required: true,
    format: 'Text',
    description:
      'The facility as it is named in the app (case and extra spaces are ignored). Unknown or inactive facilities are rejected.',
  },
  {
    field: 'customerName',
    header: 'Customer Name',
    required: true,
    format: 'Text',
    description: 'The name of the customer who booked.',
  },
  {
    field: 'mobileNumber',
    header: 'Mobile Number',
    required: false,
    format: 'Phone number, 6 to 15 digits; use + and the country code for numbers outside India',
    description: "The customer's mobile number. Leave blank if unknown.",
  },
  {
    field: 'startTime',
    header: 'Start Time',
    required: true,
    format: '24-hour HH:mm, e.g. 20:00',
    description: 'When the booking starts.',
  },
  {
    field: 'endTime',
    header: 'End Time',
    required: true,
    format: '24-hour HH:mm, e.g. 22:00',
    description: 'When the booking ends. An end time earlier than the start time means the booking ends after midnight.',
  },
  {
    field: 'advance',
    header: 'Advance',
    required: false,
    format: 'Amount in INR, up to 2 decimal places',
    description: 'An advance received. Recorded as an advance payment (method: Other). Leave blank if none.',
  },
  {
    field: 'cash',
    header: 'Cash',
    required: false,
    format: 'Amount in INR, up to 2 decimal places',
    description: 'Cash received. Recorded as a cash payment. Leave blank if none.',
  },
  {
    field: 'online',
    header: 'Online',
    required: false,
    format: 'Amount in INR, up to 2 decimal places',
    description: 'Money received online. Recorded as a payment with method Other. Leave blank if none.',
  },
  {
    field: 'notes',
    header: 'Notes',
    required: false,
    format: 'Text',
    description: 'Anything else about the booking.',
  },
  {
    field: 'price',
    header: 'Price',
    required: false,
    format: 'Amount in INR, up to 2 decimal places',
    description:
      'The booking price. Leave blank to use Advance + Cash + Online. The payments cannot add up to more than the price.',
  },
];

export const BOOKING_IMPORT_COLUMN_BY_FIELD = Object.fromEntries(
  BOOKING_IMPORT_COLUMNS.map((column) => [column.field, column]),
) as Record<BookingImportField, BookingImportColumn>;

export const BOOKING_IMPORT_REQUIRED_FIELDS: readonly BookingImportField[] = BOOKING_IMPORT_COLUMNS.filter(
  (column) => column.required,
).map((column) => column.field);

/** Example rows for the downloadable templates only. They are never shown as data in the app. */
export const BOOKING_IMPORT_TEMPLATE_EXAMPLE_ROWS: readonly (readonly string[])[] = [
  ['2026-12-13', 'Box No. 1', 'Vishal', '9876543210', '20:00', '22:00', '300', '0', '1000', 'Old booking', ''],
  ['2026-12-13', 'Box No. 1', 'Sandip', '9876543211', '22:00', '23:00', '200', '500', '0', '', ''],
  ['2026-12-13', 'Box No. 2', 'Nandika', '9876543212', '18:00', '20:00', '500', '0', '500', '', '1200'],
];

/** General rules shown on the template's Instructions sheet and on the import page. */
export const BOOKING_IMPORT_INSTRUCTIONS: readonly string[] = [
  'Enter one booking per row. Keep the header row exactly as it is.',
  'Dates use YYYY-MM-DD (for example 2026-12-13). Times use the 24-hour clock, HH:mm (for example 20:00).',
  'If the end time is earlier than the start time, the booking is treated as ending after midnight.',
  'Amounts are in Indian Rupees (INR), with at most 2 decimal places. Leave an amount blank if there is none.',
  'Price is optional: when blank, the price is Advance + Cash + Online. Advance and Online are recorded with payment method Other, Cash as Cash.',
  'Ground Name must match one of your active facilities. Customers are matched by mobile number, or by exact name when there is no number; otherwise a new customer is added.',
  'Do not add Day Total or Grand Total rows or columns.',
  'Save the file as .xlsx or as CSV (UTF-8). The bookings are read from the "Bookings" sheet, or from the first sheet.',
];

export const BOOKING_IMPORT_TEMPLATE_SHEET_NAME = 'Bookings';
export const BOOKING_IMPORT_INSTRUCTIONS_SHEET_NAME = 'Instructions';

export const BOOKING_IMPORT_FILE_TYPES = ['xlsx', 'csv'] as const;

export type BookingImportFileType = (typeof BOOKING_IMPORT_FILE_TYPES)[number];

/** Upload limits. They bound memory and response size; they are not business rules. */
export const BOOKING_IMPORT_LIMITS = {
  maxFileBytes: 2 * 1024 * 1024,
  maxDataRows: 5000,
  maxColumns: 50,
  maxFileNameLength: 200,
  maxTextLength: { groundName: 100, customerName: 100, notes: 1000 },
  /** Longest header or cell value kept from a file; anything longer is cut, and then fails the length checks. */
  maxCellLength: 2000,
} as const;
