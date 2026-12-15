import {
  BOOKING_IMPORT_COLUMNS,
  BOOKING_IMPORT_FILE_NAME_HEADER,
  BOOKING_IMPORT_LIMITS,
  type ApiResponse,
  type BookingImportPreview,
} from '@bookmyboxcricket/shared';
import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { createTestUser, expectData, TestAgent, useTestApp } from '../../test/helpers.js';
import { buildXlsxTemplate } from './booking-imports.templates.js';
import { parseXlsx } from './file-parsers/xlsx-reader.js';

const { baseUrl } = useTestApp();

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const HEADER_LINE = BOOKING_IMPORT_COLUMNS.map((column) => column.header).join(',');
const encode = (text: string) => new TextEncoder().encode(text);

async function signedIn(platformRole: 'PLATFORM_SUPER_ADMIN' | null = 'PLATFORM_SUPER_ADMIN') {
  const email = platformRole ? 'admin@example.com' : 'staff@example.com';
  await createTestUser({ email, platformRole });
  const agent = new TestAgent(baseUrl);
  expectData(await agent.login(email));
  return agent;
}

async function upload(
  agent: TestAgent,
  body: Uint8Array,
  { fileName = 'bookings.csv', type = 'text/csv', csrf }: { fileName?: string; type?: string; csrf?: boolean } = {},
) {
  const response = await agent.fetchRaw('POST', '/booking-imports/preview', {
    body,
    headers: { 'Content-Type': type, [BOOKING_IMPORT_FILE_NAME_HEADER]: encodeURIComponent(fileName) },
    ...(csrf === undefined ? {} : { csrf }),
  });
  return { status: response.status, body: (await response.json()) as ApiResponse<BookingImportPreview> };
}

function previewOf(response: { status: number; body: ApiResponse<BookingImportPreview> }): BookingImportPreview {
  if (!response.body.success) throw new Error(`Expected success, got ${response.status}: ${JSON.stringify(response.body)}`);
  return response.body.data;
}

function errorOf(response: { status: number; body: ApiResponse<BookingImportPreview> }) {
  if (response.body.success) throw new Error('Expected an error response');
  return { status: response.status, ...response.body.error };
}

describe('booking import access control', () => {
  it('requires a session for templates and previews', async () => {
    const anonymous = new TestAgent(baseUrl);
    expect((await anonymous.fetchRaw('GET', '/booking-imports/templates/xlsx')).status).toBe(401);
    expect(errorOf(await upload(anonymous, encode('a')))).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  });

  it('requires the CSRF token on uploads', async () => {
    const agent = await signedIn();
    expect(errorOf(await upload(agent, encode(`${HEADER_LINE}\n`), { csrf: false }))).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
  });

  it('is open to any signed-in user, since it reads and writes no business data', async () => {
    const agent = await signedIn(null);
    const csv = `${HEADER_LINE}\n2026-12-13,Box 1,Asha,,20:00,22:00,,,,\n`;
    expect(previewOf(await upload(agent, encode(csv))).summary?.validRows).toBe(1);
  });
});

describe('GET /booking-imports/templates/:format', () => {
  it('serves the Excel template as an attachment', async () => {
    const agent = await signedIn();
    const response = await agent.fetchRaw('GET', '/booking-imports/templates/xlsx');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(XLSX_TYPE);
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="bookmyboxcricket-booking-import-template.xlsx"',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    const workbook = parseXlsx(new Uint8Array(await response.arrayBuffer()));
    expect(workbook.headers).toEqual(BOOKING_IMPORT_COLUMNS.map((column) => column.header));
  });

  it('serves the CSV template with a UTF-8 byte-order mark and the exact headers', async () => {
    const agent = await signedIn();
    const response = await agent.fetchRaw('GET', '/booking-imports/templates/csv');
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = new TextDecoder().decode(bytes).trimEnd().split('\r\n');
    expect(lines[0]).toBe(BOOKING_IMPORT_COLUMNS.map((column) => `"${column.header}"`).join(','));
    expect(lines[1]).toBe('"2026-12-13","Box No. 1","Vishal","9876543210","20:00","22:00","300","0","1000","Old booking"');
    expect(lines).toHaveLength(4);
  });

  it('rejects unknown formats', async () => {
    const agent = await signedIn();
    const response = await agent.fetchRaw('GET', '/booking-imports/templates/pdf');
    expect(response.status).toBe(400);
    expect(((await response.json()) as ApiResponse<unknown>).success).toBe(false);
  });
});

