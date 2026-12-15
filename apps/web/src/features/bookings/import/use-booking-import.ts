import {
  BOOKING_IMPORT_FILE_NAME_HEADER,
  type BookingImportFileType,
  type BookingImportPreview,
} from '@bookmyboxcricket/shared';
import { useMutation } from '@tanstack/react-query';
import { apiDownload, apiRequest } from '@/lib/api-client';
import { saveBlob } from '@/lib/download';

/** Uploads a spreadsheet to be read and checked. The API saves nothing. */
export function usePreviewBookingImport() {
  return useMutation({
    mutationFn: (file: File) =>
      apiRequest<BookingImportPreview>('/booking-imports/preview', {
        method: 'POST',
        upload: { file, headers: { [BOOKING_IMPORT_FILE_NAME_HEADER]: encodeURIComponent(file.name) } },
      }),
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
