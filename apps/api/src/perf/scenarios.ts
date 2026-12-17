import { addDaysToIsoDate } from '@bookmyboxcricket/shared';
import type { Principal, RequestSpec } from './http-client.js';
import type { World } from './seed.js';

/** One measured read: what to request, as whom. Reads are deterministic, so their responses can be compared across runs. */
export interface Scenario {
  id: string;
  group: string;
  /** Request number `i` (0-based); detail scenarios rotate through different records. */
  spec: (world: World, i: number) => RequestSpec;
  /** Fewer samples for slow reads. */
  sampleFactor?: number;
}

const get = (principal: Principal, path: string): RequestSpec => ({ method: 'GET', path, principal });

const query = (params: Record<string, string | number>): string =>
  `?${Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join('&')}`;

const rotate = <T>(items: readonly T[], i: number): T => {
  const item = items[i % items.length];
  if (item === undefined) throw new Error('Nothing to rotate through');
  return item;
};

/** The last `days` days up to the anchor day, as the web app's date range pickers send them. */
const period = (world: World, days: number) => ({ from: addDaysToIsoDate(world.anchorDate, -(days - 1)), to: world.anchorDate });

export const READ_SCENARIOS: Scenario[] = [
  // Session
  { id: 'auth.me', group: 'auth', spec: (w) => get(w.owner, '/auth/me') },

  // Reference data
  { id: 'facilities.list', group: 'facilities', spec: (w) => get(w.owner, '/facilities') },
  { id: 'settings.get', group: 'settings', spec: (w) => get(w.owner, '/business-settings') },

  // Dashboard
  { id: 'dashboard.30d.owner', group: 'dashboard', spec: (w) => get(w.owner, `/dashboard${query(period(w, 30))}`), sampleFactor: 0.5 },
  { id: 'dashboard.today.owner', group: 'dashboard', spec: (w) => get(w.owner, `/dashboard${query(period(w, 1))}`), sampleFactor: 0.5 },
  { id: 'dashboard.30d.staff', group: 'dashboard', spec: (w) => get(w.staff, `/dashboard${query(period(w, 30))}`) },

  // Bookings
  { id: 'bookings.list.default', group: 'bookings', spec: (w) => get(w.owner, '/bookings') },
  { id: 'bookings.list.newest100', group: 'bookings', spec: (w) => get(w.owner, `/bookings${query({ sortOrder: 'desc', pageSize: 100 })}`) },
  {
    id: 'bookings.list.filtered',
    group: 'bookings',
    spec: (w) => get(w.owner, `/bookings${query({ ...period(w, 60), status: 'completed', facilityId: w.facilityIds[0] ?? '', sortOrder: 'desc' })}`),
  },
  { id: 'bookings.list.payment-partial', group: 'bookings', spec: (w) => get(w.owner, `/bookings${query({ paymentStatus: 'partial', sortOrder: 'desc' })}`), sampleFactor: 0.5 },
  { id: 'bookings.list.payment-unpaid', group: 'bookings', spec: (w) => get(w.owner, `/bookings${query({ paymentStatus: 'unpaid', sortOrder: 'desc' })}`), sampleFactor: 0.5 },
  { id: 'bookings.list.search-name', group: 'bookings', spec: (w, i) => get(w.owner, `/bookings${query({ search: rotate(w.customerNames, i).split(' ')[0] ?? 'a', sortOrder: 'desc' })}`) },
  { id: 'bookings.list.search-reference', group: 'bookings', spec: (w) => get(w.owner, `/bookings${query({ search: w.sampleReference })}`) },
  { id: 'bookings.list.deep-page', group: 'bookings', spec: (w) => get(w.owner, `/bookings${query({ page: 600, sortOrder: 'desc' })}`) },
  { id: 'bookings.schedule', group: 'bookings', spec: (w) => get(w.owner, `/bookings/schedule${query({ date: w.busyDay })}`) },
  { id: 'bookings.detail', group: 'bookings', spec: (w, i) => get(w.owner, `/bookings/${rotate(w.bookingIdsWithPayments, i)}`) },

  // Customers
  { id: 'customers.list.default', group: 'customers', spec: (w) => get(w.owner, '/customers') },
  { id: 'customers.list.search-name', group: 'customers', spec: (w, i) => get(w.owner, `/customers${query({ search: (rotate(w.customerNames, i).split(' ')[0] ?? 'a').slice(0, 4) })}`) },
  { id: 'customers.list.search-mobile', group: 'customers', spec: (w) => get(w.owner, `/customers${query({ search: '98765' })}`) },
  { id: 'customers.list.all-by-name', group: 'customers', spec: (w) => get(w.owner, `/customers${query({ status: 'all', sortBy: 'name' })}`) },
  { id: 'customers.list.newest', group: 'customers', spec: (w) => get(w.owner, `/customers${query({ status: 'all', sortBy: 'createdAt', sortOrder: 'desc' })}`) },
  { id: 'customers.detail', group: 'customers', spec: (w, i) => get(w.owner, `/customers/${rotate(w.customerIds, i)}`) },

  // Payments
  { id: 'payments.list.default', group: 'payments', spec: (w) => get(w.owner, '/payments') },
  { id: 'payments.list.method', group: 'payments', spec: (w) => get(w.owner, `/payments${query({ method: 'upi', ...period(w, 90) })}`) },
  { id: 'payments.list.search', group: 'payments', spec: (w, i) => get(w.owner, `/payments${query({ search: rotate(w.customerNames, i).split(' ')[0] ?? 'a' })}`) },
  { id: 'payments.list.by-amount', group: 'payments', spec: (w) => get(w.owner, `/payments${query({ sortBy: 'amount' })}`) },
  { id: 'payments.list.refunds', group: 'payments', spec: (w) => get(w.owner, `/payments${query({ type: 'refund' })}`) },

  // Reports
  { id: 'reports.collections.90d', group: 'reports', spec: (w) => get(w.owner, `/reports/collections${query(period(w, 90))}`), sampleFactor: 0.5 },
  { id: 'reports.collections.365d', group: 'reports', spec: (w) => get(w.owner, `/reports/collections${query(period(w, 365))}`), sampleFactor: 0.25 },
  { id: 'reports.bookings.90d', group: 'reports', spec: (w) => get(w.owner, `/reports/bookings${query(period(w, 90))}`), sampleFactor: 0.5 },
  { id: 'reports.dues.summary', group: 'reports', spec: (w) => get(w.owner, '/reports/outstanding-dues/summary'), sampleFactor: 0.5 },
  { id: 'reports.dues.list', group: 'reports', spec: (w) => get(w.owner, `/reports/outstanding-dues${query({ scope: 'started' })}`), sampleFactor: 0.5 },
  { id: 'reports.dues.export', group: 'reports', spec: (w) => get(w.owner, `/reports/outstanding-dues/export${query({ scope: 'started' })}`), sampleFactor: 0.25 },
  { id: 'reports.customers.summary', group: 'reports', spec: (w) => get(w.owner, `/reports/customers/summary${query(period(w, 90))}`), sampleFactor: 0.5 },
  { id: 'reports.customers.list', group: 'reports', spec: (w) => get(w.owner, `/reports/customers${query(period(w, 90))}`), sampleFactor: 0.5 },

  // Platform administration
  { id: 'platform.dashboard', group: 'platform', spec: (w) => get(w.superAdmin, '/platform/dashboard') },
  { id: 'platform.businesses.list', group: 'platform', spec: (w) => get(w.superAdmin, '/platform/businesses') },
  { id: 'platform.users.list', group: 'platform', spec: (w) => get(w.superAdmin, '/platform/users') },
];

