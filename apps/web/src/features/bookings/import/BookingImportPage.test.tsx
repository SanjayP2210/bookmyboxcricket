import {
  BOOKING_IMPORT_COLUMNS,
  BOOKING_IMPORT_FILE_NAME_HEADER,
  reviewBookingImportMapping,
  suggestBookingImportMapping,
  validateBookingImportRows,
  type BookingImportCell,
  type BookingImportPreview,
  type BookingImportSheet,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderRoutes } from '@/test/render';
import { BookingImportPage } from './BookingImportPage';

const TEMPLATE_HEADERS = BOOKING_IMPORT_COLUMNS.map((column) => column.header);

function previewFor(headers: string[], rows: BookingImportCell[][]): BookingImportPreview {
  const sheet: BookingImportSheet = {
    fileName: 'december.csv',
    fileType: 'csv',
    sheetName: null,
    headers,
    rows: rows.map((cells, index) => ({ rowNumber: index + 2, cells })),
    dateSystem: '1900',
  };
  const suggestedMapping = suggestBookingImportMapping(headers);
  const mappingReview = reviewBookingImportMapping(suggestedMapping, headers);
  return {
    sheet,
    suggestedMapping,
    mappingReview,
    summary: mappingReview.isComplete ? validateBookingImportRows(sheet, suggestedMapping).summary : null,
  };
}

const ok = (data: unknown) => jsonResponse(200, { success: true, data });

function renderPage() {
  return renderRoutes([{ path: '/bookings/import', element: <BookingImportPage /> }], '/bookings/import');
}

function chooseFile(file: File) {
  fireEvent.change(screen.getByLabelText('Choose a bookings file'), { target: { files: [file] } });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('BookingImportPage', () => {
  it('explains that this is preparation only and offers both templates', () => {
    renderPage();
    expect(screen.getByText('Preparation only: nothing is saved yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Download Excel template/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Download CSV template/ })).toBeTruthy();
    for (const header of TEMPLATE_HEADERS) expect(screen.getAllByText(header).length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uploads the raw file, maps template headers automatically and reviews the rows', async () => {
    fetchMock.mockResolvedValue(
      ok(
        previewFor(TEMPLATE_HEADERS, [
          ['2026-12-13', 'Box No. 1', 'Vishal', '9876543210', '20:00', '22:00', '300', '0', '1000', ''],
          ['2026-12-13', 'Box No. 1', 'Sandip', '', '23:00', '01:00', '', '500', '', ''],
          ['2026-12-13', 'Box No. 2', 'Nandika', '', '25:00', '20:00', '', '', '', ''],
        ]),
      ),
    );
    renderPage();
    const file = new File(['csv'], 'december.csv', { type: 'text/csv' });
    chooseFile(file);

    expect(await screen.findByText('All required fields are mapped.')).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/booking-imports\/preview$/);
    expect(init.method).toBe('POST');
    expect(init.body).toBe(file);
    expect(init.headers).toMatchObject({ 'Content-Type': 'text/csv', [BOOKING_IMPORT_FILE_NAME_HEADER]: 'december.csv' });
    expect((screen.getByLabelText(/^Booking Date/) as HTMLSelectElement).value).toBe('0');

    fireEvent.click(screen.getByRole('button', { name: /Review rows/ }));

    // The rows with errors are shown first.
    const table = await screen.findByRole('table', { name: 'Rows in the file' });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText(/is not a valid 24-hour time/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'all' } });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText('Next day')).toBeTruthy();
    expect(within(table).getByText('₹1,000.00')).toBeTruthy();

    expect(screen.getByRole('button', { name: 'Import bookings' }).hasAttribute('disabled')).toBe(true);
  });

  it('requires the required fields to be mapped when headers differ', async () => {
    fetchMock.mockResolvedValue(ok(previewFor(['Date', 'Box', 'Name', 'From', 'To'], [['2026-12-13', 'Box 1', 'Asha', '20:00', '22:00']])));
    renderPage();
    chooseFile(new File(['csv'], 'december.csv', { type: 'text/csv' }));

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
  });

  it('flags a column chosen for two fields', async () => {
    fetchMock.mockResolvedValue(ok(previewFor(TEMPLATE_HEADERS, [['2026-12-13', 'Box 1', 'Asha', '', '20:00', '22:00', '', '', '', '']])));
    renderPage();
    chooseFile(new File(['csv'], 'december.csv', { type: 'text/csv' }));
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

  it("shows the server's reason when a file is refused", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { success: false, error: { code: 'BAD_REQUEST', message: 'Row 2 has a quote that is never closed' } }),
    );
    renderPage();
    chooseFile(new File(['csv'], 'december.csv', { type: 'text/csv' }));
    expect(await screen.findByText('Row 2 has a quote that is never closed')).toBeTruthy();
  });

  it('downloads a formula-safe problems report', async () => {
    fetchMock.mockResolvedValue(
      ok(previewFor(TEMPLATE_HEADERS, [['2026-12-13', 'Box 1', '=HYPERLINK("x")', '', '25:00', '22:00', '', '', '', '']])),
    );
    let saved: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob;
      return 'blob:report';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    renderPage();
    chooseFile(new File(['csv'], 'december.csv', { type: 'text/csv' }));
    fireEvent.click(await screen.findByRole('button', { name: /Review rows/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Download problems/ }));

    expect(click).toHaveBeenCalledTimes(1);
    const report = await saved?.text();
    expect(report).toContain('"2","Error","Start Time"');
    expect(report).toContain(`"'=HYPERLINK(""x"")"`);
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
