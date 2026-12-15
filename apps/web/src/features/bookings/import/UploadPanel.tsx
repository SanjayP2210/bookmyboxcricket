import { Upload } from 'lucide-react';
import { useId, useRef, useState, type DragEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { ACCEPTED_FILE_EXTENSIONS, checkImportFile, MAX_FILE_MEGABYTES } from './import-helpers';

interface UploadPanelProps {
  onFile: (file: File) => void;
  isUploading: boolean;
  /** The server's reason for refusing the last upload. */
  uploadError: string | null;
}

export function UploadPanel({ onFile, isUploading, uploadError }: UploadPanelProps) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const choose = (file: File | undefined) => {
    if (!file) return;
    const check = checkImportFile(file);
    if ('error' in check) {
      setLocalError(check.error);
      return;
    }
    setLocalError(null);
    onFile(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!isUploading) choose(event.dataTransfer.files[0]);
  };

  const error = localError ?? uploadError;

  return (
    <Card title="Upload your bookings" description="The file is read and checked. Nothing is saved.">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
          dragging ? 'border-emerald-500 bg-emerald-50' : 'border-slate-300 bg-slate-50',
        )}
      >
        {isUploading ? (
          <div role="status" className="flex items-center gap-3 text-sm text-slate-600">
            <Spinner />
            Reading your file…
          </div>
        ) : (
          <>
            <div className="flex size-12 items-center justify-center rounded-full bg-white text-emerald-700 shadow-sm">
              <Upload className="size-6" aria-hidden="true" />
            </div>
            <p className="mt-4 text-sm font-medium text-slate-900">Drag your file here, or</p>
            <label htmlFor={inputId} className="sr-only">
              Choose a bookings file
            </label>
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept={ACCEPTED_FILE_EXTENSIONS}
              aria-describedby={hintId}
              className="sr-only"
              onChange={(event) => {
                choose(event.target.files?.[0]);
                // Allow choosing the same file again after fixing it.
                event.target.value = '';
              }}
            />
            <Button className="mt-3" onClick={() => inputRef.current?.click()}>
              Choose file
            </Button>
            <p id={hintId} className="mt-3 text-xs text-slate-500">
              Excel (.xlsx) or CSV (.csv), up to {MAX_FILE_MEGABYTES} MB
            </p>
          </>
        )}
      </div>
      {error && (
        <Alert tone="error" title="This file could not be used" className="mt-4">
          {error}
        </Alert>
      )}
    </Card>
  );
}