describe('POST /booking-imports/preview', () => {
  it('parses a CSV, recognises the template headers and summarises the rows', async () => {
    const agent = await signedIn();
    const csv = [
      HEADER_LINE,
      '2026-12-13,Box No. 1,Vishal,9876543210,20:00,22:00,300,0,1000,Old booking',
      '2026-12-13,Box No. 1,Sandip,,21:00,23:30,,500,,',
      '2026-12-13,Box No. 2,Nandika,12345,25:00,20:00,abc,,,',
    ].join('\r\n');
    const preview = previewOf(await upload(agent, encode(csv), { fileName: 'December bookings.csv' }));

    expect(preview.sheet).toMatchObject({ fileName: 'December bookings.csv', fileType: 'csv', sheetName: null });
    expect(preview.sheet.rows.map((row) => row.rowNumber)).toEqual([2, 3, 4]);
    expect(preview.mappingReview).toMatchObject({ isComplete: true, missingRequired: [], unmatchedColumns: [] });
    expect(preview.summary).toMatchObject({
      totalRows: 3,
      validRows: 2,
      invalidRows: 1,
      overlappingRows: 2,
      amountTotals: { advance: 30000, cash: 50000, online: 100000 },
      totalRecordedPaise: 180000,
    });
  });

  it('parses an XLSX workbook', async () => {
    const agent = await signedIn();
    const preview = previewOf(await upload(agent, buildXlsxTemplate(), { fileName: 'template.xlsx', type: XLSX_TYPE }));
    expect(preview.sheet).toMatchObject({ fileType: 'xlsx', sheetName: 'Bookings', dateSystem: '1900' });
    expect(preview.summary).toMatchObject({ totalRows: 3, validRows: 3, warningRows: 3 });
  });

  it('accepts the media types browsers report for CSV files', async () => {
    const agent = await signedIn();
    const csv = encode(`${HEADER_LINE}\n2026-12-13,Box 1,Asha,,20:00,22:00,,,,\n`);
    for (const type of ['application/vnd.ms-excel', 'application/octet-stream', 'text/csv; charset=utf-8']) {
      expect(previewOf(await upload(agent, csv, { type })).summary?.totalRows).toBe(1);
    }
  });

  it('returns no summary until the required columns are mapped', async () => {
    const agent = await signedIn();
    const preview = previewOf(await upload(agent, encode('Date,Box,Name,From,To\n2026-12-13,Box 1,Asha,20:00,22:00\n')));
    expect(preview.summary).toBeNull();
    expect(preview.mappingReview).toMatchObject({
      isComplete: false,
      missingRequired: ['bookingDate', 'groundName', 'customerName', 'startTime', 'endTime'],
      unmatchedColumns: [0, 1, 2, 3, 4],
    });
  });

  it('rejects files by extension, media type, content and size', async () => {
    const agent = await signedIn();
    const csv = encode(`${HEADER_LINE}\n2026-12-13,Box 1,Asha,,20:00,22:00,,,,\n`);

    expect(errorOf(await upload(agent, csv, { fileName: 'bookings.txt' }))).toMatchObject({
      status: 400,
      message: 'Upload an Excel (.xlsx) or CSV (.csv) file',
    });
    expect(errorOf(await upload(agent, csv, { fileName: 'old.xls' })).message).toMatch(/\.xls\) are not supported/);
    expect(errorOf(await upload(agent, csv, { type: 'image/png' })).message).toMatch(/does not match a \.csv file/);
    expect(errorOf(await upload(agent, csv, { fileName: 'fake.xlsx', type: XLSX_TYPE })).message).toMatch(
      /not a valid \.xlsx file/,
    );
    expect(errorOf(await upload(agent, buildXlsxTemplate(), { fileName: 'fake.csv' })).message).toMatch(
      /not a valid \.csv file/,
    );
    expect(errorOf(await upload(agent, new Uint8Array(), {}))).toMatchObject({ status: 400, message: 'The file is empty' });
    expect(errorOf(await upload(agent, csv, { fileName: '' })).status).toBe(400);

    const tooLarge = new Uint8Array(BOOKING_IMPORT_LIMITS.maxFileBytes + 1).fill(0x41);
    expect(errorOf(await upload(agent, tooLarge))).toMatchObject({ status: 413, message: expect.stringMatching(/larger than 2 MB/) });
  });

  it('reports malformed files without exposing internals', async () => {
    const agent = await signedIn();
    const broken = errorOf(await upload(agent, encode(`${HEADER_LINE}\n"unterminated,row\n`)));
    expect(broken).toMatchObject({ status: 400, code: 'BAD_REQUEST', message: 'Row 2 has a quote that is never closed' });

    const corrupt = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...encode('not really a zip')]);
    const xlsxError = errorOf(await upload(agent, corrupt, { fileName: 'broken.xlsx', type: XLSX_TYPE }));
    expect(xlsxError).toMatchObject({ status: 400, code: 'BAD_REQUEST' });
    expect(xlsxError.message).not.toMatch(/fflate|stack|Error:/i);
  });

  it('uses only the base name of the uploaded file', async () => {
    const agent = await signedIn();
    const csv = encode(`${HEADER_LINE}\n2026-12-13,Box 1,Asha,,20:00,22:00,,,,\n`);
    const preview = previewOf(await upload(agent, csv, { fileName: '..\\..\\secret/bookings.csv' }));
    expect(preview.sheet.fileName).toBe('bookings.csv');
  });

  it('saves no booking, customer or payment data', async () => {
    const agent = await signedIn();
    const before = (await mongoose.connection.db?.listCollections().toArray())?.map((collection) => collection.name).sort();
    previewOf(await upload(agent, buildXlsxTemplate(), { fileName: 'template.xlsx', type: XLSX_TYPE }));
    const after = (await mongoose.connection.db?.listCollections().toArray())?.map((collection) => collection.name).sort();
    expect(after).toEqual(before);
    expect(after?.some((name) => /booking|customer|payment|import/i.test(name))).toBe(false);
  });

  it('rate-limits previews per user', async () => {
    const agent = await signedIn();
    const csv = encode(`${HEADER_LINE}\n2026-12-13,Box 1,Asha,,20:00,22:00,,,,\n`);
    for (let attempt = 0; attempt < 60; attempt += 1) {
      expect((await upload(agent, csv)).status).toBe(200);
    }
    expect(errorOf(await upload(agent, csv))).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });
});
