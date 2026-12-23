import type { BusinessRole } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { businessSession, ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { SettingsPage } from './SettingsPage';

/** Answers the session and /business-settings; a PATCH stores the new interval unless `failSave` is set. */
function stubApi(role: BusinessRole, options: { interval?: number; failLoad?: boolean; failSave?: boolean } = {}) {
  let interval = options.interval ?? 30;
  let firstSlot = '00:00';
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/auth/me'))
      return ok({
        ...businessSession(role),
        activeBusiness: {
          ...businessSession(role).activeBusiness,
          bookingTimeStepMinutes: interval,
        },
      });
    if (url.endsWith('/business-settings')) {
      if (init?.method === 'PATCH') {
        if (options.failSave) {
          return jsonResponse(400, {
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Choose one of the listed intervals',
            },
          });
        }
        const body = JSON.parse(String(init.body)) as { bookingTimeStepMinutes?: number; bookingFirstSlotTime?: string };
        interval = body.bookingTimeStepMinutes ?? interval;
        firstSlot = body.bookingFirstSlotTime ?? firstSlot;
        return ok({ bookingTimeStepMinutes: interval, bookingFirstSlotTime: firstSlot });
      }
      if (options.failLoad)
        return jsonResponse(500, {
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'Server down' },
        });
      return ok({ bookingTimeStepMinutes: interval, bookingFirstSlotTime: firstSlot });
    }
    return jsonResponse(404, {
      success: false,
      error: { code: 'NOT_FOUND', message: 'Not found' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const renderPage = () => renderRoutes([{ path: '/settings', element: <SettingsPage /> }], '/settings');

const intervalSelect = () => screen.findByLabelText<HTMLSelectElement>('Booking Time Interval');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Booking Configuration', () => {
  it('shows the saved interval with every supported option', async () => {
    stubApi('BUSINESS_OWNER', { interval: 90 });
    renderPage();
    expect(screen.getByRole('heading', { name: 'Booking Configuration' })).toBeTruthy();
    expect(
      screen.getByText('Configure the booking slots for all grounds in your business.'),
    ).toBeTruthy();
    const select = await intervalSelect();
    await waitFor(() => expect(select.value).toBe('90'));
    expect([...select.options].map((option) => option.text)).toEqual([
      '30 minutes',
      '1 hour',
      '1 hour 30 minutes',
      '2 hours',
      '2 hours 30 minutes',
      '3 hours',
    ]);
  });

  it('lets an owner save a new interval and refreshes the session', async () => {
    const fetchMock = stubApi('BUSINESS_OWNER');
    renderPage();
    const select = await intervalSelect();
    const save = screen.getByRole('button', {
      name: 'Save Changes',
    }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.change(select, { target: { value: '60' } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);

    expect(await screen.findByText('Saved: 1 hour slots from 00:00.')).toBeTruthy();
    const patch = fetchMock.mock.calls.find(
      ([url, init]) => url.endsWith('/business-settings') && init?.method === 'PATCH',
    );
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
      bookingTimeStepMinutes: 60,
    });
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/me')).length).toBeGreaterThan(1),
    );
    expect(select.value).toBe('60');
  });

  it('saves only the first slot time when only that changes', async () => {
    const fetchMock = stubApi('BUSINESS_OWNER', { interval: 90 });
    renderPage();
    const firstSlot = await screen.findByLabelText<HTMLSelectElement>('First slot starts at');
    expect(firstSlot.value).toBe('00:00');
    fireEvent.change(firstSlot, { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Saved: 1 hour 30 minutes slots from 10:00.')).toBeTruthy();
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ bookingFirstSlotTime: '10:00' });
  });

  it('shows a save error and keeps the choice', async () => {
    stubApi('BUSINESS_ADMIN', { failSave: true });
    renderPage();
    const select = await intervalSelect();
    fireEvent.change(select, { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Choose one of the listed intervals')).toBeTruthy();
    expect(select.value).toBe('120');
  });

  it.each(['FACILITY_MANAGER', 'STAFF'] as const)('is read-only for %s', async (role) => {
    stubApi(role, { interval: 60 });
    renderPage();
    const select = await intervalSelect();
    await waitFor(() => expect(select.value).toBe('60'));
    expect(select.disabled).toBe(true);
    expect(screen.getByLabelText<HTMLSelectElement>('First slot starts at').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save Changes' })).toBeNull();
    expect(screen.getByText('Only Business Owners and Admins can change this.')).toBeTruthy();
  });

  it('shows an error state when the settings cannot load', async () => {
    stubApi('BUSINESS_OWNER', { failLoad: true });
    renderPage();
    expect(await screen.findByText('Server down')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Settings sections', () => {
  it('links the business profile with the business name and marks the unbuilt sections as coming soon', async () => {
    stubApi('BUSINESS_OWNER');
    renderPage();
    const profile = await screen.findByRole('link', { name: /Business profile/ });
    expect(profile.getAttribute('href')).toBe('/profile');
    const businessName = businessSession('BUSINESS_OWNER').activeBusiness?.name ?? '';
    expect(businessName).not.toBe('');
    await waitFor(() => expect(profile.textContent).toContain(businessName));
    expect(screen.getAllByText('Coming soon')).toHaveLength(5);
    expect(screen.queryByText('Not configured')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});
