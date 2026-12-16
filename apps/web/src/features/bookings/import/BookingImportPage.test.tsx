import {
  BOOKING_IMPORT_COLUMNS,
  BOOKING_IMPORT_FILE_NAME_HEADER,
  BOOKING_IMPORT_MAPPING_HEADER,
  IDEMPOTENCY_KEY_HEADER,
  reviewBookingImportMapping,
  suggestBookingImportMapping,
  validateBookingImportRows,
  type BookingImportCell,
  type BookingImportCheck,
  type BookingImportCheckRow,
  type BookingImportColumnMapping,
  type BookingImportPreview,
  type BookingImportSheet,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { BookingImportPage } from './BookingImportPage';
import { batchDto } from '@/test/booking-imports';

const TEMPLATE_HEADERS = BOOKING_IMPORT_COLUMNS.map((column) => column.header);

function sheetFor(headers: string[], rows: BookingImportCell[][]): BookingImportSheet {
  return {
    fileName: 'december.csv',
    fileType: 'csv',
    sheetName: null,
    headers,
    rows: rows.map((cells, index) => ({ rowNumber: index + 2, cells })),
    dateSystem: '1900',
  };
}

function previewFor(headers: string[], rows: BookingImportCell[][]): BookingImportPreview {
  const sheet = sheetFor(headers, rows);
  const suggestedMapping = suggestBookingImportMapping(headers);
  const mappingReview = reviewBookingImportMapping(suggestedMapping, headers);
  return {
    sheet,
    suggestedMapping,
    mappingReview,
    summary: mappingReview.isComplete ? validateBookingImportRows(sheet, suggestedMapping).summary : null,
  };
}

/**
 * What the API's check returns for these rows: rows the browser finds valid are ready at Box A (the first with a
 * new customer), the rest invalid with their parsing errors, plus any `extra` errors by row number.
 */
function checkFor(
  headers: string[],
  rows: BookingImportCell[][],
  mapping: BookingImportColumnMapping = suggestBookingImportMapping(headers),
  extra: Record<number, string> = {},
): BookingImportCheck {
  const validation = validateBookingImportRows(sheetFor(headers, rows), mapping);
  const checked: BookingImportCheckRow[] = validation.rows.map((row) => {
    const error = extra[row.rowNumber];
    if (row.status === 'invalid' || error) {
      return {
        rowNumber: row.rowNumber,
        status: 'invalid',
        values: row.values,
        plan: null,
        issues: error ? [{ field: 'groundName', code: 'unknown_facility', severity: 'error', message: error }] : row.issues,
      };
    }
    const paid = row.values.totalRecordedPaise;
    return {
      rowNumber: row.rowNumber,
      status: 'ready',
      values: row.values,
      plan: {
        facility: { id: 'f1', name: 'Box A' },
        customer: {
          action: row.rowNumber === 2 ? 'new' : 'existing',
          id: null,
          name: row.values.customerName ?? '',
          mobile: null,
          addedByRow: row.rowNumber === 2 ? 2 : null,
        },
        date: row.values.bookingDate ?? '',
        startTime: row.values.startTime ?? '',
        endTime: row.values.endTime ?? '',
        endsNextDay: row.values.crossesMidnight,
        status: 'completed',
        pricePaise: row.values.pricePaise ?? paid,
        priceFromPayments: row.values.pricePaise === null,
        payments:
          row.values.amounts.cash !== null && row.values.amounts.cash > 0
            ? [{ source: 'cash', method: 'cash', isAdvance: false, amountPaise: row.values.amounts.cash }]
            : [],
        paymentsReceivedOn: row.values.bookingDate,
        balancePaise: 0,
      },
      issues: [],
    };
  });
  const ready = checked.filter((row) => row.status === 'ready');
  return {
    fileName: 'december.csv',
    sheetName: null,
    headers,
    mapping,
    rows: checked,
    summary: {
      totalRows: checked.length,
      readyRows: ready.length,
      invalidRows: checked.length - ready.length,
      warningRows: 0,
      newCustomers: ready.filter((row) => row.plan?.customer.action === 'new').length,
      completedBookings: ready.length,
      confirmedBookings: 0,
      totalPricePaise: 0,
      totalPaymentsPaise: 50000,
    },
  };
}

const ok = (data: unknown, status = 200) => jsonResponse(status, { success: true, data });

const ROWS: BookingImportCell[][] = [
  ['2026-12-13', 'Box A', 'Vishal', '', '20:00', '22:00', '', '500', '', '', ''],
  ['2026-12-13', 'Box Z', 'Sandip', '', '23:00', '01:00', '', '', '', '', ''],
  ['2026-12-13', 'Box A', 'Nandika', '', '25:00', '20:00', '', '', '', '', ''],
];

function renderPage() {
  return renderRoutes(
    [
      { path: '/bookings/import', element: <BookingImportPage /> },
      { path: '/bookings/imports/:id', element: <p>Import page</p> },
    ],
    '/bookings/import',
  );
}

function chooseFile(file = new File(['csv'], 'december.csv', { type: 'text/csv' })) {
  fireEvent.change(screen.getByLabelText('Choose a bookings file'), { target: { files: [file] } });
  return file;
}

let fetchMock: ReturnType<typeof vi.fn>;

/** Answers preview, check and confirm requests for these rows. */
function stubImportApi(headers: string[], rows: BookingImportCell[][], options: { confirm?: () => Response } = {}) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/booking-imports/preview')) return ok(previewFor(headers, rows));
    if (url.endsWith('/booking-imports/check')) {
      const mapping = JSON.parse(decodeURIComponent(String((init?.headers as Record<string, string>)[BOOKING_IMPORT_MAPPING_HEADER])));
      return ok(checkFor(headers, rows, mapping as BookingImportColumnMapping, { 3: 'No facility is named “Box Z”.' }));
    }
    if (url.endsWith('/booking-imports') && init?.method === 'POST') return options.confirm ? options.confirm() : ok(batchDto(), 201);
    return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
}

