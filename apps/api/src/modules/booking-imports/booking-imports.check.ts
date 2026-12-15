import {
  cleanCustomerName,
  customerMatchIssues,
  describeSlot,
  draftImportBooking,
  facilityNameKey,
  matchImportCustomer,
  newImportCustomerInput,
  SLOT_HOLDING_STATUSES,
  sumPaise,
  validateBookingImportRows,
  type BookingImportCheck,
  type BookingImportCheckRow,
  type BookingImportColumnMapping,
  type BookingImportIssue,
  type BookingImportSheet,
  type ImportCustomerCandidate,
} from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import type { TenantContext } from '../auth/auth.types.js';
import { Booking } from '../bookings/bookings.model.js';
import { Customer } from '../customers/customers.model.js';
import { nameKeyOf } from '../customers/customers.service.js';
import { Facility } from '../facilities/facilities.model.js';

/**
 * Checks every row of a file against the business's data, read-only: the facility (unknown or inactive grounds are
 * rejected), the customer (matched by mobile, then exact name; archived customers rejected), the slot (the business's
 * timezone and time step), the price and payments, and conflicts with saved bookings and with earlier rows of the
 * file at the same facility. Rows are taken in file order, as they will be imported, so the first of two
 * overlapping rows is the one that can be imported.
 *
 * Importing re-checks each row inside its own transaction; this check predicts that result for the preview.
 */

/** In-file duplicate and overlap warnings compare ground names as written; here they become facility conflicts. */
const SUPERSEDED_ISSUES = new Set(['duplicate_in_file', 'overlap_in_file']);

interface Interval {
  startAt: Date;
  endAt: Date;
  label: string;
}

const overlaps = (a: { startAt: Date; endAt: Date }, b: { startAt: Date; endAt: Date }) =>
  a.startAt.getTime() < b.endAt.getTime() && b.startAt.getTime() < a.endAt.getTime();

/** A customer the import will add, so later rows of the file match it as they will when imported. */
interface PlannedCustomer extends ImportCustomerCandidate {
  isNew: boolean;
  /** For a customer the import adds: the row that adds it. */
  addedByRow: number | null;
}

