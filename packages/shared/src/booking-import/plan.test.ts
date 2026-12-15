import { describe, expect, it } from 'vitest';
import { normalizeMobileNumber } from '../phone.js';
import { BOOKING_IMPORT_COLUMNS } from './columns.js';
import { suggestBookingImportMapping } from './mapping.js';
import {
  BOOKING_IMPORT_PAYMENT_MAPPING,
  customerMatchIssues,
  draftImportBooking,
  importBookingStatus,
  importPaymentDate,
  matchImportCustomer,
  newImportCustomerInput,
  planImportPayments,
  resolveImportPrice,
  type ImportCustomerCandidate,
} from './plan.js';
import { buildFailedRowsCsv } from './report.js';
import { validateBookingImportRows } from './validate.js';
import type { BookingImportCell } from './values.js';

const HEADERS = BOOKING_IMPORT_COLUMNS.map((column) => column.header);
const MAPPING = suggestBookingImportMapping(HEADERS);
const RULES = { timeZone: 'Asia/Kolkata', stepMinutes: 30 };

/** One row in template order: date, ground, name, mobile, start, end, advance, cash, online, notes, price. */
function prepare(cells: BookingImportCell[]) {
  const [row] = validateBookingImportRows({ rows: [{ rowNumber: 2, cells }], dateSystem: '1900' }, MAPPING).rows;
  if (!row) throw new Error('no row');
  return row;
}

describe('price', () => {
  it('uses the Price column when given', () => {
    const row = prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '300', '', '', '', '1,500']);
    expect(row.values.pricePaise).toBe(150000);
    expect(resolveImportPrice(row.values)).toBe(150000);
  });

  it('is Advance + Cash + Online when Price is blank', () => {
    const row = prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '300', '0', '1000.50', '', '']);
    expect(row.values.pricePaise).toBeNull();
    expect(resolveImportPrice(row.values)).toBe(130050);
  });

  it('is zero when no amounts are given (a ₹0 booking)', () => {
    expect(resolveImportPrice(prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00']).values)).toBe(0);
  });

  it('rejects payments that add up to more than the price', () => {
    const row = prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '500', '600', '', '', '1000']);
    expect(row.status).toBe('invalid');
    expect(row.issues).toEqual([
      expect.objectContaining({ field: 'price', code: 'payments_exceed_price', severity: 'error' }),
    ]);
  });

  it('accepts payments equal to the price and rejects unreadable or oversized prices', () => {
    expect(prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '500', '500', '', '', '1000']).status).toBe('valid');
    expect(prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '', '', '', '', 'free']).issues[0]).toMatchObject({
      field: 'price',
      code: 'invalid_amount',
    });
    expect(prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '', '', '', '', '99999999999']).issues[0]).toMatchObject({
      field: 'price',
      message: expect.stringMatching(/too large/),
    });
  });
});

describe('payment mapping', () => {
  it('maps Advance to an advance with method Other, Cash to cash and Online to Other', () => {
    expect(BOOKING_IMPORT_PAYMENT_MAPPING).toEqual({
      advance: { method: 'other', isAdvance: true },
      cash: { method: 'cash', isAdvance: false },
      online: { method: 'other', isAdvance: false },
    });
    expect(planImportPayments({ advance: 30000, cash: 50000, online: 100000 })).toEqual([
      { source: 'advance', amountPaise: 30000, method: 'other', isAdvance: true },
      { source: 'cash', amountPaise: 50000, method: 'cash', isAdvance: false },
      { source: 'online', amountPaise: 100000, method: 'other', isAdvance: false },
    ]);
  });

  it('records no payment for blank or zero amounts', () => {
    expect(planImportPayments({ advance: null, cash: 0, online: 2500 })).toEqual([
      { source: 'online', amountPaise: 2500, method: 'other', isAdvance: false },
    ]);
    expect(planImportPayments({ advance: null, cash: null, online: null })).toEqual([]);
  });
});