const callsTo = (suffix: string) =>
  (fetchMock.mock.calls as Array<[string, RequestInit]>).filter(([url]) => url.endsWith(suffix));

// The tables of the desktop layout. Their cards are covered by `test/responsive-records.test.tsx`.
beforeEach(() => setScreen('desktop'));

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('BookingImportPage', () => {
  it('offers both templates and the import history', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /Download Excel template/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Download CSV template/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Import history/ }).getAttribute('href')).toBe('/bookings/imports');
    for (const header of TEMPLATE_HEADERS) expect(screen.getAllByText(header).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Preparation only/)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uploads the file, maps the template headers and shows the rows as the API checked them', async () => {
    stubImportApi(TEMPLATE_HEADERS, ROWS);
    renderPage();
    const file = chooseFile();

    expect(await screen.findByText('All required fields are mapped.')).toBeTruthy();
    const [previewUrl, previewInit] = callsTo('/booking-imports/preview')[0] ?? [];
    expect(previewUrl).toMatch(/\/booking-imports\/preview$/);
    expect(previewInit?.body).toBe(file);
    expect(previewInit?.headers).toMatchObject({ 'Content-Type': 'text/csv', [BOOKING_IMPORT_FILE_NAME_HEADER]: 'december.csv' });
    expect((screen.getByLabelText(/^Booking Date/) as HTMLSelectElement).value).toBe('0');

    fireEvent.click(screen.getByRole('button', { name: /Review rows/ }));

    // The rows that will not import are shown first.
    const table = await screen.findByRole('table', { name: 'Rows in the file' });
    const [, checkInit] = callsTo('/booking-imports/check')[0] ?? [];
    expect(checkInit?.body).toBe(file);
    expect(JSON.parse(decodeURIComponent(String((checkInit?.headers as Record<string, string>)[BOOKING_IMPORT_MAPPING_HEADER])))).toEqual(
      suggestBookingImportMapping(TEMPLATE_HEADERS),
    );
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText(/No facility is named “Box Z”/)).toBeTruthy();
    expect(within(table).getByText(/is not a valid 24-hour time/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'all' } });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText('New')).toBeTruthy();
    expect(within(table).getByText(/₹500.00 · Cash/)).toBeTruthy();
    expect(within(table).getByText('Ready')).toBeTruthy();
    expect(within(table).getAllByText('Will not import')).toHaveLength(2);

    expect(screen.getByRole('button', { name: 'Import 1 booking' }).hasAttribute('disabled')).toBe(false);
  });

  it('requires the required fields to be mapped when headers differ, then checks with that mapping', async () => {
    const headers = ['Date', 'Box', 'Name', 'From', 'To'];
    stubImportApi(headers, [['2026-12-13', 'Box A', 'Asha', '20:00', '22:00']]);
    renderPage();
    chooseFile();

    expect(await screen.findByText('Required fields are not mapped')).toBeTruthy();
    const review = screen.getByRole('button', { name: /Review rows/ });
    expect(review.hasAttribute('disabled')).toBe(true);

    const fields: Array<[RegExp, string]> = [
      [/^Booking Date/, '0'],
      [/^Ground Name/, '1'],
      [/^Customer Name/, '2'],
      [/^Start Time/, '3'],
      [/^End Time/, '4'],
    ];
    for (const [label, column] of fields) fireEvent.change(screen.getByLabelText(label), { target: { value: column } });

    expect(screen.getByText('All required fields are mapped.')).toBeTruthy();
    fireEvent.click(review);
    const table = await screen.findByRole('table', { name: 'Rows in the file' });
    expect(within(table).getByText('Asha')).toBeTruthy();
    const [, init] = callsTo('/booking-imports/check')[0] ?? [];
    expect(JSON.parse(decodeURIComponent(String((init?.headers as Record<string, string>)[BOOKING_IMPORT_MAPPING_HEADER])))).toMatchObject({
      bookingDate: 0,
      groundName: 1,
      customerName: 2,
      startTime: 3,
      endTime: 4,
      price: null,
    });
  });

  it('flags a column chosen for two fields', async () => {
    stubImportApi(TEMPLATE_HEADERS, [['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '', '', '', '', '']]);
    renderPage();
    chooseFile();
    fireEvent.change(await screen.findByLabelText(/^Notes/), { target: { value: '2' } });

    expect(screen.getByText(/is chosen for more than one field: Customer Name, Notes/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Review rows/ }).hasAttribute('disabled')).toBe(true);
  });

  it('refuses unsupported files before uploading', () => {
    renderPage();
    chooseFile(new File(['x'], 'old.xls'));
    expect(screen.getByText(/Old Excel files \(\.xls\) are not supported/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the server's reason when a file is refused or cannot be checked", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, { success: false, error: { code: 'BAD_REQUEST', message: 'Row 2 has a quote that is never closed' } }),
    );
    renderPage();
    chooseFile();
    expect(await screen.findByText('Row 2 has a quote that is never closed')).toBeTruthy();

    fetchMock
      .mockResolvedValueOnce(ok(previewFor(TEMPLATE_HEADERS, ROWS)))
      .mockResolvedValueOnce(jsonResponse(403, { success: false, error: { code: 'FORBIDDEN', message: 'You do not have permission' } }));
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: /Review rows/ }));
    expect(await screen.findByText('The rows could not be checked')).toBeTruthy();
    expect(screen.getByText('You do not have permission')).toBeTruthy();
  });

  it('downloads a formula-safe problems report', async () => {
    stubImportApi(TEMPLATE_HEADERS, [['2026-12-13', 'Box 1', '=HYPERLINK("x")', '', '25:00', '22:00', '', '', '', '', '']]);
    let saved: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob;
      return 'blob:report';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    renderPage();
    chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: /Review rows/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Download problems/ }));

    expect(click).toHaveBeenCalledTimes(1);
    const report = await saved?.text();
    expect(report).toContain('"2","Error","Start Time"');
    expect(report).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('confirms the import with an idempotency key, retries with the same key, then opens the import', async () => {
    let attempts = 0;
    stubImportApi(TEMPLATE_HEADERS, ROWS, {
      confirm: () => {
        attempts += 1;
        return attempts === 1
          ? jsonResponse(503, { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable' } })
          : ok(batchDto({ id: 'imp1' }), 201);
      },
    });
    const { router } = renderPage();
    const file = chooseFile();
    fireEvent.click(await screen.findByRole('button', { name: /Review rows/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 booking' }));

    const dialog = await screen.findByRole('dialog', { name: 'Import 1 booking?' });
    expect(within(dialog).getByText(/1 new customer will be added/)).toBeTruthy();
    expect(within(dialog).getByText(/2 rows will not be imported/)).toBeTruthy();
    expect(within(dialog).getByText(/cannot be undone/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start import' }));
    expect(await within(dialog).findByText('Service temporarily unavailable')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Start import' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings/imports/imp1'));

    const confirms = (fetchMock.mock.calls as Array<[string, RequestInit]>).filter(
      ([url, init]) => url.endsWith('/booking-imports') && init.method === 'POST',
    );
    expect(confirms).toHaveLength(2);
    const keys = confirms.map(([, init]) => (init.headers as Record<string, string>)[IDEMPOTENCY_KEY_HEADER]);
    expect(keys[0]).toMatch(/^[A-Za-z0-9_-]{16,}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(confirms[0]?.[1].body).toBe(file);
  });

  it('downloads a template through the API', async () => {
    fetchMock.mockResolvedValue(
      new Response('a,b', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="template.csv"' } }),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:template');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Download CSV template/ }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/booking-imports\/templates\/csv$/);
  });
});
