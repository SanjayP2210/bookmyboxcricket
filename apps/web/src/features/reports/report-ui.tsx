import { Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { BackLink } from '@/components/ui/BackLink';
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
      <BackLink to="/reports" className="mb-3 font-medium">
        Reports
      </BackLink>
      <PageHeader title={title} description={description} actions={actions} />
    </>
  );
}

/** Every facility of the business, inactive ones included (they still have history). */
export function FacilityFilter({ value, onChange }: { value: string | undefined; onChange: (facilityId: string | undefined) => void }) {
  const facilities = useFacilities();
  return (
    <div className="max-sm:min-w-36 max-sm:flex-1 sm:w-48">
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

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