describe('status and payment dates', () => {
  const now = new Date('2026-12-15T10:00:00.000Z');

  it('completes bookings that have ended and confirms future or ongoing ones', () => {
    expect(importBookingStatus(new Date('2026-12-15T09:00:00.000Z'), now)).toBe('completed');
    expect(importBookingStatus(now, now)).toBe('completed');
    expect(importBookingStatus(new Date('2026-12-15T10:30:00.000Z'), now)).toBe('confirmed');
  });

  it('dates payments on the booking date for past bookings and the import date for future ones', () => {
    expect(importPaymentDate('2026-12-01', '2026-12-15')).toBe('2026-12-01');
    expect(importPaymentDate('2026-12-15', '2026-12-15')).toBe('2026-12-15');
    expect(importPaymentDate('2027-01-10', '2026-12-15')).toBe('2026-12-15');
  });

  it('drafts a past booking as completed, paid on its date, in the business timezone', () => {
    const row = prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '300', '', '1000', 'Old', '']);
    const result = draftImportBooking(row, RULES, now);
    expect(result).toEqual({
      ok: true,
      draft: expect.objectContaining({
        startAt: new Date('2026-12-13T14:30:00.000Z'),
        endAt: new Date('2026-12-13T16:30:00.000Z'),
        status: 'completed',
        pricePaise: 130000,
        priceFromPayments: true,
        paymentsReceivedOn: '2026-12-13',
        notes: 'Old',
      }),
    });
  });

  it('drafts a booking under way or in the future as confirmed, paid today', () => {
    // 15:00–16:30 IST on 15 Dec is 09:30–11:00 UTC: under way at 10:00 UTC.
    const ongoing = draftImportBooking(prepare(['2026-12-15', 'Box 1', 'Asha', '', '15:00', '16:30', '100']), RULES, now);
    expect(ongoing.ok && ongoing.draft).toMatchObject({ status: 'confirmed', paymentsReceivedOn: '2026-12-15' });
    const future = draftImportBooking(prepare(['2027-02-01', 'Box 1', 'Asha', '', '15:00', '16:30', '100']), RULES, now);
    expect(future.ok && future.draft).toMatchObject({ status: 'confirmed', paymentsReceivedOn: '2026-12-15' });
    const unpaid = draftImportBooking(prepare(['2027-02-01', 'Box 1', 'Asha', '', '15:00', '16:30']), RULES, now);
    expect(unpaid.ok && unpaid.draft).toMatchObject({ paymentsReceivedOn: null, pricePaise: 0, payments: [] });
  });

  it('refuses times off the business time step, and rows that failed parsing', () => {
    const offStep = draftImportBooking(prepare(['2026-12-13', 'Box 1', 'Asha', '', '20:15', '22:00']), RULES, now);
    expect(offStep).toEqual({
      ok: false,
      issues: [expect.objectContaining({ field: 'startTime', code: 'invalid_slot', severity: 'error' })],
    });
    const broken = draftImportBooking(prepare(['2026-13-01', 'Box 1', 'Asha', '', '20:00', '22:00']), RULES, now);
    expect(broken.ok).toBe(false);
  });

  it("uses the business's booking interval: whole intervals are imported, other lengths refused, never moved", () => {
    const row = (start: string, end: string) => prepare(['2026-12-13', 'Box 1', 'Asha', '', start, end, '100']);
    const at = (stepMinutes: number) => ({ timeZone: 'Asia/Kolkata', stepMinutes });

    const aligned = draftImportBooking(row('10:00', '13:00'), at(90), now);
    expect(aligned).toMatchObject({ ok: true, draft: { startTime: '10:00', endTime: '13:00' } });
    expect(draftImportBooking(row('22:30', '01:00'), at(150), now)).toMatchObject({ ok: true, draft: { endsNextDay: true } });

    // The same row is fine at 30 or 60 minutes but not at 90.
    const misaligned = row('10:00', '11:00');
    expect(draftImportBooking(misaligned, at(30), now).ok).toBe(true);
    expect(draftImportBooking(misaligned, at(60), now).ok).toBe(true);
    expect(draftImportBooking(misaligned, at(90), now)).toEqual({
      ok: false,
      issues: [
        expect.objectContaining({
          field: 'endTime',
          code: 'invalid_slot',
          message: expect.stringContaining('multiple of 1 hour 30 minutes'),
        }),
      ],
    });
  });
});

