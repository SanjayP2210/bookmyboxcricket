import type { BookingImportBatchDto, BookingImportRowDto } from '@bookmyboxcricket/shared';

/** An import batch as the API returns it. */
export function batchDto(overrides: Partial<BookingImportBatchDto> = {}): BookingImportBatchDto {
  return {
    id: 'imp1',
    fileName: 'december.csv',
    fileType: 'csv',
    sheetName: null,
    status: 'pending',
    totalRows: 3,
    pendingRows: 1,
    importedRows: 0,
    failedRows: 2,
    customersCreated: 0,
    createdAt: '2026-12-15T04:00:00.000Z',
    createdBy: { id: 'u1', fullName: 'Owner One', email: 'owner@example.com' },
    startedAt: null,
    completedAt: null,
    isLocked: false,
    ...overrides,
  };
}

export function importRowDto(overrides: Partial<BookingImportRowDto> = {}): BookingImportRowDto {
  return {
    id: `row${overrides.rowNumber ?? 2}`,
    rowNumber: 2,
    status: 'imported',
    errors: [],
    bookingDate: '2026-12-13',
    groundName: 'Box A',
    customerName: 'Vishal',
    mobileNumber: null,
    startTime: '20:00',
    endTime: '22:00',
    booking: { id: 'bk1', reference: 'BK-000001' },
    customer: { id: 'c1', name: 'Vishal', created: true },
    processedAt: '2026-12-15T04:01:00.000Z',
    ...overrides,
  };
}
