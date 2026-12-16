import {
  summarizePayments,
  todayInTimeZone,
  type BookingDto,
  type CustomerDto,
  type DashboardDto,
  type FacilityDto,
  type PaymentListItemDto,
} from '@bookmyboxcricket/shared';
import { ok } from './business-session';

/** Today for the test business (Asia/Kolkata). */
export const TODAY = todayInTimeZone('Asia/Kolkata');

const CREATED = '2026-12-01T04:00:00.000Z';

export function booking(overrides: Partial<BookingDto> = {}): BookingDto {
  return {
    id: 'bk1',
    reference: 'BK-000001',
    status: 'confirmed',
    facility: { id: 'f1', name: 'Box A' },
    customer: { id: 'c1', name: 'Priya Sharma', mobile: '9876543210' },
    startAt: '2099-06-15T14:30:00.000Z',
    endAt: '2099-06-15T16:30:00.000Z',
    local: { date: '2099-06-15', startTime: '20:00', endTime: '22:00', endsNextDay: false },
    payment: summarizePayments({ pricePaise: 150_000, paidPaise: 50_000, refundedPaise: 0, status: 'confirmed' }),
    source: 'manual',
    notes: null,
    createdAt: CREATED,
    updatedAt: CREATED,
    createdBy: null,
    updatedBy: null,
    statusChangedAt: null,
    statusChangedBy: null,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
    ...overrides,
  };
}

export const facility: FacilityDto = {
  id: '65f0c0ffee65f0c0ffee65f0',
  name: 'Box A',
  sport: 'box_cricket',
  status: 'active',
  createdAt: CREATED,
  updatedAt: CREATED,
};

export const customer: CustomerDto = {
  id: 'c1',
  name: 'Priya Sharma',
  mobile: '9876543210',
  email: 'priya@example.com',
  notes: null,
  status: 'active',
  createdAt: CREATED,
  updatedAt: CREATED,
  createdBy: null,
  updatedBy: null,
  archivedAt: null,
  archivedBy: null,
};

export function payment(overrides: Partial<PaymentListItemDto> = {}): PaymentListItemDto {
  return {
    id: 'p1',
    kind: 'payment',
    isAdvance: true,
    type: 'advance',
    method: 'upi',
    amountPaise: 50_000,
    receivedOn: '2026-12-10',
    notes: 'Paid at the desk',
    status: 'valid',
    recordedBy: { id: 'u1', fullName: 'Asha Owner', email: 'owner@example.com' },
    createdAt: CREATED,
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
    booking: { id: 'bk1', reference: 'BK-000001', status: 'confirmed' },
    customer: { id: 'c1', name: 'Priya Sharma', mobile: '9876543210' },
    facility: { id: 'f1', name: 'Box A' },
    ...overrides,
  };
}

export function dashboard(overrides: Partial<DashboardDto> = {}): DashboardDto {
  return {
    today: TODAY,
    from: TODAY,
    to: TODAY,
    bookings: { todayCount: 4, periodCount: 31, cancelledCount: 2 },
    recentBookings: [],
    money: {
      collectedPaise: 250_000,
      refundedPaise: 10_000,
      netCollectedPaise: 240_000,
      outstandingPaise: 75_000,
      outstandingBookings: 3,
      upcomingPaise: 90_000,
      upcomingBookings: 1,
      daily: [{ date: TODAY, netPaise: 240_000 }],
    },
    recentPayments: [],
    ...overrides,
  };
}

export const page = (items: unknown[], totalItems = items.length) =>
  ok(items, { page: 1, pageSize: 20, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / 20)) });
