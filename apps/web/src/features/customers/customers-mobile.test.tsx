import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchedUrls, ok, stubBusinessApi } from '@/test/business-session';
import { booking, customer, page } from '@/test/fixtures';
import { renderRoutes } from '@/test/render';
import { ADD_CUSTOMER_STATE } from './add-customer-state';
import { CustomerDetailPage } from './CustomerDetailPage';
import { CustomersPage } from './CustomersPage';

const routes = [
  { path: '/', element: <p>Home</p> },
  { path: '/customers', element: <CustomersPage /> },
  { path: '/customers/:id', element: <CustomerDetailPage /> },
];

function answer(url: string): Response | undefined {
  if (url.includes('/customers?')) return page([customer, { ...customer, id: 'c2', name: 'Old Friend', mobile: null, status: 'archived' }]);
  if (url.endsWith('/customers/c1')) return ok(customer);
  if (url.includes('/bookings?')) return page([booking()]);
  return undefined;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Customers on phones', () => {
  it('lists customers as cards that open the customer, marking archived ones', async () => {
    stubBusinessApi('STAFF', answer);
    renderRoutes(routes, '/customers?status=all');
    const cards = within(await screen.findByRole('list', { name: 'Customers' })).getAllByRole('link');
    expect(cards.map((card) => card.getAttribute('href'))).toEqual(['/customers/c1', '/customers/c2']);
    expect(cards[0]?.textContent).toContain('+91 98765 43210');
    expect(cards[0]?.textContent).not.toContain('Active');
    expect(cards[1]?.textContent).toContain('Archived');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('sorts from a menu', async () => {
    const fetchMock = stubBusinessApi('STAFF', answer);
    renderRoutes(routes, '/customers');
    fireEvent.change(await screen.findByLabelText('Sort by'), { target: { value: 'createdAt:desc' } });
    await waitFor(() => expect(fetchedUrls(fetchMock, '/customers?').at(-1)).toContain('sortBy=createdAt&sortOrder=desc'));
  });

  it('opens the form once when asked to add a customer', async () => {
    stubBusinessApi('STAFF', answer);
    const { router } = renderRoutes(routes, '/customers');
    await screen.findByRole('list', { name: 'Customers' });
    await router.navigate('/');
    await router.navigate('/customers', { state: ADD_CUSTOMER_STATE });
    const dialog = await screen.findByRole('dialog', { name: 'Add customer' });
    expect(router.state.location.state).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await router.navigate('/');
    await router.navigate(-1);
    await screen.findByRole('list', { name: 'Customers' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the booking history as cards without repeating the customer', async () => {
    stubBusinessApi('STAFF', answer);
    renderRoutes(routes, '/customers/c1');
    const card = within(await screen.findByRole('list', { name: 'Customer bookings' })).getByRole('link');
    expect(card.textContent).toContain('BK-000001');
    expect(card.textContent).not.toContain('Priya Sharma');
    expect(card.getAttribute('href')).toBe('/bookings/bk1');
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
  });
});