describe('customer matching', () => {
  const candidate = (id: string, name: string, mobile: string | null, status: 'active' | 'archived' = 'active') =>
    ({ id, name, mobile, status }) satisfies ImportCustomerCandidate;

  it('matches by the normalised mobile number first, whatever the name', () => {
    const mobile = normalizeMobileNumber('+91 98765-43210');
    expect(mobile).toBe('9876543210');
    const priya = candidate('1', 'Priya Sharma', '9876543210');
    const match = matchImportCustomer({ name: 'Priya S', mobile }, [priya, candidate('2', 'Priya S', null)]);
    expect(match).toEqual({ kind: 'existing', customer: priya, nameDiffers: true });
    expect(customerMatchIssues(match, 'Priya S')).toEqual([expect.objectContaining({ severity: 'warning', code: 'customer_match' })]);
  });

  it('adds a customer when the mobile number is new, even if the name exists', () => {
    expect(matchImportCustomer({ name: 'Priya', mobile: '9000000000' }, [candidate('1', 'Priya', null)])).toEqual({
      kind: 'new',
      sameNameCount: 0,
    });
  });

  it('rejects a mobile number held by an archived customer', () => {
    const archived = candidate('1', 'Old Priya', '9876543210', 'archived');
    const match = matchImportCustomer({ name: 'Priya', mobile: '9876543210' }, [archived]);
    expect(match).toEqual({ kind: 'archived', customer: archived });
    expect(customerMatchIssues(match, 'Priya')).toEqual([expect.objectContaining({ severity: 'error', code: 'archived_customer' })]);
  });

  it('without a mobile, uses the one active customer with exactly that name', () => {
    const asha = candidate('1', 'Asha Rao', '9876543210');
    expect(matchImportCustomer({ name: '  Asha   Rao ', mobile: null }, [asha])).toEqual({
      kind: 'existing',
      customer: asha,
      nameDiffers: false,
    });
    // Case counts: an exact match only.
    expect(matchImportCustomer({ name: 'asha rao', mobile: null }, [asha])).toEqual({ kind: 'new', sameNameCount: 0 });
  });

  it('adds a customer when the name matches none or several, ignoring archived customers', () => {
    expect(matchImportCustomer({ name: 'Asha', mobile: null }, [candidate('1', 'Asha', null, 'archived')])).toEqual({
      kind: 'new',
      sameNameCount: 0,
    });
    const several = matchImportCustomer({ name: 'Asha', mobile: null }, [candidate('1', 'Asha', null), candidate('2', 'Asha', '9000000000')]);
    expect(several).toEqual({ kind: 'new', sameNameCount: 2 });
    expect(customerMatchIssues(several, 'Asha')[0]?.message).toMatch(/2 customers are named Asha/);
  });

  it('checks a new customer like one added in the app', () => {
    expect(newImportCustomerInput({ name: 'A', mobile: null }).success).toBe(false);
    expect(newImportCustomerInput({ name: ' Asha  Rao ', mobile: '9876543210' })).toMatchObject({
      success: true,
      data: { name: 'Asha Rao', mobile: '9876543210' },
    });
  });
});

describe('buildFailedRowsCsv', () => {
  it('lists failed rows with their errors and original cells, formula-safe', () => {
    const csv = buildFailedRowsCsv(['Date', 'Name'], [{ rowNumber: 3, errors: ['Unknown ground', 'Bad time'], cells: ['2026-12-13', '=cmd()'] }]);
    expect(csv).toBe('"Row","Errors","Date","Name"\r\n"3","Unknown ground; Bad time","2026-12-13","\'=cmd()"\r\n');
  });
});
