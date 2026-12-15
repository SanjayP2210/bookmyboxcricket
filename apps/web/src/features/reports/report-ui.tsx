import { ArrowLeft, Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { useFacilities } from '@/features/facilities/use-facilities';
import { getErrorMessage } from '@/lib/api-client';
import { useReportExport } from './use-reports';

/** A report page's header, with a way back to the list of reports. */
export function ReportHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <>
      <Link to="/reports" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden="true" />
        Reports
      </Link>
      <PageHeader title={title} description={description} actions={actions} />
    </>
  );
}

/** Every facility of the business, inactive ones included (they still have history). */
export function FacilityFilter({ value, onChange }: { value: string | undefined; onChange: (facilityId: string | undefined) => void }) {
  const facilities = useFacilities();
  return (
    <div className="w-48">
      <Select aria-label="Facility" value={value ?? ''} onChange={(event) => onChange(event.target.value || undefined)}>
        <option value="">All facilities</option>
        {(facilities.data ?? []).map((facility) => (
          <option key={facility.id} value={facility.id}>
            {facility.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** Downloads the report as CSV, with the server's file name. */
export function ExportButton({
  path,
  query,
  fallbackName,
  label = 'Export CSV',
}: {
  path: string;
  query: Record<string, string | number | undefined>;
  fallbackName: string;
  label?: string;
}) {
  const exportCsv = useReportExport();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate({ path, query, fallbackName })}>
        <Download className="size-4" aria-hidden="true" />
        {exportCsv.isPending ? 'Exporting…' : label}
      </Button>
      {exportCsv.isError && (
        <p role="alert" className="max-w-xs text-right text-xs text-red-700">
          {getErrorMessage(exportCsv.error, 'The export failed. Please try again.')}
        </p>
      )}
    </div>
  );
}

/** A stat grid row. */
export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{children}</div>;
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
