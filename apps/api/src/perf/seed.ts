import { bookingBalancePaise, type BookingStatus, type BusinessRole, type PlatformRole } from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { AuditLog } from '../modules/audit-logs/audit-logs.model.js';
import { Booking } from '../modules/bookings/bookings.model.js';
import { Counter } from '../modules/bookings/counters.model.js';
import { Payment } from '../modules/bookings/payments.model.js';
import { Business } from '../modules/businesses/businesses.model.js';
import { Customer } from '../modules/customers/customers.model.js';
import { Facility } from '../modules/facilities/facilities.model.js';
import { Membership } from '../modules/memberships/memberships.model.js';
import { Session } from '../modules/sessions/sessions.model.js';
import { User } from '../modules/users/users.model.js';
import { hashPassword } from '../utils/password.js';
import { generateToken, hashToken } from '../utils/tokens.js';
import type { Principal } from './http-client.js';
import { createRng, int, pick, type Rng } from './prng.js';

/**
 * Deterministic benchmark data: the same scale and anchor date always produce the same documents (same ids, same
 * amounts), so runs before and after a change compare like with like. Documents are written straight to the
 * collections, with every field the application would have set. No booking is seeded for the anchor day itself, so
 * "started" and "not started" never depend on the time of day the benchmark runs.
 */

export interface SeedScale {
  facilities: number;
  customers: number;
  bookings: number;
  noiseBusinesses: number;
  noiseBookings: number;
  noiseCustomers: number;
}

export const SCALES = {
  small: { facilities: 3, customers: 300, bookings: 2_000, noiseBusinesses: 2, noiseBookings: 600, noiseCustomers: 100 },
  default: { facilities: 5, customers: 3_000, bookings: 25_000, noiseBusinesses: 3, noiseBookings: 8_000, noiseCustomers: 800 },
} as const satisfies Record<string, SeedScale>;

/**
 * Whether seeded bookings carry the stored `balancePaise` (the state after the production backfill). Off to benchmark
 * bookings written before the field existed, which the readers must handle too.
 */
let storedBalances = true;
export function setStoredBalances(enabled: boolean): void {
  storedBalances = enabled;
}

export const BENCH_PASSWORD = 'Perf-Bench-Passw0rd!';
export const BENCH_TIMEZONE = 'Asia/Kolkata';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const IST_OFFSET_MS = 5.5 * HOUR_MS;
const PAST_DAYS = 900;
const FUTURE_DAYS = 14;
const PRICES_PAISE = [80_000, 100_000, 120_000, 150_000, 180_000, 200_000, 240_000, 300_000];
const FIRST_NAMES = ['Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Krishna', 'Ishaan', 'Rohan', 'Kabir', 'Dhruv', 'Rahul', 'Amit', 'Nikhil', 'Karan', 'Yash', 'Harsh', 'Manav', 'Neel', 'Priya', 'Anaya', 'Diya', 'Meera'];
const LAST_NAMES = ['Sharma', 'Patel', 'Mehta', 'Shah', 'Desai', 'Joshi', 'Panchal', 'Trivedi', 'Gupta', 'Singh', 'Kumar', 'Verma', 'Reddy', 'Nair', 'Iyer', 'Bhatt', 'Modi', 'Parekh', 'Thakkar', 'Soni'];
const METHODS = ['cash', 'upi', 'upi', 'upi', 'card', 'bank_transfer'] as const;

type Doc = Record<string, unknown>;

interface Insertable {
  insertMany(docs: Doc[], options: { ordered: boolean }): Promise<unknown>;
}

async function insertChunked(collection: Insertable, docs: Doc[], size = 5_000): Promise<void> {
  for (let start = 0; start < docs.length; start += size) {
    await collection.insertMany(docs.slice(start, start + size), { ordered: false });
  }
}

let idCounter = 0;
/** Sequential ids: deterministic, and unique across every collection of the run. */
function nextId(): Types.ObjectId {
  idCounter += 1;
  return new Types.ObjectId(idCounter.toString(16).padStart(24, '0'));
}

/** Midnight at the start of a local (IST) date, as a UTC instant. */
export function localMidnightMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) - IST_OFFSET_MS;
}

