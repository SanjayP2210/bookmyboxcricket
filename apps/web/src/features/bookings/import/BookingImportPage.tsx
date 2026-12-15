import {
  validateBookingImportRows,
  type BookingImportColumnMapping,
  type BookingImportPreview,
} from '@bookmyboxcricket/shared';
import { ArrowLeft, FileSpreadsheet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { PageHeader } from '@/components/ui/PageHeader';
import { getErrorMessage } from '@/lib/api-client';
import { ColumnMappingPanel } from './ColumnMappingPanel';
import { ImportSteps, type ImportStep } from './ImportSteps';
import { InstructionsCard } from './InstructionsCard';
import { ReviewPanel } from './ReviewPanel';
import { TemplatesCard } from './TemplatesCard';
import { UploadPanel } from './UploadPanel';
import { usePreviewBookingImport } from './use-booking-import';

const backLinkClasses =
  'inline-flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 ring-inset hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400';

export function BookingImportPage() {
  const previewUpload = usePreviewBookingImport();
  const [preview, setPreview] = useState<BookingImportPreview | null>(null);
  const [mapping, setMapping] = useState<BookingImportColumnMapping | null>(null);
  const [step, setStep] = useState<ImportStep>('upload');

  const validation = useMemo(
    () => (preview && mapping && step === 'review' ? validateBookingImportRows(preview.sheet, mapping) : null),
    [preview, mapping, step],
  );

  const upload = (file: File) => {
    previewUpload.mutate(file, {
      onSuccess: (result) => {
        setPreview(result);
        setMapping(result.suggestedMapping);
        setStep('map');
      },
    });
  };

  const startOver = () => {
    previewUpload.reset();
    setPreview(null);
    setMapping(null);
    setStep('upload');
  };

  return (
    <>
      <PageHeader
        title="Import Bookings"
        description="Bring in past bookings from an Excel or CSV file, and check every row before anything is imported."
        actions={
          <Link to="/bookings" className={backLinkClasses}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to bookings
          </Link>
        }
      />

      <Alert tone="info" title="Preparation only: nothing is saved yet" className="mb-6">
        You can download the templates, upload a file, map its columns and check every row now. Saving bookings,
        customers and payments will be enabled after the bookings, customers, facilities and payments modules are
        built.
      </Alert>

      <ImportSteps current={step} />

      {step === 'review' && preview && validation ? (
        <ReviewPanel
          sheet={preview.sheet}
          validation={validation}
          onBack={() => setStep('map')}
          onStartOver={startOver}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            {step === 'map' && preview && mapping ? (
              <>
                <p className="flex items-center gap-2 text-sm text-slate-600">
                  <FileSpreadsheet className="size-4 text-emerald-700" aria-hidden="true" />
                  <span className="font-medium text-slate-900">{preview.sheet.fileName}</span>
                  {preview.sheet.sheetName && <span>· sheet “{preview.sheet.sheetName}”</span>}
                  <span>
                    · {preview.sheet.rows.length} {preview.sheet.rows.length === 1 ? 'row' : 'rows'}
                  </span>
                </p>
                <ColumnMappingPanel
                  sheet={preview.sheet}
                  mapping={mapping}
                  suggestedMapping={preview.suggestedMapping}
                  onChange={setMapping}
                  onBack={startOver}
                  onContinue={() => setStep('review')}
                />
              </>
            ) : (
              <UploadPanel
                onFile={upload}
                isUploading={previewUpload.isPending}
                uploadError={previewUpload.isError ? getErrorMessage(previewUpload.error) : null}
              />
            )}
          </div>
          <div className="min-w-0 space-y-6">
            <TemplatesCard />
            <InstructionsCard />
          </div>
        </div>
      )}
    </>
  );
}