/** The reads whose behaviour under parallel load is measured. */
export const CONCURRENCY_SCENARIOS = [
  'auth.me',
  'dashboard.30d.owner',
  'bookings.list.default',
  'bookings.detail',
  'customers.list.default',
  'payments.list.default',
  'reports.dues.summary',
];

// ── Permissions and tenant isolation ───────────────────────────────────────

export interface MatrixCase {
  who: string;
  request: RequestSpec;
  /** When set, the status the API must answer with; the run fails otherwise. */
  expectStatus?: number;
}

/**
 * Every principal asks for the same endpoints. The statuses are recorded and compared across runs: an optimisation
 * must not change who can read what. Cases with an `expectStatus` are also checked outright (isolation, CSRF).
 */
export function permissionMatrix(world: World): MatrixCase[] {
  const people: Array<[string, Principal | null]> = [
    ['anonymous', null],
    ['staff', world.staff],
    ['manager', world.manager],
    ['owner', world.owner],
    ['superAdmin', world.superAdmin],
    ['otherOwner', world.otherOwner],
  ];
  const range = period(world, 30);
  const paths = [
    '/auth/me',
    '/facilities',
    '/business-settings',
    `/dashboard${query(range)}`,
    '/bookings',
    `/bookings/schedule${query({ date: world.busyDay })}`,
    '/customers',
    '/payments',
    `/reports/collections${query(range)}`,
    '/reports/outstanding-dues/summary',
    '/platform/dashboard',
    '/platform/businesses',
    '/platform/users',
    '/booking-imports',
  ];
  const cases: MatrixCase[] = people.flatMap(([who, principal]) => paths.map((path) => ({ who, request: { method: 'GET' as const, path, principal } })));

  const mainBooking = world.bookingIdsWithPayments[0] ?? '';
  const mainCustomer = world.customerIds[0] ?? '';
  const mainFacility = world.facilityIds[0] ?? '';
  cases.push(
    // Another business's records are "not found", never visible.
    { who: 'owner', request: get(world.owner, `/bookings/${world.foreign.bookingId}`), expectStatus: 404 },
    { who: 'owner', request: get(world.owner, `/customers/${world.foreign.customerId}`), expectStatus: 404 },
    { who: 'owner', request: get(world.owner, `/facilities/${world.foreign.facilityId}`), expectStatus: 404 },
    { who: 'otherOwner', request: get(world.otherOwner, `/bookings/${mainBooking}`), expectStatus: 404 },
    { who: 'otherOwner', request: get(world.otherOwner, `/customers/${mainCustomer}`), expectStatus: 404 },
    { who: 'otherOwner', request: get(world.otherOwner, `/facilities/${mainFacility}`), expectStatus: 404 },
    // A facility or customer of another business cannot be used for a booking, whatever the body says.
    {
      who: 'owner',
      request: {
        method: 'POST',
        path: '/bookings',
        principal: world.owner,
        body: { facilityId: world.foreign.facilityId, customerId: mainCustomer, date: addDaysToIsoDate(world.anchorDate, 400), startTime: '10:00', endTime: '11:00', pricePaise: 100000 },
      },
      expectStatus: 404,
    },
    {
      who: 'owner',
      request: {
        method: 'POST',
        path: '/bookings',
        principal: world.owner,
        body: { facilityId: mainFacility, customerId: world.foreign.customerId, date: addDaysToIsoDate(world.anchorDate, 400), startTime: '10:00', endTime: '11:00', pricePaise: 100000 },
      },
      expectStatus: 404,
    },
    // A tenant id in the body is refused outright (strict schemas), and a write without the CSRF token is refused.
    {
      who: 'owner',
      request: { method: 'POST', path: '/customers', principal: world.owner, body: { name: 'Tenant Injection', mobile: null, tenantId: world.foreign.facilityId } },
      expectStatus: 400,
    },
    { who: 'owner', request: { method: 'POST', path: '/customers', principal: world.owner, body: { name: 'No Csrf', mobile: null }, omitCsrf: true }, expectStatus: 403 },
    { who: 'staff', request: { method: 'POST', path: `/bookings/${mainBooking}/cancel`, principal: world.staff, body: { reason: 'Not allowed' } }, expectStatus: 403 },
    { who: 'staff', request: { method: 'POST', path: `/bookings/${mainBooking}/refunds`, principal: world.staff, body: { amountPaise: 100, method: 'cash' } }, expectStatus: 403 },
  );
  return cases;
}
