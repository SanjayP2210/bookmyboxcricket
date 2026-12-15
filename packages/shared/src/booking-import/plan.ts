import { localSlotToUtc, todayInTimeZone, type SlotRules } from '../booking-time.js';
import type { PaymentMethod } from '../bookings.js';
import { cleanCustomerName, createCustomerSchema, type CustomerStatus } from '../customers.js';
import type { Paise } from '../money.js';
import { BOOKING_IMPORT_AMOUNT_FIELDS, type BookingImportAmountField } from './columns.js';
import type { BookingImportIssue, PreparedBookingRow, PreparedBookingValues } from './validate.js';

/**
 * How a checked spreadsheet row becomes a booking and its payments (approved 2026-12-15). Pure rules, shared by the
 * API (which applies them) and the browser (which explains them):
 * - Price: the Price column, or Advance + Cash + Online when it is blank.
 * - Payments: Advance → an advance with method Other; Cash → cash; Online → Other. Blank or zero amounts make none.
 * - Status: a booking that has ended is completed; one that has not (future or under way) is confirmed.
 * - Payment date: the booking date for past bookings, the import date for future ones. Never a future date.
 * - Customers: by normalised mobile number; without one, the one active customer with exactly that name; otherwise
 *   a new customer. Archived customers are never used and never duplicated.
 */

export interface ImportPaymentMapping {
  method: PaymentMethod;
  isAdvance: boolean;
}

export const BOOKING_IMPORT_PAYMENT_MAPPING: Record<BookingImportAmountField, ImportPaymentMapping> = {
  advance: { method: 'other', isAdvance: true },
  cash: { method: 'cash', isAdvance: false },
  online: { method: 'other', isAdvance: false },
};

export interface PlannedImportPayment extends ImportPaymentMapping {
  /** The column the amount came from. */
  source: BookingImportAmountField;
  amountPaise: Paise;
}

/** The booking price: the Price column, or the total of the amount columns when it is blank. */
export function resolveImportPrice(values: Pick<PreparedBookingValues, 'pricePaise' | 'totalRecordedPaise'>): Paise {
  return values.pricePaise ?? values.totalRecordedPaise;
}

/** One payment per non-zero amount column, in column order (advance first). */
export function planImportPayments(amounts: PreparedBookingValues['amounts']): PlannedImportPayment[] {
  const payments: PlannedImportPayment[] = [];
  for (const source of BOOKING_IMPORT_AMOUNT_FIELDS) {
    const amountPaise = amounts[source];
    if (amountPaise === null || amountPaise <= 0) continue;
    payments.push({ source, amountPaise, ...BOOKING_IMPORT_PAYMENT_MAPPING[source] });
  }
  return payments;
}

export type ImportedBookingStatus = 'confirmed' | 'completed';

/** Completed once the booking has ended; confirmed while it is in the future or under way. */
export function importBookingStatus(endAt: Date, now: Date): ImportedBookingStatus {
  return endAt.getTime() <= now.getTime() ? 'completed' : 'confirmed';
}

/** The payments' date: the booking date when it is today or earlier, otherwise today (the import date). */
export function importPaymentDate(bookingDate: string, today: string): string {
  return bookingDate <= today ? bookingDate : today;
}

// ── Customers ──────────────────────────────────────────────────

export interface ImportCustomerCandidate {
  id: string;
  name: string;
  mobile: string | null;
  status: CustomerStatus;
}

export type ImportCustomerMatch<TCandidate extends ImportCustomerCandidate = ImportCustomerCandidate> =
  /** Use this customer. `nameDiffers`: matched by mobile number, but the file spells the name differently. */
  | { kind: 'existing'; customer: TCandidate; nameDiffers: boolean }
  /** No unique match: add a customer. `sameNameCount` active customers already have this name (and no mobile was given). */
  | { kind: 'new'; sameNameCount: number }
  /** The mobile number belongs to an archived customer: the row is rejected. */
  | { kind: 'archived'; customer: TCandidate };

/** Names compare after trimming and collapsing spaces, as customer names are stored; case counts. */
export function isSameCustomerName(a: string, b: string): boolean {
  return cleanCustomerName(a) === cleanCustomerName(b);
}

/**
 * Finds the customer a row belongs to among candidates (the business's customers with the row's mobile number or
 * name). With a mobile number, only that number counts. Without one, exactly one active customer must have the name.
 */
