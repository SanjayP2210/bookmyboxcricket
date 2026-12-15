import type { BookingImportFileType } from '@bookmyboxcricket/shared';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { getErrorMessage } from '@/lib/api-client';
import { useDownloadBookingImportTemplate } from './use-booking-import';

const TEMPLATES: Array<{ format: BookingImportFileType; label: string; hint: string; icon: typeof FileSpreadsheet }> = [
  { format: 'xlsx', label: 'Excel template', hint: 'With an Instructions sheet', icon: FileSpreadsheet },
  { format: 'csv', label: 'CSV template', hint: 'Columns and example rows', icon: FileText },
];

export function TemplatesCard() {
  const download = useDownloadBookingImportTemplate();

  return (
    <Card title="Templates" description="Start from a template so the columns match.">
      <div className="space-y-2">
        {TEMPLATES.map(({ format, label, hint, icon: Icon }) => {
          const pending = download.isPending && download.variables === format;
          return (
            <Button
              key={format}
              variant="secondary"
              className="h-auto w-full justify-start py-2.5 text-left"
              disabled={download.isPending}
              onClick={() => download.mutate(format)}
            >
              {pending ? <Spinner className="size-4" /> : <Icon className="size-4 text-emerald-700" aria-hidden="true" />}
              <span className="min-w-0">
                <span className="block">Download {label}</span>
                <span className="block text-xs font-normal text-slate-500">{hint}</span>
              </span>
            </Button>
          );
        })}
      </div>
      {download.isError && (
        <Alert tone="error" className="mt-3">
          {getErrorMessage(download.error, 'The template could not be downloaded. Please try again.')}
        </Alert>
      )}
    </Card>
  );
}
