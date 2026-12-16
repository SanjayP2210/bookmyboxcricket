import { formatPaise, type BookingImportCheck, type BookingImportColumnMapping, type BookingImportPreview } from '@bookmyboxcricket/shared';
import { ArrowLeft, FileSpreadsheet, History } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { PageHeader } from '@/components/ui/PageHeader';
import { getErrorMessage } from '@/lib/api-client';
import { ColumnMappingPanel } from './ColumnMappingPanel';
import { ImportSteps, type ImportStep } from './ImportSteps';
import { InstructionsCard } from './InstructionsCard';
import { LINK_BUTTON_CLASSES, newIdempotencyKey } from './import-helpers';
import { ReviewPanel } from './ReviewPanel';
import { TemplatesCard } from './TemplatesCard';
import { UploadPanel } from './UploadPanel';
import { useCheckBookingImport, useConfirmBookingImport, usePreviewBookingImport } from './use-booking-import';

/**
 * The import wizard: upload a file, map its columns, review every row as the API checks it against the business's
 * facilities, customers and bookings, then confirm. Confirming saves the import and opens its page, where the rows
 * are imported and the results shown. Nothing is saved before confirming.
 */
export function BookingImportPage() {
  const navigate = useNavigate();
  const previewUpload = usePreviewBookingImport();
  const checkUpload = useCheckBookingImport();
  const confirmImport = useConfirmBookingImport();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BookingImportPreview | null>(null);
  const [mapping, setMapping] = useState<BookingImportColumnMapping | null>(null);
  const [check, setCheck] = useState<BookingImportCheck | null>(null);
  const [step, setStep] = useState<ImportStep>('upload');
  const [confirming, setConfirming] = useState(false);
  // One key per reviewed check: retrying a confirmation that may have reached the server imports once.
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);

  const upload = (chosen: File) => {
    previewUpload.mutate(chosen, {
      onSuccess: (result) => {
        setFile(chosen);
        setPreview(result);
        setMapping(result.suggestedMapping);
        setStep('map');
      },
    });
  };

  const review = () => {
    if (!file || !mapping) return;
    checkUpload.mutate(
      { file, mapping },
      {
        onSuccess: (result) => {
          setCheck(result);
          setIdempotencyKey(newIdempotencyKey());
          setStep('review');
        },
      },
    );
  };

  const startImport = () => {
    if (!file || !check) return;
    confirmImport.mutate(
      { file, mapping: check.mapping, idempotencyKey },
      { onSuccess: (batch) => void navigate(`/bookings/imports/${batch.id}`) },
    );
  };

  const startOver = () => {
    previewUpload.reset();
    checkUpload.reset();
    confirmImport.reset();
    setFile(null);
    setPreview(null);
    setMapping(null);
    setCheck(null);
    setStep('upload');
  };

  return (
    <>
      <PageHeader
        title="Import Bookings"
        description="Bring in past and upcoming bookings from an Excel or CSV file. Every row is checked before anything is saved."
        actions={
          <>
            <Link to="/bookings/imports" className={LINK_BUTTON_CLASSES}>
              <History className="size-4" aria-hidden="true" />
              Import history
            </Link>
            <Link to="/bookings" className={LINK_BUTTON_CLASSES}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to bookings
            </Link>
          </>
        }
      />

      <ImportSteps current={step} />

      {step === 'review' && preview && check ? (
        <ReviewPanel
          sheet={preview.sheet}
          check={check}
          onBack={() => setStep('map')}
          onStartOver={startOver}
          onImport={() => {
            confirmImport.reset();
            setConfirming(true);
          }}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            {step === 'map' && preview && mapping ? (
              <>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                  <FileSpreadsheet className="size-4 text-emerald-700" aria-hidden="true" />
                  <span className="min-w-0 font-medium wrap-anywhere text-slate-900 max-sm:flex-1">{preview.sheet.fileName}</span>
                  {preview.sheet.sheetName && <span>· sheet “{preview.sheet.sheetName}”</span>}
                  <span>
                    · {preview.sheet.rows.length} {preview.sheet.rows.length === 1 ? 'row' : 'rows'}
                  </span>
                </p>
                {checkUpload.isError && (
                  <Alert tone="error" title="The rows could not be checked">
                    {getErrorMessage(checkUpload.error)}
                  </Alert>
                )}
                <ColumnMappingPanel
                  sheet={preview.sheet}
                  mapping={mapping}
                  suggestedMapping={preview.suggestedMapping}
                  onChange={setMapping}
                  onBack={startOver}
                  onContinue={review}
                  isChecking={checkUpload.isPending}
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

      {check && (
        <Dialog
          open={confirming}
          onClose={() => !confirmImport.isPending && setConfirming(false)}
          title={check.summary.readyRows === 1 ? 'Import 1 booking?' : `Import ${check.summary.readyRows} bookings?`}
          description="The file is checked again as it is imported. Rows that cannot be imported are listed as failed, and the others are still imported."
          footer={
            <>
              <Button variant="secondary" disabled={confirmImport.isPending} onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button disabled={confirmImport.isPending} onClick={startImport}>
                {confirmImport.isPending ? 'Starting…' : 'Start import'}
              </Button>
            </>
          }
        >
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>
              {check.summary.newCustomers} new {check.summary.newCustomers === 1 ? 'customer' : 'customers'} will be added.
            </li>
            <li>{formatPaise(check.summary.totalPaymentsPaise)} of payments will be recorded.</li>
            {check.summary.invalidRows > 0 && (
              <li>
                {check.summary.invalidRows} {check.summary.invalidRows === 1 ? 'row' : 'rows'} will not be imported.
              </li>
            )}
          </ul>
          <Alert tone="info" className="mt-4">
            An import cannot be undone. Correct imported bookings with the usual cancel and refund actions.
          </Alert>
          {confirmImport.isError && (
            <Alert tone="error" className="mt-4" title="The import could not be started">
              {getErrorMessage(confirmImport.error)}
            </Alert>
          )}
        </Dialog>
      )}
    </>
  );
}
