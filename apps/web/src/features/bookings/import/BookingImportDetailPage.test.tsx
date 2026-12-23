import { getBusinessPermissions, type AuthSession, type BookingImportBatchDto, type BusinessRole } from '@bookmyboxcricket/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { batchDto, importRowDto } from '@/test/booking-imports';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { BookingImportDetailPage } from './BookingImportDetailPage';
import { BookingImportPage } from './BookingImportPage';
import { BookingImportsPage } from './BookingImportsPage';

const ok = (data: unknown, meta?: unknown) => jsonResponse(200, { success: true, data, ...(meta ? { meta } : {}) });
const page = (items: unknown[]) => ok(items, { page: 1, pageSize: 25, totalItems: items.length, totalPages: 1 });
const error = (status: number, code: string, message: string) => jsonResponse(status, { success: false, error: { code, message } });

const ROWS = [
  importRowDto({ rowNumber: 2 }),
  importRowDto({
    rowNumber: 3,
    status: 'failed',
    errors: ['Ground Name: No facility is named “Box Z”.'],
    groundName: 'Box Z',
    customerName: 'Sandip',
    booking: null,
    customer: null,
  }),
];

/** Answers the import's requests: `processResults` in turn for each process request. */
function stubImport(initial: BookingImportBatchDto, processResults: Array<() => Response>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/process') && init?.method === 'POST') {
      const next = processResults.shift();
      return next ? next() : error(500, 'INTERNAL_ERROR', 'Unexpected process call');
    }
    if (url.includes('/booking-imports/imp1/rows')) return page(ROWS);
    if (url.endsWith('/booking-imports/imp1/failed-rows.csv')) {
      return new Response('"Row","Errors"\r\n', {
        status: 200,
        headers: { 'Content-Disposition': 'attachment; filename="december-failed-rows.csv"' },
      });
    }
    if (url.endsWith('/booking-imports/imp1')) return ok(initial);
    return error(404, 'NOT_FOUND', 'Import not found');
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const processCalls = (fetchMock: ReturnType<typeof vi.fn>) =>
  (fetchMock.mock.calls as Array<[string, RequestInit | undefined]>).filter(([url]) => url.endsWith('/process'));

const renderDetail = () => renderRoutes([{ path: '/bookings/imports/:id', element: <BookingImportDetailPage /> }], '/bookings/imports/imp1');

// The tables of the desktop layout. Their cards are covered by `test/responsive-records.test.tsx`.
beforeEach(() => setScreen('desktop'));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('BookingImportDetailPage', () => {
  it('imports the pending rows request by request, showing progress, then the results', async () => {
    const fetchMock = stubImport(batchDto({ totalRows: 4, pendingRows: 2, failedRows: 2 }), [
      () => ok({ processedRows: 1, batch: batchDto({ status: 'processing', totalRows: 4, pendingRows: 1, importedRows: 1, failedRows: 2 }) }),
      () =>
        ok({
          processedRows: 1,
          batch: batchDto({ status: 'completed', totalRows: 4, pendingRows: 0, importedRows: 1, failedRows: 3, customersCreated: 1 }),
        }),
    ]);
    renderDetail();

    expect(await screen.findByRole('heading', { name: 'Import: december.csv' })).toBeTruthy();
    expect(await screen.findByText('Import finished')).toBeTruthy();
    expect(processCalls(fetchMock)).toHaveLength(2);
    expect(screen.getByRole('progressbar', { name: 'Rows processed' }).getAttribute('aria-valuenow')).toBe('4');
    expect(screen.getByText('4 of 4 rows processed (100%)')).toBeTruthy();
    expect(screen.getByText(/1 booking was imported and 3 rows failed/)).toBeTruthy();
    expect(screen.getByText('Every row has been processed.')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Import progress' }).querySelector('[aria-current="step"]')?.textContent).toMatch(/Results/);

    const table = await screen.findByRole('table', { name: 'Import rows' });
    expect((await within(table).findByRole('link', { name: 'BK-000001' })).getAttribute('href')).toBe('/bookings/bk1');
    expect(within(table).getByText(/No facility is named “Box Z”/)).toBeTruthy();
    expect(within(table).getByText('New')).toBeTruthy();
    expect(processCalls(fetchMock)).toHaveLength(2);
  });

  it('does not process a completed import, and downloads its failed rows', async () => {
    const fetchMock = stubImport(batchDto({ status: 'completed', pendingRows: 0, importedRows: 1, failedRows: 2 }), []);
    let saved: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob;
      return 'blob:failed';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderDetail();

    fireEvent.click(await screen.findByRole('button', { name: /Download failed rows/ }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(await saved?.text()).toContain('"Row","Errors"');
    expect(processCalls(fetchMock)).toHaveLength(0);
  });

  it('waits while another request is importing, then carries on', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = stubImport(batchDto({ status: 'processing', isLocked: true }), [
      () => error(409, 'CONFLICT', 'This import is already being processed.'),
      () => ok({ processedRows: 1, batch: batchDto({ status: 'completed', pendingRows: 0, importedRows: 1 }) }),
    ]);
    renderDetail();

    expect(await screen.findByText(/Another window is importing these rows/)).toBeTruthy();
    expect(processCalls(fetchMock)).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(await screen.findByText('Import finished')).toBeTruthy();
    expect(processCalls(fetchMock)).toHaveLength(2);
  });

  it('stops on an error and continues when asked', async () => {
    const fetchMock = stubImport(batchDto(), [
      () => error(503, 'SERVICE_UNAVAILABLE', 'Service temporarily unavailable'),
      () => ok({ processedRows: 1, batch: batchDto({ status: 'completed', pendingRows: 0, importedRows: 1 }) }),
    ]);
    renderDetail();

    expect(await screen.findByText('Importing stopped', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText(/Service temporarily unavailable/)).toBeTruthy();
    expect(processCalls(fetchMock)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await screen.findByText('Import finished')).toBeTruthy();
    expect(processCalls(fetchMock)).toHaveLength(2);
  });

  it('can be paused', async () => {
    const fetchMock = stubImport(batchDto({ totalRows: 2, pendingRows: 2, failedRows: 0 }), [
      () => ok({ processedRows: 1, batch: batchDto({ status: 'processing', totalRows: 2, pendingRows: 1, importedRows: 1, failedRows: 0 }) }),
    ]);
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: /Pause/ }));
    expect(await screen.findByText(/Paused/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Continue importing/ })).toBeTruthy();
    expect(processCalls(fetchMock).length).toBeLessThanOrEqual(1);
  });

  it('says when the import does not exist', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => error(404, 'NOT_FOUND', 'Import not found')));
    renderDetail();
    expect(await screen.findByRole('heading', { name: 'Import not found' })).toBeTruthy();
  });
});

