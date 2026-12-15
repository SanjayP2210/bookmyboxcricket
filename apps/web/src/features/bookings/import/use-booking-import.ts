import {
  BOOKING_IMPORT_FILE_NAME_HEADER,
  BOOKING_IMPORT_MAPPING_HEADER,
  IDEMPOTENCY_KEY_HEADER,
  type BookingImportBatchDto,
  type BookingImportCheck,
  type BookingImportColumnMapping,
  type BookingImportFileType,
  type BookingImportPreview,
  type BookingImportProcessResult,
  type BookingImportRowDto,
  type ListBookingImportRowsQuery,
  type ListBookingImportsQuery,
} from '@bookmyboxcricket/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDownload, apiRequest, apiRequestPage, toQueryString } from '@/lib/api-client';
import { saveBlob } from '@/lib/download';
import { bookingKeys } from '../use-bookings';

/**
 * Booking imports of the session's active business. The API scopes every request to the session's business and
 * requires bookings.import; the keys need no business ID because switching business clears the query cache.
 */
export const bookingImportKeys = {
  all: ['booking-imports'] as const,
  list: (query: ListBookingImportsQuery) => ['booking-imports', 'list', query] as const,
  detail: (id: string) => ['booking-imports', 'detail', id] as const,
  rows: (id: string, query: ListBookingImportRowsQuery) => ['booking-imports', 'rows', id, query] as const,
};

const importPath = (id: string) => `/booking-imports/${encodeURIComponent(id)}`;

const fileHeaders = (file: File) => ({ [BOOKING_IMPORT_FILE_NAME_HEADER]: encodeURIComponent(file.name) });
const mappingHeader = (mapping: BookingImportColumnMapping) => ({
  [BOOKING_IMPORT_MAPPING_HEADER]: encodeURIComponent(JSON.stringify(mapping)),
});

/** Uploads a spreadsheet to be read and checked. The API saves nothing. */
export function usePreviewBookingImport() {
  return useMutation({
    mutationFn: (file: File) =>
      apiRequest<BookingImportPreview>('/booking-imports/preview', {
        method: 'POST',
        upload: { file, headers: fileHeaders(file) },
      }),
  });
}

export interface ImportUpload {
  file: File;
  mapping: BookingImportColumnMapping;
}

/** Checks every row against the business's facilities, customers and bookings. The API saves nothing. */
export function useCheckBookingImport() {
  return useMutation({
    mutationFn: ({ file, mapping }: ImportUpload) =>
      apiRequest<BookingImportCheck>('/booking-imports/check', {
        method: 'POST',
        upload: { file, headers: { ...fileHeaders(file), ...mappingHeader(mapping) } },
      }),
  });
}

/**
 * Saves the import (the API re-reads and re-checks the file). The key is generated once per confirmation, so a
 * retried request returns the same import instead of creating a second one.
 */
export function useConfirmBookingImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, mapping, idempotencyKey }: ImportUpload & { idempotencyKey: string }) =>
      apiRequest<BookingImportBatchDto>('/booking-imports', {
        method: 'POST',
        upload: { file, headers: { ...fileHeaders(file), ...mappingHeader(mapping), [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
      }),
    onSuccess: (batch) => {
      queryClient.setQueryData(bookingImportKeys.detail(batch.id), batch);
      void queryClient.invalidateQueries({ queryKey: ['booking-imports', 'list'] });
    },
  });
}

export function useBookingImports(query: ListBookingImportsQuery) {
  return useQuery({
    queryKey: bookingImportKeys.list(query),
    queryFn: ({ signal }) => apiRequestPage<BookingImportBatchDto>(`/booking-imports${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useBookingImport(id: string) {
  return useQuery({
    queryKey: bookingImportKeys.detail(id),
    queryFn: ({ signal }) => apiRequest<BookingImportBatchDto>(importPath(id), { signal }),
  });
}

export function useBookingImportRows(id: string, query: ListBookingImportRowsQuery) {
  return useQuery({
    queryKey: bookingImportKeys.rows(id, query),
    queryFn: ({ signal }) =>
      apiRequestPage<BookingImportRowDto>(`${importPath(id)}/rows${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

/** Imports the next pending rows. Stores the batch it returns and refreshes rows, bookings and customers. */
export function useProcessBookingImport(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<BookingImportProcessResult>(`${importPath(id)}/process`, { method: 'POST' }),
    onSuccess: ({ batch }) => {
      queryClient.setQueryData(bookingImportKeys.detail(id), batch);
      void queryClient.invalidateQueries({ queryKey: ['booking-imports', 'rows', id] });
      void queryClient.invalidateQueries({ queryKey: ['booking-imports', 'list'] });
      void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });
}

export function useDownloadFailedRows(id: string) {
  return useMutation({
    mutationFn: async () => {
      const { blob, fileName } = await apiDownload(`${importPath(id)}/failed-rows.csv`);
      saveBlob(blob, fileName ?? 'failed-rows.csv');
    },
  });
}

export function useDownloadBookingImportTemplate() {
  return useMutation({
    mutationFn: async (format: BookingImportFileType) => {
      const { blob, fileName } = await apiDownload(`/booking-imports/templates/${format}`);
      saveBlob(blob, fileName ?? `booking-import-template.${format}`);
    },
  });
}