function localDateOf(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export interface World {
  anchorDate: string;
  tenantId: string;
  facilityIds: string[];
  /** Active customers of the main business (a spread, not all). */
  customerIds: string[];
  customerNames: string[];
  /** Past bookings of the main business that have payments, for the booking detail runs. */
  bookingIdsWithPayments: string[];
  sampleReference: string;
  /** A local date in the last two months with many bookings. */
  busyDay: string;
  /** Booking, customer and facility ids of a different business: the main business must never see them. */
  foreign: { bookingId: string; customerId: string; facilityId: string };
  owner: Principal;
  manager: Principal;
  staff: Principal;
  superAdmin: Principal;
  /** Owner of a different business, for tenant isolation checks. */
  otherOwner: Principal;
  counts: Record<string, number>;
}

interface PrincipalSpec {
  label: string;
  email: string;
  businessRole: BusinessRole | null;
  platformRole: PlatformRole | null;
  tenantId: Types.ObjectId | null;
}

async function createPrincipal(spec: PrincipalSpec, passwordHash: string, nowMs: number): Promise<Principal> {
  const userId = nextId();
  const createdAt = new Date(nowMs - 1000 * DAY_MS);
  await User.collection.insertOne({
    _id: userId,
    email: spec.email,
    fullName: spec.label,
    phone: null,
    platformRole: spec.platformRole,
    status: 'active',
    passwordHash,
    passwordSetAt: createdAt,
    lastLoginAt: null,
    createdBy: null,
    updatedBy: null,
    disabledAt: null,
    disabledBy: null,
    disabledReason: null,
    createdAt,
    updatedAt: createdAt,
  });
  if (spec.businessRole && spec.tenantId) {
    await Membership.collection.insertOne({
      _id: nextId(),
      tenantId: spec.tenantId,
      userId,
      role: spec.businessRole,
      status: 'active',
      createdBy: null,
      updatedBy: null,
      createdAt,
      updatedAt: createdAt,
    });
  }
  const token = generateToken();
  const csrfToken = generateToken();
  await Session.collection.insertOne({
    _id: nextId(),
    userId,
    tokenHash: hashToken(token),
    csrfToken,
    persistent: true,
    activeTenantId: spec.tenantId,
    expiresAt: new Date(nowMs + 30 * DAY_MS),
    ip: null,
    userAgent: null,
    createdAt: new Date(nowMs),
  });
  return { label: spec.label, email: spec.email, password: BENCH_PASSWORD, userId: userId.toString(), token, csrfToken };
}

interface CustomerSeed {
  id: Types.ObjectId;
  name: string;
  mobile: string;
  status: 'active' | 'archived';
}

interface TenantInput {
  name: string;
  tenantId: Types.ObjectId;
  facilityCount: number;
  customerCount: number;
  bookingCount: number;
  userIds: Types.ObjectId[];
  anchorMs: number;
  rng: Rng;
}

interface TenantResult {
  facilityIds: Types.ObjectId[];
  customers: CustomerSeed[];
  bookingIdsWithPayments: Types.ObjectId[];
  firstBookingId: Types.ObjectId;
  sampleReference: string;
  busyDay: string;
  counts: { bookings: number; payments: number; customers: number; auditLogs: number };
}

async function seedTenant(input: TenantInput): Promise<TenantResult> {
  const { tenantId, anchorMs, rng, userIds } = input;
  const actor = () => pick(rng, userIds);

  await Business.collection.insertOne({
    _id: tenantId,
    name: input.name,
    status: 'active',
    timezone: BENCH_TIMEZONE,
    currency: 'INR',
    bookingTimeStepMinutes: 30,
    bookingFirstSlotTime: '00:00',
    createdBy: null,
    updatedBy: null,
    suspendedAt: null,
    suspendedBy: null,
    suspendedReason: null,
    createdAt: new Date(anchorMs - 1000 * DAY_MS),
    updatedAt: new Date(anchorMs - 1000 * DAY_MS),
  });

  const facilityIds = Array.from({ length: input.facilityCount }, nextId);
  const facilityName = (index: number) => `${pick(createRng(index + 7), ['Turf', 'Arena', 'Box', 'Court', 'Ground'])} ${index + 1}`;
  await insertChunked(
    Facility.collection,
    facilityIds.map((id, index) => {
      const name = facilityName(index);
      return {
        _id: id,
        tenantId,
        name,
        nameKey: name.toLowerCase(),
        sport: 'box_cricket',
        status: 'active',
        bookingLock: 0,
        createdBy: null,
        updatedBy: null,
        createdAt: new Date(anchorMs - 1000 * DAY_MS),
        updatedAt: new Date(anchorMs - 1000 * DAY_MS),
      };
    }),
  );

  const customers: CustomerSeed[] = [];
  const customerDocs: Doc[] = [];
  for (let index = 0; index < input.customerCount; index += 1) {
    const name = `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
    const mobile = `${6 + (index % 4)}${String(100_000 + index * 7).padStart(9, '0')}`;
    const status = rng() < 0.04 ? 'archived' : 'active';
    const createdAt = new Date(anchorMs - int(rng, 1, PAST_DAYS) * DAY_MS - int(rng, 0, DAY_MS - 1));
    const id = nextId();
    customers.push({ id, name, mobile, status });
    customerDocs.push({
      _id: id,
      tenantId,
      name,
      nameKey: name.toLowerCase(),
      mobile,
      email: rng() < 0.3 ? `${name.split(' ').join('.').toLowerCase()}${index}@example.com` : null,
      notes: null,
      status,
      createdBy: actor(),
      updatedBy: actor(),
      archivedAt: status === 'archived' ? createdAt : null,
      archivedBy: status === 'archived' ? actor() : null,
      createdAt,
      updatedAt: createdAt,
    });
  }
  await insertChunked(Customer.collection, customerDocs);

  interface BookingDraft {
    id: Types.ObjectId;
    createdAtMs: number;
    doc: Doc;
    payments: Doc[];
  }
  const drafts: BookingDraft[] = [];
  const perDay = new Map<string, number>();

  for (let index = 0; index < input.bookingCount; index += 1) {
    const future = rng() < 0.08;
    const dayOffset = future ? int(rng, 1, FUTURE_DAYS) : -int(rng, 1, PAST_DAYS);
    const startMs = anchorMs + dayOffset * DAY_MS + (int(rng, 6, 22) * 60 + (rng() < 0.5 ? 0 : 30)) * MINUTE_MS;
    const endMs = startMs + pick(rng, [60, 90, 120]) * MINUTE_MS;
    const createdAtMs = Math.min(startMs - int(rng, 0, 10 * DAY_MS), anchorMs - HOUR_MS);
    const customer = customers[Math.floor(rng() ** 2 * customers.length)];
    if (!customer) throw new Error('Seeding needs at least one customer');
    const facilityId = pick(rng, facilityIds);
    const id = nextId();

    const roll = rng();
    const status = future
      ? roll < 0.05 ? 'cancelled' : 'confirmed'
      : roll < 0.06 ? 'cancelled' : roll < 0.09 ? 'no_show' : roll < 0.97 ? 'completed' : 'confirmed';
    const pricePaise = pick(rng, PRICES_PAISE);

    const payments: Doc[] = [];
    let paidPaise = 0;
    let refundedPaise = 0;
    const addPayment = (kind: 'payment' | 'refund', amountPaise: number, isAdvance: boolean, receivedAtMs: number) => {
      const voided = rng() < 0.03;
      const receivedAt = new Date(Math.min(receivedAtMs, anchorMs - 1));
      payments.push({
        _id: nextId(),
        tenantId,
        bookingId: id,
        customerId: customer.id,
        kind,
        isAdvance,
        method: pick(rng, METHODS),
        amountPaise,
        receivedAt,
        notes: null,
        status: voided ? 'voided' : 'valid',
        recordedBy: actor(),
        voidedAt: voided ? new Date(receivedAt.getTime() + HOUR_MS) : null,
        voidedBy: voided ? actor() : null,
        voidReason: voided ? 'Entered by mistake' : null,
        createdAt: receivedAt,
        updatedAt: voided ? new Date(receivedAt.getTime() + HOUR_MS) : receivedAt,
      });
      if (!voided) {
        if (kind === 'payment') paidPaise += amountPaise;
        else refundedPaise += amountPaise;
      }
    };

    const advance = Math.round((pricePaise * (0.3 + rng() * 0.2)) / 100) * 100;
    const past = endMs <= anchorMs;
    if (status !== 'cancelled') {
      const paid = rng();
      if (paid < (past ? 0.84 : 0.25)) {
        if (rng() < 0.5) {
          addPayment('payment', pricePaise, false, past ? endMs : createdAtMs);
        } else {
          addPayment('payment', advance, true, createdAtMs);
          addPayment('payment', pricePaise - advance, false, past ? endMs : createdAtMs + HOUR_MS);
        }
      } else if (paid < (past ? 0.92 : 0.6)) {
        addPayment('payment', advance, true, createdAtMs);
      }
    } else if (rng() < 0.3) {
      addPayment('payment', advance, true, createdAtMs);
      if (rng() < 0.4) addPayment('refund', Math.round(advance / 2 / 100) * 100, false, createdAtMs + DAY_MS);
    }

    const changedAtMs = status === 'cancelled' ? createdAtMs + 10 * MINUTE_MS : endMs + HOUR_MS;
    const changed = status === 'cancelled' || status === 'completed' || status === 'no_show';
    const createdBy = actor();
    drafts.push({
      id,
      createdAtMs,
      payments,
      doc: {
        _id: id,
        tenantId,
        reference: '',
        facilityId,
        customerId: customer.id,
        customerSnapshot: { name: customer.name, mobile: customer.mobile },
        startAt: new Date(startMs),
        endAt: new Date(endMs),
        status,
        pricePaise,
        paidPaise,
        refundedPaise,
        source: 'manual',
        importBatchId: null,
        importRowNumber: null,
        notes: null,
        createdBy,
        updatedBy: createdBy,
        statusChangedAt: changed ? new Date(Math.min(changedAtMs, anchorMs - 1)) : null,
        statusChangedBy: changed ? actor() : null,
        cancelledAt: status === 'cancelled' ? new Date(changedAtMs) : null,
        cancelledBy: status === 'cancelled' ? actor() : null,
        cancellationReason: status === 'cancelled' ? 'Customer cancelled' : null,
        createdAt: new Date(createdAtMs),
        updatedAt: new Date(createdAtMs),
      },
    });
    if (!future && dayOffset >= -60) {
      const day = localDateOf(startMs);
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }
  }

  // References count up in the order the bookings were made, as the application assigns them.
  drafts.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.toString().localeCompare(b.id.toString()));
  const bookingDocs: Doc[] = [];
  const paymentDocs: Doc[] = [];
  const auditDocs: Doc[] = [];
  const bookingIdsWithPayments: Types.ObjectId[] = [];
  drafts.forEach((draft, index) => {
    const reference = `BK-${String(index + 1).padStart(6, '0')}`;
    draft.doc.reference = reference;
    if (storedBalances) {
      draft.doc.balancePaise = bookingBalancePaise({
        pricePaise: draft.doc.pricePaise as number,
        paidPaise: draft.doc.paidPaise as number,
        refundedPaise: draft.doc.refundedPaise as number,
        status: draft.doc.status as BookingStatus,
      });
    }
    bookingDocs.push(draft.doc);
    paymentDocs.push(...draft.payments);
    const createdAt = draft.doc.createdAt as Date;
    const bookingAudit = (action: string, targetType: string, targetId: Types.ObjectId, at: Date, actorId: unknown): Doc => ({
      _id: nextId(),
      action,
      actorId,
      targetUserId: null,
      tenantId,
      businessScoped: true,
      targetType,
      targetId,
      details: { reference },
      ip: null,
      userAgent: null,
      createdAt: at,
    });
    auditDocs.push(bookingAudit('booking.created', 'booking', draft.id, createdAt, draft.doc.createdBy));
    if (draft.doc.status === 'cancelled') {
      auditDocs.push(bookingAudit('booking.cancelled', 'booking', draft.id, draft.doc.cancelledAt as Date, draft.doc.cancelledBy));
    }
    for (const payment of draft.payments) {
      auditDocs.push(bookingAudit('payment.recorded', 'payment', payment._id as Types.ObjectId, payment.createdAt as Date, payment.recordedBy));
    }
    const eligible = draft.payments.length > 0 && (draft.doc.endAt as Date).getTime() <= anchorMs;
    if (eligible && index % 11 === 0) bookingIdsWithPayments.push(draft.id);
  });
  // Keep about 80, evenly spread over the whole period.
  const stride = Math.max(1, Math.floor(bookingIdsWithPayments.length / 80));
  const sampledWithPayments = bookingIdsWithPayments.filter((_, index) => index % stride === 0).slice(0, 80);

  await insertChunked(Booking.collection, bookingDocs);
  await insertChunked(Payment.collection, paymentDocs);
  await insertChunked(AuditLog.collection, auditDocs);
  await Counter.collection.insertOne({ _id: nextId(), tenantId, key: 'booking', seq: drafts.length });

  const busyDay = [...perDay.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? localDateOf(anchorMs - DAY_MS);
  const firstBookingId = drafts[0]?.id;
  if (!firstBookingId) throw new Error('Seeding needs at least one booking');
  return {
    facilityIds,
    customers,
    bookingIdsWithPayments: sampledWithPayments,
    firstBookingId,
    sampleReference: `BK-${String(Math.floor(drafts.length / 2)).padStart(6, '0')}`,
    busyDay,
    counts: { bookings: bookingDocs.length, payments: paymentDocs.length, customers: customerDocs.length, auditLogs: auditDocs.length },
  };
}

export async function seedWorld(scale: SeedScale, anchorDate: string): Promise<World> {
  const anchorMs = localMidnightMs(anchorDate);
  const rng = createRng(20261217);
  const passwordHash = await hashPassword(BENCH_PASSWORD);

  const mainTenantId = nextId();
  const owner = await createPrincipal({ label: 'Bench Owner', email: 'owner@bench.test', businessRole: 'BUSINESS_OWNER', platformRole: null, tenantId: mainTenantId }, passwordHash, anchorMs);
  const manager = await createPrincipal({ label: 'Bench Manager', email: 'manager@bench.test', businessRole: 'FACILITY_MANAGER', platformRole: null, tenantId: mainTenantId }, passwordHash, anchorMs);
  const staff = await createPrincipal({ label: 'Bench Staff', email: 'staff@bench.test', businessRole: 'STAFF', platformRole: null, tenantId: mainTenantId }, passwordHash, anchorMs);
  const superAdmin = await createPrincipal({ label: 'Bench Super Admin', email: 'super@bench.test', businessRole: null, platformRole: 'PLATFORM_SUPER_ADMIN', tenantId: null }, passwordHash, anchorMs);

  const main = await seedTenant({
    name: 'Bench Arena',
    tenantId: mainTenantId,
    facilityCount: scale.facilities,
    customerCount: scale.customers,
    bookingCount: scale.bookings,
    userIds: [owner, manager, staff].map((principal) => new Types.ObjectId(principal.userId)),
    anchorMs,
    rng,
  });

  let otherOwner: Principal | undefined;
  let foreign: World['foreign'] | undefined;
  const counts: Record<string, number> = { ...main.counts };
  for (let index = 0; index < scale.noiseBusinesses; index += 1) {
    const tenantId = nextId();
    const noiseOwner = await createPrincipal(
      { label: `Noise Owner ${index + 1}`, email: `owner${index + 1}@noise.test`, businessRole: 'BUSINESS_OWNER', platformRole: null, tenantId },
      passwordHash,
      anchorMs,
    );
    const result = await seedTenant({
      name: `Noise Business ${index + 1}`,
      tenantId,
      facilityCount: 3,
      customerCount: scale.noiseCustomers,
      bookingCount: scale.noiseBookings,
      userIds: [new Types.ObjectId(noiseOwner.userId)],
      anchorMs,
      rng,
    });
    for (const [key, value] of Object.entries(result.counts)) counts[key] = (counts[key] ?? 0) + value;
    const firstFacility = result.facilityIds[0];
    const firstCustomer = result.customers[0];
    if (index === 0 && firstFacility && firstCustomer) {
      otherOwner = noiseOwner;
      foreign = { bookingId: result.firstBookingId.toString(), customerId: firstCustomer.id.toString(), facilityId: firstFacility.toString() };
    }
  }
  if (!otherOwner || !foreign) throw new Error('Seeding needs at least one other business to check tenant isolation');

  // Platform administration activity, spread over the whole period among all the business-scoped entries.
  const platformAudit: Doc[] = Array.from({ length: 200 }, (_, index) => ({
    _id: nextId(),
    action: index % 3 === 0 ? 'business.created' : 'user.created',
    actorId: new Types.ObjectId(superAdmin.userId),
    targetUserId: new Types.ObjectId(owner.userId),
    tenantId: mainTenantId,
    businessScoped: false,
    targetType: null,
    targetId: null,
    details: null,
    ip: null,
    userAgent: null,
    createdAt: new Date(anchorMs - int(rng, 1, PAST_DAYS) * DAY_MS),
  }));
  await insertChunked(AuditLog.collection, platformAudit);
  counts.auditLogs = (counts.auditLogs ?? 0) + platformAudit.length;

  const activeCustomers = main.customers.filter((customer) => customer.status === 'active');
  const spread = activeCustomers.filter((_, index) => index % Math.max(1, Math.floor(activeCustomers.length / 200)) === 0);
  return {
    anchorDate,
    tenantId: mainTenantId.toString(),
    facilityIds: main.facilityIds.map(String),
    customerIds: spread.map((customer) => customer.id.toString()),
    customerNames: spread.map((customer) => customer.name),
    bookingIdsWithPayments: main.bookingIdsWithPayments.map(String),
    sampleReference: main.sampleReference,
    busyDay: main.busyDay,
    foreign,
    owner,
    manager,
    staff,
    superAdmin,
    otherOwner,
    counts,
  };
}