export async function checkBookingImportRows(
  tenant: TenantContext,
  sheet: BookingImportSheet,
  mapping: BookingImportColumnMapping,
  now: Date,
): Promise<BookingImportCheck> {
  const validation = validateBookingImportRows(sheet, mapping);
  const rules = { timeZone: tenant.business.timezone, stepMinutes: tenant.business.bookingTimeStepMinutes };

  const facilities = await Facility.find({ tenantId: tenant.tenantId }).select('name nameKey status').lean();
  const facilityByKey = new Map(facilities.map((facility) => [facility.nameKey, facility]));

  // Every customer a row could match: by the rows' mobile numbers, or by their names when a row has no number.
  const mobiles = new Set<string>();
  const nameKeys = new Set<string>();
  for (const { values } of validation.rows) {
    if (values.mobileNumber) mobiles.add(values.mobileNumber);
    else if (values.customerName) nameKeys.add(nameKeyOf(cleanCustomerName(values.customerName)));
  }
  const existingCustomers = await Customer.find({
    tenantId: tenant.tenantId,
    $or: [{ mobile: { $in: [...mobiles] } }, { nameKey: { $in: [...nameKeys] } }],
  })
    .select('name mobile status')
    .lean();
  const customers: PlannedCustomer[] = existingCustomers.map((customer) => ({
    id: customer._id.toString(),
    name: customer.name,
    mobile: customer.mobile ?? null,
    status: customer.status,
    isNew: false,
    addedByRow: null,
  }));

  // Saved bookings that could clash, per facility, over the dates the file covers.
  const drafts = validation.rows.map((row) => ({ row, draft: draftImportBooking(row, rules, now) }));
  const savedByFacility = await loadSavedBookings(tenant, drafts.flatMap(({ draft }) => (draft.ok ? [draft.draft] : [])));
  const acceptedByFacility = new Map<string, Interval[]>();

  const rows: BookingImportCheckRow[] = drafts.map(({ row, draft }) => {
    const warnings = row.issues.filter((issue) => issue.severity === 'warning' && !SUPERSEDED_ISSUES.has(issue.code));
    const invalid = (issues: BookingImportIssue[]): BookingImportCheckRow => ({
      rowNumber: row.rowNumber,
      status: 'invalid',
      values: row.values,
      plan: null,
      issues: [...issues, ...warnings],
    });
    if (!draft.ok) return invalid(draft.issues);
    const { values } = row;
    const groundName = values.groundName ?? '';
    const customerName = values.customerName ?? '';

    const errors: BookingImportIssue[] = [];
    const facility = facilityByKey.get(facilityNameKey(groundName));
    if (!facility) {
      errors.push({
        field: 'groundName',
        code: 'unknown_facility',
        severity: 'error',
        message: `No facility is named “${groundName}”. Add it under Facilities or correct the name.`,
      });
    } else if (facility.status !== 'active') {
      errors.push({
        field: 'groundName',
        code: 'inactive_facility',
        severity: 'error',
        message: `${facility.name} is inactive and takes no bookings.`,
      });
    }

    const match = matchImportCustomer({ name: customerName, mobile: values.mobileNumber }, customers);
    const matchIssues = customerMatchIssues(match, customerName);
    errors.push(...matchIssues.filter((issue) => issue.severity === 'error'));
    warnings.push(...matchIssues.filter((issue) => issue.severity === 'warning'));
    const newCustomer = match.kind === 'new' ? newImportCustomerInput({ name: customerName, mobile: values.mobileNumber }) : null;
    if (newCustomer && !newCustomer.success) {
      errors.push({
        field: 'customerName',
        code: 'invalid_customer',
        severity: 'error',
        message: `A new customer cannot be added: ${newCustomer.error.issues.map((issue) => issue.message).join('; ')}`,
      });
    }

    const slot = draft.draft;
    if (facility && facility.status === 'active') {
      const key = facility._id.toString();
      const saved = (savedByFacility.get(key) ?? []).find((booking) => overlaps(booking, slot));
      const earlier = (acceptedByFacility.get(key) ?? []).find((interval) => overlaps(interval, slot));
      if (saved) {
        errors.push({ field: 'startTime', code: 'booking_conflict', severity: 'error', message: saved.label });
      } else if (earlier) {
        errors.push({
          field: 'startTime',
          code: 'conflict_in_file',
          severity: 'error',
          message: `Overlaps ${earlier.label} at ${facility.name}; only the first of the two can be imported.`,
        });
      }
    }
    if (errors.length > 0 || !facility) return invalid(errors);

    let customer: PlannedCustomer;
    if (match.kind === 'existing') {
      customer = match.customer;
    } else {
      customer = {
        id: `row-${row.rowNumber}`,
        name: newCustomer?.success ? newCustomer.data.name : cleanCustomerName(customerName),
        mobile: values.mobileNumber,
        status: 'active',
        isNew: true,
        addedByRow: row.rowNumber,
      };
      customers.push(customer);
    }
    const key = facility._id.toString();
    acceptedByFacility.set(key, [...(acceptedByFacility.get(key) ?? []), { ...slot, label: `row ${row.rowNumber}` }]);

    const paidPaise = sumPaise(slot.payments.map((payment) => payment.amountPaise));
    return {
      rowNumber: row.rowNumber,
      status: 'ready',
      values,
      plan: {
        facility: { id: facility._id.toString(), name: facility.name },
        customer: {
          action: customer.isNew ? 'new' : 'existing',
          id: customer.isNew ? null : customer.id,
          name: customer.name,
          mobile: customer.mobile,
          addedByRow: customer.addedByRow,
        },
        date: slot.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        endsNextDay: slot.endsNextDay,
        status: slot.status,
        pricePaise: slot.pricePaise,
        priceFromPayments: slot.priceFromPayments,
        payments: slot.payments,
        paymentsReceivedOn: slot.paymentsReceivedOn,
        balancePaise: slot.pricePaise - paidPaise,
      },
      issues: warnings,
    };
  });

  const ready = rows.flatMap((row) => (row.plan ? [row.plan] : []));
  return {
    fileName: sheet.fileName,
    sheetName: sheet.sheetName,
    headers: sheet.headers,
    mapping,
    rows,
    summary: {
      totalRows: rows.length,
      readyRows: ready.length,
      invalidRows: rows.length - ready.length,
      warningRows: rows.filter((row) => row.status === 'ready' && row.issues.length > 0).length,
      newCustomers: rows.filter((row) => row.plan?.customer.addedByRow === row.rowNumber).length,
      completedBookings: ready.filter((plan) => plan.status === 'completed').length,
      confirmedBookings: ready.filter((plan) => plan.status === 'confirmed').length,
      totalPricePaise: sumPaise(ready.map((plan) => plan.pricePaise)),
      totalPaymentsPaise: sumPaise(ready.flatMap((plan) => plan.payments.map((payment) => payment.amountPaise))),
    },
  };
}

/** Slot-holding bookings of the business between the earliest start and latest end of the drafts, by facility. */
async function loadSavedBookings(
  tenant: TenantContext,
  drafts: Array<{ startAt: Date; endAt: Date }>,
): Promise<Map<string, Interval[]>> {
  const byFacility = new Map<string, Interval[]>();
  if (drafts.length === 0) return byFacility;
  const from = new Date(Math.min(...drafts.map((draft) => draft.startAt.getTime())));
  const to = new Date(Math.max(...drafts.map((draft) => draft.endAt.getTime())));
  const bookings = await Booking.find({
    tenantId: tenant.tenantId,
    status: { $in: SLOT_HOLDING_STATUSES },
    startAt: { $lt: to },
    endAt: { $gt: from },
  })
    .select('facilityId reference startAt endAt')
    .lean<Array<{ facilityId: Types.ObjectId; reference: string; startAt: Date; endAt: Date }>>();
  for (const booking of bookings) {
    const taken = describeSlot(booking.startAt, booking.endAt, tenant.business.timezone);
    const label = `Already booked ${taken.startTime}–${taken.endTime}${taken.endsNextDay ? ' (next day)' : ''} on ${taken.date} (${booking.reference}).`;
    const key = booking.facilityId.toString();
    byFacility.set(key, [...(byFacility.get(key) ?? []), { startAt: booking.startAt, endAt: booking.endAt, label }]);
  }
  return byFacility;
}
