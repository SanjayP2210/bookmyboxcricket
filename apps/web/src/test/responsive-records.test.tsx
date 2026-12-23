import {
  PLATFORM_PERMISSIONS,
  type AuthSession,
  type BookingDetailDto,
  type BusinessDto,
  type CollectionsReportDto,
  type MembershipDto,
  type PaymentDto,
  type UserDto,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookingDetailPage } from '@/features/bookings/BookingDetailPage';
import { BookingImportDetailPage } from '@/features/bookings/import/BookingImportDetailPage';
import { BookingImportsPage } from '@/features/bookings/import/BookingImportsPage';
import { FacilitiesPage } from '@/features/facilities/FacilitiesPage';
import { BusinessDetailPage } from '@/features/platform/businesses/BusinessDetailPage';
import { BusinessesPage } from '@/features/platform/businesses/BusinessesPage';
import { UsersPage } from '@/features/platform/users/UsersPage';
import { CollectionsReportPage } from '@/features/reports/CollectionsReportPage';
import { formatDate, formatLocalDate } from '@/lib/format';
import { batchDto, importRowDto } from './booking-imports';
import { ok, stubBusinessApi } from './business-session';
import { booking, facility, page, payment } from './fixtures';
import { jsonResponse, renderRoutes } from './render';
import { setScreen } from './screen-size';

/**
 * Phones and tablets show each table row as a card. A card must carry every column of the table and its actions:
 * nothing may be dropped to make it fit.
 */

const LONG_NAME = 'Venkatanarasimharajuvaripeta Subramaniam Balakrishnan';
const CREATED = '2026-12-01T04:00:00.000Z';

const render = (element: ReactElement, path = '/', route = path) => renderRoutes([{ path: route, element }, { path: '*', element: <p>Elsewhere</p> }], path);
const cardsOf = async (name: string) => within(await screen.findByRole('list', { name })).getAllByRole('listitem').filter((item) => item.parentElement?.getAttribute('aria-label') === name);
const expectTexts = (element: HTMLElement | undefined, texts: string[]) => {
  for (const text of texts) expect(element?.textContent).toContain(text);
};

