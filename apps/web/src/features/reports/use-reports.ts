import type {
  BookingsReportDto,
  BookingsReportQuery,
  CollectionsReportDto,
  CollectionsReportQuery,
  CustomerReportRowDto,
  CustomersReportQuery,
  CustomersReportSummaryDto,
  CustomersReportSummaryQuery,
  OutstandingDueDto,
  OutstandingDuesQuery,
  OutstandingDuesSummaryDto,
  OutstandingDuesSummaryQuery,
} from '@bookmyboxcricket/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { apiDownload, apiRequest, apiRequestPage, toQueryString } from '@/lib/api-client';
import { saveBlob } from '@/lib/download';

/**
 * Reports of the session's active business (reports.read). Switching business clears the whole cache, so the keys
 * need no business ID; booking and payment changes invalidate `reportKeys.all`.
 */
export const reportKeys = {
  all: ['reports'] as const,
  report: (name: string, query: object) => ['reports', name, query] as const,
};

type QueryValues = Record<string, string | number | undefined>;

const reportPath = (path: string, query: QueryValues) => `/reports${path}${toQueryString(query)}`;

function useReport<TData>(name: string, path: string, query: QueryValues) {
  return useQuery({
    queryKey: reportKeys.report(name, query),
    queryFn: ({ signal }) => apiRequest<TData>(reportPath(path, query), { signal }),
    placeholderData: keepPreviousData,
  });
}

function useReportPage<TItem>(name: string, path: string, query: QueryValues) {
  return useQuery({
    queryKey: reportKeys.report(name, query),
    queryFn: ({ signal }) => apiRequestPage<TItem>(reportPath(path, query), { signal }),
    placeholderData: keepPreviousData,
  });
}

export const useCollectionsReport = (query: CollectionsReportQuery) =>
  useReport<CollectionsReportDto>('collections', '/collections', { ...query });

export const useBookingsReport = (query: BookingsReportQuery) =>
  useReport<BookingsReportDto>('bookings', '/bookings', { ...query });

export const useOutstandingDuesSummary = (query: OutstandingDuesSummaryQuery) =>
  useReport<OutstandingDuesSummaryDto>('dues-summary', '/outstanding-dues/summary', { ...query });

export const useOutstandingDues = (query: OutstandingDuesQuery) =>
  useReportPage<OutstandingDueDto>('dues', '/outstanding-dues', { ...query });

export const useCustomersReportSummary = (query: CustomersReportSummaryQuery) =>
  useReport<CustomersReportSummaryDto>('customers-summary', '/customers/summary', { ...query });

export const useCustomersReport = (query: CustomersReportQuery) =>
  useReportPage<CustomerReportRowDto>('customers', '/customers', { ...query });

/** Downloads a report's CSV through the browser. */
export function useReportExport() {
  return useMutation({
    mutationFn: async ({ path, query, fallbackName }: { path: string; query: QueryValues; fallbackName: string }) => {
      const { blob, fileName } = await apiDownload(reportPath(path, query));
      saveBlob(blob, fileName ?? fallbackName);
    },
  });
}