export function matchImportCustomer<TCandidate extends ImportCustomerCandidate>(
  row: { name: string; mobile: string | null },
  candidates: readonly TCandidate[],
): ImportCustomerMatch<TCandidate> {
  if (row.mobile !== null) {
    const holder = candidates.find((candidate) => candidate.mobile === row.mobile);
    if (!holder) return { kind: 'new', sameNameCount: 0 };
    if (holder.status !== 'active') return { kind: 'archived', customer: holder };
    return { kind: 'existing', customer: holder, nameDiffers: !isSameCustomerName(holder.name, row.name) };
  }
  const sameName = candidates.filter(
    (candidate) => candidate.status === 'active' && isSameCustomerName(candidate.name, row.name),
  );
  const [only] = sameName;
  if (sameName.length === 1 && only) return { kind: 'existing', customer: only, nameDiffers: false };
  return { kind: 'new', sameNameCount: sameName.length };
}

/** Issues for a customer match: an error for an archived customer, warnings worth a look. */
export function customerMatchIssues(match: ImportCustomerMatch, rowName: string): BookingImportIssue[] {
  switch (match.kind) {
    case 'archived':
      return [
        {
          field: 'mobileNumber',
          code: 'archived_customer',
          severity: 'error',
          message: `This mobile number belongs to an archived customer (${match.customer.name}). Reactivate them first.`,
        },
      ];
    case 'existing':
      return match.nameDiffers
        ? [
            {
              field: 'customerName',
              code: 'customer_match',
              severity: 'warning',
              message: `Matched by mobile number to ${match.customer.name}; the name in the file (${rowName}) is not used`,
            },
          ]
        : [];
    case 'new':
      return match.sameNameCount > 1
        ? [
            {
              field: 'customerName',
              code: 'customer_match',
              severity: 'warning',
              message: `${match.sameNameCount} customers are named ${rowName}, so a new customer will be added. Add a mobile number to choose one.`,
            },
          ]
        : [];
  }
}

/** A new customer's name and mobile, checked like one added in the app. */
export function newImportCustomerInput(row: { name: string; mobile: string | null }) {
  return createCustomerSchema.safeParse({ name: row.name, mobile: row.mobile });
}

// ── A row's booking ────────────────────────────────────────────

/** What a row books, apart from the facility and customer, which need the business's data. */
export interface ImportBookingDraft {
  date: string;
  startTime: string;
  endTime: string;
  startAt: Date;
  endAt: Date;
  endsNextDay: boolean;
  status: ImportedBookingStatus;
  pricePaise: Paise;
  /** The price came from the amount columns (the Price column was blank). */
  priceFromPayments: boolean;
  payments: PlannedImportPayment[];
  /** Null when there are no payments. */
  paymentsReceivedOn: string | null;
  notes: string | null;
}

export type ImportBookingDraftResult = { ok: true; draft: ImportBookingDraft } | { ok: false; issues: BookingImportIssue[] };

/**
 * Turns a parsed row into a booking draft under the business's timezone and booking interval, as of `now`. Rows that
 * failed parsing are refused; times off the 30-minute marks, or lengths that are not a whole number of the business's
 * interval, are refused like a booking made in the app (never moved to fit).
 */
export function draftImportBooking(row: PreparedBookingRow, rules: SlotRules, now: Date): ImportBookingDraftResult {
  const { bookingDate, startTime, endTime } = row.values;
  if (row.status === 'invalid' || !bookingDate || !startTime || !endTime) {
    return { ok: false, issues: row.issues.filter((issue) => issue.severity === 'error') };
  }
  const slot = localSlotToUtc({ date: bookingDate, startTime, endTime }, rules);
  if (!slot.ok) {
    const field = slot.field === 'date' ? 'bookingDate' : slot.field;
    return { ok: false, issues: [{ field, code: 'invalid_slot', severity: 'error', message: slot.message }] };
  }
  const payments = planImportPayments(row.values.amounts);
  return {
    ok: true,
    draft: {
      date: bookingDate,
      startTime,
      endTime,
      startAt: slot.startAt,
      endAt: slot.endAt,
      endsNextDay: slot.endsNextDay,
      status: importBookingStatus(slot.endAt, now),
      pricePaise: resolveImportPrice(row.values),
      priceFromPayments: row.values.pricePaise === null,
      payments,
      paymentsReceivedOn: payments.length > 0 ? importPaymentDate(bookingDate, todayInTimeZone(rules.timeZone, now)) : null,
      notes: row.values.notes,
    },
  };
}