/** A signed-in Super Admin, and the platform API. */
function stubPlatform(handle: (url: string, init?: RequestInit) => Response | undefined) {
  const session: AuthSession = {
    csrfToken: 'csrf',
    user: { id: 'u9', fullName: 'Super Admin', email: 's@example.com', platformRole: 'PLATFORM_SUPER_ADMIN', permissions: [...PLATFORM_PERMISSIONS], lastLoginAt: null },
    activeBusiness: null,
    businesses: [],
  };
  const fetchMock = vi.fn(
    async (url: string, init?: RequestInit) =>
      handle(url, init) ??
      (url.endsWith('/auth/me') ? ok(session) : jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const business: BusinessDto = {
  id: 'b1', name: 'Sixers Arena', status: 'active', timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes: 60, memberCount: 2,
  createdAt: CREATED, updatedAt: CREATED, createdBy: null, suspendedAt: null, suspendedBy: null, suspendedReason: null, websiteAccessEnabled: true, websiteAccessUpdatedAt: null, websiteAccessUpdatedBy: null,
};
const user: UserDto = {
  id: 'u1', fullName: LONG_NAME, email: 'a.very.long.address@corporate-sports.example.com', phone: '+91 98765 43210', platformRole: null, status: 'active',
  passwordSet: true, lastLoginAt: null, createdAt: CREATED, updatedAt: CREATED, createdBy: null, disabledAt: null, disabledBy: null, disabledReason: null,
};
const member: MembershipDto = {
  id: 'm1', businessId: 'b1', role: 'STAFF', status: 'active', createdAt: CREATED, updatedAt: CREATED, createdBy: null,
  user: { id: 'u1', fullName: LONG_NAME, email: user.email, status: 'active', passwordSet: true },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('booking payments', () => {
  const { booking: _b, customer: _c, facility: _f, type: _t, ...base } = payment();
  const records: PaymentDto[] = [
    { ...base, notes: 'Paid at the desk' },
    {
      ...base, id: 'p2', isAdvance: false, method: 'cash', amountPaise: 99_99_999_99, notes: null, status: 'voided',
      voidedAt: CREATED, voidedBy: { id: 'u2', fullName: LONG_NAME, email: 'v@example.com' }, voidReason: 'Entered twice',
    },
    { ...base, id: 'p3', kind: 'refund', isAdvance: false, method: 'card', amountPaise: 10_000, notes: null },
  ];
  const detail: BookingDetailDto = { ...booking(), payments: records };
  const answer = (url: string) => (url.endsWith('/bookings/bk1') ? ok(detail) : undefined);

  it('shows each payment as a card with its full record and, for those who may, voiding', async () => {
    stubBusinessApi('BUSINESS_OWNER', answer);
    render(<BookingDetailPage />, '/bookings/bk1', '/bookings/:id');
    const [advance, voided, refund] = await cardsOf('Payments');
    expect(screen.queryByRole('table')).toBeNull();
    expectTexts(advance, ['Payment — Advance', '₹500.00', `Date${formatLocalDate('2026-12-10')}`, 'TypeAdvance', 'MethodUPI', 'StatusValid', 'Recorded byAsha Owner', 'NotesPaid at the desk']);
    expectTexts(voided, ['₹99,99,999.99', 'StatusVoided', `Voided by${LONG_NAME}`, 'Entered twice']);
    expectTexts(refund, ['Refund', '−₹100.00', 'MethodCard']);
    expect(advance && within(advance).getByRole('button', { name: 'Void payment of ₹500.00' })).toBeTruthy();
    expect(voided && within(voided).queryByRole('button')).toBeNull();
  });

  it('offers Staff no voiding', async () => {
    stubBusinessApi('STAFF', answer);
    render(<BookingDetailPage />, '/bookings/bk1', '/bookings/:id');
    await cardsOf('Payments');
    expect(screen.queryByRole('button', { name: /^Void/ })).toBeNull();
  });

  it('keeps the table on a desktop', async () => {
    setScreen('desktop');
    stubBusinessApi('BUSINESS_OWNER', answer);
    render(<BookingDetailPage />, '/bookings/bk1', '/bookings/:id');
    expect(within(await screen.findByRole('table', { name: 'Payments' })).getAllByRole('row')).toHaveLength(4);
  });
});

describe('facilities', () => {
  it('shows cards; only those who manage facilities get the actions', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/facilities') ? ok([facility, { ...facility, id: 'f2', name: LONG_NAME, status: 'inactive' }]) : undefined));
    const owner = render(<FacilitiesPage />);
    const [first, second] = await cardsOf('Facilities');
    expectTexts(first, ['Box A', 'Active', 'SportBox Cricket', `Added${formatDate(CREATED)}`]);
    expectTexts(second, [LONG_NAME, 'Inactive']);
    expect(screen.getByRole('button', { name: 'Deactivate Box A' })).toBeTruthy();
    expect(screen.getByRole('button', { name: `Activate ${LONG_NAME}` })).toBeTruthy();
    owner.unmount();

    stubBusinessApi('STAFF', (url) => (url.includes('/facilities') ? ok([facility]) : undefined));
    render(<FacilitiesPage />);
    await cardsOf('Facilities');
    expect(screen.queryByRole('button', { name: /Box A/ })).toBeNull();
  });
});

describe('collections report', () => {
  it('shows what was received, refunded and kept in every breakdown', async () => {
    const totals = { receivedPaise: 150_000, refundedPaise: 20_000, netPaise: 130_000, payments: 2, refunds: 1 };
    const report: CollectionsReportDto = {
      from: '2026-12-01', to: '2026-12-01', totals,
      byDay: [{ date: '2026-12-01', ...totals }],
      byFacility: [{ facility: { id: 'f1', name: LONG_NAME }, ...totals }],
      byMethod: [{ method: 'upi', ...totals }],
    };
    stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/reports/collections') ? ok(report) : undefined));
    render(<CollectionsReportPage />);
    for (const [name, title] of [['Collections by facility', LONG_NAME], ['Collections by payment method', 'UPI'], ['Collections by day', formatLocalDate('2026-12-01')]] as const) {
      expectTexts((await cardsOf(name))[0], [title, '₹1,300.00', '₹1,500.00 received', '₹200.00 refunded']);
    }
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeTruthy();
  });
});

describe('booking imports', () => {
  it('shows the history with every count', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/booking-imports') ? page([batchDto({ totalRows: 40, importedRows: 25, failedRows: 9, pendingRows: 6 })]) : undefined));
    render(<BookingImportsPage />);
    const [card] = await cardsOf('Booking imports');
    expectTexts(card, ['december.csv', 'Started byOwner One', 'Rows40', 'Imported25', 'Failed9', 'Pending6']);
    expect(card && within(card).getByRole('link', { name: 'december.csv' }).getAttribute('href')).toBe('/bookings/imports/imp1');
  });

  it('shows each row with its result and why it failed', async () => {
    const failed = importRowDto({ rowNumber: 3, status: 'failed', errors: ['No facility is named “Box Z”.'], groundName: 'Box Z', booking: null, customer: null });
    stubBusinessApi('BUSINESS_OWNER', (url) => {
      if (url.includes('/rows')) return page([importRowDto(), failed]);
      return url.includes('/booking-imports/imp1') ? ok(batchDto({ status: 'completed', pendingRows: 0, importedRows: 1 })) : undefined;
    });
    render(<BookingImportDetailPage />, '/bookings/imports/imp1', '/bookings/imports/:id');
    const [imported, rejected] = await cardsOf('Import rows');
    expectTexts(imported, ['Row 2', 'Imported', 'BK-000001', '2026-12-13', '20:00–22:00', 'GroundBox A', 'Vishal', 'New']);
    expectTexts(rejected, ['Row 3', 'Failed', 'No facility is named “Box Z”.', 'GroundBox Z']);
  });
});

describe('Super Admin lists', () => {
  it('shows users as cards that can be sorted, edited and disabled', async () => {
    const fetchMock = stubPlatform((url) => (url.includes('/platform/users') ? page([user]) : undefined));
    render(<UsersPage />);
    const [card] = await cardsOf('Users');
    expectTexts(card, [LONG_NAME, user.email, '+91 98765 43210', 'RoleBusiness user', 'Active', `Created${formatDate(CREATED)}`, 'Last loginNever']);
    expect(await screen.findByRole('button', { name: `Disable ${LONG_NAME}` })).toBeTruthy();
    expect(screen.getByRole('link', { name: `Edit ${LONG_NAME}` })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(fetchMock).toHaveBeenCalled();
  });

  it('sorts businesses from a menu and shows every column', async () => {
    const fetchMock = stubPlatform((url) => (url.includes('/platform/businesses') ? page([business, { ...business, id: 'b2', name: LONG_NAME }]) : undefined));
    render(<BusinessesPage />);
    expectTexts((await cardsOf('Businesses'))[0], ['Sixers Arena', 'Active', 'Members2', 'TimezoneAsia/Kolkata', `Created${formatDate(CREATED)}`]);
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'name:asc' } });
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes('sortBy=name') && url.includes('sortOrder=asc'))).toBe(true));
  });

  it('changes a member’s role from their card', async () => {
    const fetchMock = stubPlatform((url, init) => {
      if (url.endsWith('/members/m1') && init?.method === 'PATCH') return ok({ ...member, role: 'BUSINESS_ADMIN' });
      if (url.endsWith('/members')) return ok([member]);
      return url.endsWith('/platform/businesses/b1') ? ok(business) : undefined;
    });
    render(<BusinessDetailPage />, '/platform/businesses/b1', '/platform/businesses/:id');
    expectTexts((await cardsOf('Members'))[0], [LONG_NAME, user.email, 'Active', 'Role']);
    expect(await screen.findByRole('button', { name: `Remove ${LONG_NAME}` })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(`Role of ${LONG_NAME}`), { target: { value: 'BUSINESS_ADMIN' } });
    await waitFor(() => expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')?.[1]?.body).toBe(JSON.stringify({ role: 'BUSINESS_ADMIN' })));
  });
});