describe('BookingImportsPage', () => {
  it('lists imports with their row counts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => page([batchDto({ status: 'completed', totalRows: 3, pendingRows: 0, importedRows: 2, failedRows: 1 })])),
    );
    renderRoutes([{ path: '/bookings/imports', element: <BookingImportsPage /> }], '/bookings/imports');
    const table = await screen.findByRole('table', { name: 'Booking imports' });
    expect((await within(table).findByRole('link', { name: 'december.csv' })).getAttribute('href')).toBe('/bookings/imports/imp1');
    expect(within(table).getByText('Completed')).toBeTruthy();
    expect(within(table).getByText('Owner One')).toBeTruthy();
  });

  it('shows an empty state and an error state', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => page([])));
    const view = renderRoutes([{ path: '/bookings/imports', element: <BookingImportsPage /> }], '/bookings/imports');
    expect(await screen.findByText('No imports yet')).toBeTruthy();
    view.unmount();

    vi.stubGlobal('fetch', vi.fn(async () => error(500, 'INTERNAL_ERROR', 'An unexpected error occurred')));
    renderRoutes([{ path: '/bookings/imports', element: <BookingImportsPage /> }], '/bookings/imports');
    expect(await screen.findByText('An unexpected error occurred')).toBeTruthy();
  });
});

describe('import pages without permission', () => {
  function sessionFor(role: BusinessRole): AuthSession {
    return {
      csrfToken: 'csrf',
      user: { id: 'u1', fullName: 'Test User', email: 'u@example.com', platformRole: null, permissions: getBusinessPermissions(role), lastLoginAt: null },
      activeBusiness: { id: 'b1', name: 'Sixers Arena', role, timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes: 30, bookingFirstSlotTime: '00:00', websiteAccessEnabled: true },
      businesses: [{ id: 'b1', name: 'Sixers Arena', role }],
    };
  }

  const guarded = (element: React.ReactNode) => (
    <RequireAuth permission="bookings.import" redirectTo="/bookings">
      {element}
    </RequireAuth>
  );

  for (const role of ['FACILITY_MANAGER', 'STAFF'] satisfies BusinessRole[]) {
    for (const path of ['/bookings/import', '/bookings/imports', '/bookings/imports/imp1']) {
      it(`sends a ${role} opening ${path} directly back to bookings, without calling import endpoints`, async () => {
        const fetchMock = vi.fn(async (url: string) => (url.endsWith('/auth/me') ? ok(sessionFor(role)) : error(403, 'FORBIDDEN', 'No')));
        vi.stubGlobal('fetch', fetchMock);
        const { router } = renderRoutes(
          [
            { path: '/bookings/import', element: guarded(<BookingImportPage />) },
            { path: '/bookings/imports', element: guarded(<BookingImportsPage />) },
            { path: '/bookings/imports/:id', element: guarded(<BookingImportDetailPage />) },
            { path: '/bookings', element: <p>Bookings list</p> },
          ],
          path,
        );
        expect(await screen.findByText('Bookings list')).toBeTruthy();
        expect(router.state.location.pathname).toBe('/bookings');
        expect((fetchMock.mock.calls as Array<[string]>).some(([url]) => url.includes('/booking-imports'))).toBe(false);
      });
    }
  }

  it('lets an owner in', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => (url.endsWith('/auth/me') ? ok(sessionFor('BUSINESS_OWNER')) : page([]))),
    );
    renderRoutes([{ path: '/bookings/imports', element: guarded(<BookingImportsPage />) }], '/bookings/imports');
    expect(await screen.findByRole('heading', { name: 'Import History' })).toBeTruthy();
  });
});
