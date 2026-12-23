import { getBusinessPermissions, type AuthSession, type BusinessRole, type CustomerDto } from '@bookmyboxcricket/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { CustomersPage } from './CustomersPage';
import { parseCustomersQuery, toCustomersSearchParams } from './customers-query';

function sessionFor(role: BusinessRole): AuthSession {
  return {
    csrfToken: 'csrf-token',
    user: {
      id: 'u1',
      fullName: 'Test User',
      email: 'user@example.com',
      platformRole: null,
      permissions: getBusinessPermissions(role),
      lastLoginAt: null,
    },
    activeBusiness: { id: 'b1', name: 'Sixers Arena', role, timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes: 30, bookingFirstSlotTime: '00:00', websiteAccessEnabled: true },
    businesses: [{ id: 'b1', name: 'Sixers Arena', role }],
  };
}

const priya: CustomerDto = {
  id: 'c1',
  name: 'Priya Sharma',
  mobile: '9876543210',
  email: 'priya@example.com',
  notes: null,
  status: 'active',
  createdAt: '2026-12-15T04:00:00.000Z',
  updatedAt: '2026-12-15T04:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  archivedAt: null,
  archivedBy: null,
};

const page = (items: CustomerDto[]) =>
  jsonResponse(200, {
    success: true,
    data: items,
    meta: { page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 },
  });

/** Answers /auth/me with the session and /customers with the given handler. */
function stubApi(role: BusinessRole, customers: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
    url.endsWith('/auth/me') ? jsonResponse(200, { success: true, data: sessionFor(role) }) : customers(url, init),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const renderPage = (path = '/customers') =>
  renderRoutes(
    [
      { path: '/customers', element: <CustomersPage /> },
      { path: '/customers/:id', element: <p>Customer detail</p> },
    ],
    path,
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CustomersPage', () => {
  beforeEach(() => setScreen('desktop'));

  it('lists customers with their numbers formatted', async () => {
    stubApi('BUSINESS_OWNER', () => page([priya]));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Priya Sharma' })).toBeTruthy();
    expect(screen.getByText('+91 98765 43210')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add customer' })).toBeTruthy();
  });

  it('shows the empty state', async () => {
    stubApi('STAFF', () => page([]));
    renderPage();
    expect(await screen.findByText('No customers yet')).toBeTruthy();
    // Staff may add customers.
    expect(screen.getByRole('button', { name: 'Add customer' })).toBeTruthy();
  });

  it('hides adding without the customers.create permission', async () => {
    const readOnly = sessionFor('STAFF');
    readOnly.user.permissions = ['customers.read'];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => (url.endsWith('/auth/me') ? jsonResponse(200, { success: true, data: readOnly }) : page([priya]))),
    );
    renderPage();
    expect(await screen.findByRole('link', { name: 'Priya Sharma' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add customer' })).toBeNull();
  });

  it('shows errors with a retry', async () => {
    stubApi('BUSINESS_OWNER', () =>
      jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } }),
    );
    renderPage();
    expect(await screen.findByText('An unexpected error occurred')).toBeTruthy();
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeTruthy();
  });

  it('sends the search and status filters from the URL', async () => {
    const fetchMock = stubApi('STAFF', () => page([]));
    renderPage('/customers?status=all&search=98765');
    expect(await screen.findByText('No customers match your search')).toBeTruthy();
    const listCall = fetchMock.mock.calls.find(([url]) => url.includes('/customers?'));
    expect(listCall?.[0]).toContain('search=98765');
    expect(listCall?.[0]).toContain('status=all');
  });

  it('shows a taken mobile number on the field, with a way to find that customer', async () => {
    stubApi('STAFF', (_url, init) =>
      init?.method === 'POST'
        ? jsonResponse(409, {
            success: false,
            error: {
              code: 'CONFLICT',
              message: 'An archived customer has this mobile number. Reactivate that customer instead of adding a new one.',
              details: [
                {
                  path: 'mobile',
                  message: 'An archived customer has this mobile number. Reactivate that customer instead of adding a new one.',
                },
              ],
            },
          })
        : page([]),
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Add customer' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'New Priya' } });
    fireEvent.change(within(dialog).getByLabelText('Mobile (optional)'), { target: { value: '+91 98765 43210' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add customer' }));

    expect(await within(dialog).findByText(/archived customer has this mobile number/)).toBeTruthy();
    const link = within(dialog).getByRole('link', { name: /Find the customer with this number/ });
    expect(link.getAttribute('href')).toBe('/customers?status=all&search=9876543210');
  });
});

describe('customers list URL state', () => {
  it('round-trips a query, omitting defaults, and ignores tampered values', () => {
    const query = parseCustomersQuery(new URLSearchParams('page=2&status=archived&search=priya'));
    expect(query).toMatchObject({ page: 2, status: 'archived', search: 'priya', sortBy: 'name', sortOrder: 'asc' });
    expect(toCustomersSearchParams(query).toString()).toBe('page=2&search=priya&status=archived');
    expect(parseCustomersQuery(new URLSearchParams('status=deleted'))).toMatchObject({ status: 'active', page: 1 });
  });
});
