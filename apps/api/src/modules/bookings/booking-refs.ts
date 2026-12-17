import type { Types } from 'mongoose';
import { Customer } from '../customers/customers.model.js';
import { Facility } from '../facilities/facilities.model.js';
import { USER_REF_FIELDS, type PopulatedUserRef } from '../users/users.mapper.js';
import { User } from '../users/users.model.js';
import type { BookingLean, PaymentLean, PaymentListLean } from './bookings.mapper.js';
import { Booking, type BookingRecord } from './bookings.model.js';
import type { PaymentRecord } from './payments.model.js';

/**
 * Fills in the records that bookings and payments point to (facility, customer, the users who acted) with one query
 * per collection for the whole page. Mongoose's `populate` sends one query per path, so six paths on a booking meant
 * six queries, four of them on the same `users` collection. The results have the same shape `populate().lean()` gave.
 * Facilities and customers are looked up inside the caller's business only.
 */

export type BookingRaw = BookingRecord & { _id: Types.ObjectId };
export type PaymentRaw = PaymentRecord & { _id: Types.ObjectId };

type Id = Types.ObjectId | null | undefined;

const uniqueIds = (ids: readonly Id[]): Types.ObjectId[] => {
  const byKey = new Map<string, Types.ObjectId>();
  for (const id of ids) if (id) byKey.set(id.toString(), id);
  return [...byKey.values()];
};

async function loadUsers(ids: readonly Id[]): Promise<Map<string, NonNullable<PopulatedUserRef>>> {
  const unique = uniqueIds(ids);
  if (unique.length === 0) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select(USER_REF_FIELDS).lean();
  return new Map(users.map((user) => [user._id.toString(), { _id: user._id, fullName: user.fullName, email: user.email }]));
}

async function loadFacilities(tenantId: Types.ObjectId, ids: readonly Id[]): Promise<Map<string, { _id: Types.ObjectId; name: string }>> {
  const unique = uniqueIds(ids);
  if (unique.length === 0) return new Map();
  const facilities = await Facility.find({ tenantId, _id: { $in: unique } }).select('name').lean();
  return new Map(facilities.map((facility) => [facility._id.toString(), { _id: facility._id, name: facility.name }]));
}

async function loadCustomers(
  tenantId: Types.ObjectId,
  ids: readonly Id[],
): Promise<Map<string, { _id: Types.ObjectId; name: string; mobile: string | null }>> {
  const unique = uniqueIds(ids);
  if (unique.length === 0) return new Map();
  const customers = await Customer.find({ tenantId, _id: { $in: unique } }).select('name mobile').lean();
  return new Map(customers.map((customer) => [customer._id.toString(), { _id: customer._id, name: customer.name, mobile: customer.mobile }]));
}

async function loadBookings(tenantId: Types.ObjectId, ids: readonly Id[]) {
  const unique = uniqueIds(ids);
  if (unique.length === 0) return [];
  return Booking.find({ tenantId, _id: { $in: unique } })
    .select('reference status facilityId')
    .lean();
}

const lookup = <T>(map: Map<string, T>, id: Id): T | null => (id ? (map.get(id.toString()) ?? null) : null);

export async function attachBookingRefs(tenantId: Types.ObjectId, bookings: readonly BookingRaw[]): Promise<BookingLean[]> {
  const [facilities, customers, users] = await Promise.all([
    loadFacilities(tenantId, bookings.map((booking) => booking.facilityId)),
    loadCustomers(tenantId, bookings.map((booking) => booking.customerId)),
    loadUsers(bookings.flatMap((booking) => [booking.createdBy, booking.updatedBy, booking.statusChangedBy, booking.cancelledBy])),
  ]);
  return bookings.map((booking) => ({
    ...booking,
    facilityId: lookup(facilities, booking.facilityId),
    customerId: lookup(customers, booking.customerId),
    createdBy: lookup(users, booking.createdBy),
    updatedBy: lookup(users, booking.updatedBy),
    statusChangedBy: lookup(users, booking.statusChangedBy),
    cancelledBy: lookup(users, booking.cancelledBy),
  }));
}

export async function attachPaymentUsers(payments: readonly PaymentRaw[]): Promise<PaymentLean[]> {
  const users = await loadUsers(payments.flatMap((payment) => [payment.recordedBy, payment.voidedBy]));
  return payments.map((payment) => ({
    ...payment,
    recordedBy: lookup(users, payment.recordedBy),
    voidedBy: lookup(users, payment.voidedBy),
  }));
}

export async function attachPaymentListRefs(tenantId: Types.ObjectId, payments: readonly PaymentRaw[]): Promise<PaymentListLean[]> {
  const [users, customers, bookings] = await Promise.all([
    loadUsers(payments.flatMap((payment) => [payment.recordedBy, payment.voidedBy])),
    loadCustomers(tenantId, payments.map((payment) => payment.customerId)),
    loadBookings(tenantId, payments.map((payment) => payment.bookingId)),
  ]);
  const facilities = await loadFacilities(
    tenantId,
    bookings.map((booking) => booking.facilityId),
  );
  const bookingsById = new Map(bookings.map((booking) => [booking._id.toString(), booking]));
  return payments.map((payment) => {
    const booking = lookup(bookingsById, payment.bookingId);
    return {
      ...payment,
      recordedBy: lookup(users, payment.recordedBy),
      voidedBy: lookup(users, payment.voidedBy),
      customerId: lookup(customers, payment.customerId),
      bookingId: booking
        ? { _id: booking._id, reference: booking.reference, status: booking.status, facilityId: lookup(facilities, booking.facilityId) }
        : null,
    };
  });
}
