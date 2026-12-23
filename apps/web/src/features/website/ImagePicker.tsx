import type { WebsiteMediaDto, WebsiteMediaType } from '@bookmyboxcricket/shared';
import { ImagePlus, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { imageAttributes } from '@/lib/cloudinary-url';
import { IMAGE_ACCEPT, uploadErrorMessage, validateImageFile } from './cloudinary-upload';
import { useUploadWebsiteImage } from './use-website';

interface ImagePickerProps {
  label: string;
  hint?: string;
  type: Exclude<WebsiteMediaType, 'GALLERY'>;
  /** The id chosen in the draft. */
  value: string | null;
  onChange: (id: string | null) => void;
  /** Every uploaded image of the website; the picker offers those of its type. */
  media: WebsiteMediaDto[];
  uploadsEnabled: boolean;
  disabled: boolean;
  error?: string | undefined;
}

/** Choose one of the uploaded images of one kind, or upload a new one (it is then selected in the draft). */
export function ImagePicker({ label, hint, type, value, onChange, media, uploadsEnabled, disabled, error }: ImagePickerProps) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadWebsiteImage();
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const options = media.filter((item) => item.type === type);
  const current = options.find((item) => item.id === value);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const invalid = validateImageFile(file);
    setProblem(invalid);
    if (invalid) return;
    setProgress(0);
    upload.mutate(
      { file, type, onProgress: setProgress },
      {
        // An image the business already had is simply selected: nothing was uploaded.
        onSuccess: ({ media: chosen }) => onChange(chosen.id),
        onError: (uploadError) => setProblem(uploadErrorMessage(uploadError)),
        onSettled: () => setProgress(null),
      },
    );
  };

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium text-slate-700">{label}</legend>
      {hint && <p className="mb-2 text-xs text-slate-500">{hint}</p>}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex size-24 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-400">
          {current ? <img {...imageAttributes(current.url, 96)} alt={current.altText ?? `${label} (selected)`} loading="lazy" decoding="async" className="size-full object-contain" /> : 'None'}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          {options.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={`Uploaded ${label.toLowerCase()} images`}>
              {options.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={item.id === value}
                    aria-label={`Use ${item.altText ?? 'this image'} as ${label.toLowerCase()}`}
                    onClick={() => onChange(item.id)}
                    className={cn(
                      'size-14 overflow-hidden rounded-md ring-1 ring-slate-300 focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-50',
                      item.id === value && 'ring-2 ring-emerald-600',
                    )}
                  >
                    <img {...imageAttributes(item.url, 56)} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={input}
              id={inputId}
              type="file"
              accept={IMAGE_ACCEPT}
              className="sr-only"
              disabled={disabled || !uploadsEnabled || upload.isPending}
              onChange={(event) => {
                onFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled || !uploadsEnabled || upload.isPending}
              onClick={() => input.current?.click()}
            >
              <ImagePlus className="size-3.5" aria-hidden="true" />
              {upload.isPending ? `Uploading… ${progress ?? 0}%` : `Upload ${label.toLowerCase()}`}
            </Button>
            {value && (
              <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onChange(null)}>
                <X className="size-3.5" aria-hidden="true" />
                Remove
              </Button>
            )}
          </div>
          {!uploadsEnabled && <p className="text-xs text-slate-500">Uploads are not configured, so new images cannot be added.</p>}
          {(problem || error) && (
            <Alert tone="error">{problem ?? error}</Alert>
          )}
        </div>
      </div>
    </fieldset>
  );
}
