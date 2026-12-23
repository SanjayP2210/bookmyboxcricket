import { MAX_WEBSITE_MEDIA, type WebsiteMediaDto } from '@bookmyboxcricket/shared';
import { ArrowDown, ArrowUp, ImagePlus, Images, Trash2 } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { FormField } from '@/components/ui/FormField';
import { PageLoader } from '@/components/ui/Spinner';
import { getErrorMessage } from '@/lib/api-client';
import { imageAttributes } from '@/lib/cloudinary-url';
import { IMAGE_ACCEPT, uploadErrorMessage, validateImageFile } from './cloudinary-upload';
import { moveItem } from './FacilitiesSection';
import {
  useDeleteMedia,
  useReorderMedia,
  useUpdateMedia,
  useUploadWebsiteMedia,
  useWebsiteMedia,
} from './use-website';

interface UploadRow {
  /** The image was already in the library, so nothing was uploaded. */
  reused?: boolean;
  key: number;
  name: string;
  percent: number;
  error: string | null;
  done: boolean;
}

/**
 * The gallery. Unlike the other tabs it changes the saved gallery straight away (uploads, captions, order, deletes):
 * images are records of their own, and only choosing them in a section is part of the draft.
 */
export function GallerySection({ uploadsEnabled, canManage }: { uploadsEnabled: boolean; canManage: boolean }) {
  const media = useWebsiteMedia();
  const upload = useUploadWebsiteMedia();
  const reorder = useReorderMedia();
  const remove = useDeleteMedia();
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [toDelete, setToDelete] = useState<WebsiteMediaDto | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const nextKey = useRef(0);

  if (media.isPending) return <PageLoader label="Loading gallery…" />;
  if (media.isError) {
    return (
      <Card>
        <ErrorState message={getErrorMessage(media.error)} onRetry={() => void media.refetch()} />
      </Card>
    );
  }

  // Videos have their own tab and their own limit: the gallery counts images only.
  const all = media.data.filter((item) => item.type !== 'VIDEO');
  const gallery = all.filter((item) => item.type === 'GALLERY');
  const canAdd = canManage && uploadsEnabled && all.length < MAX_WEBSITE_MEDIA;

  const patchRow = (key: number, patch: Partial<UploadRow>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const onFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setMessage(null);
    const room = MAX_WEBSITE_MEDIA - all.length;
    const chosen = Array.from(files);
    if (chosen.length > room) setMessage(`Only ${Math.max(room, 0)} more image(s) fit: a website holds up to ${MAX_WEBSITE_MEDIA}.`);
    // One at a time, so progress and errors stay readable and the server's image limit is respected.
    for (const file of chosen.slice(0, Math.max(room, 0))) {
      const key = (nextKey.current += 1);
      const invalid = validateImageFile(file);
      setRows((current) => [...current, { key, name: file.name, percent: 0, error: invalid, done: false }]);
      if (invalid) continue;
      try {
        const { reused } = await upload.mutateAsync({ file, type: 'GALLERY', onProgress: (percent) => patchRow(key, { percent }) });
        patchRow(key, { percent: 100, done: true, reused });
      } catch (error) {
        patchRow(key, { error: uploadErrorMessage(error) });
      }
    }
  };

  return (
    <div className="space-y-6">
      <Card
        title="Gallery"
        description="Photos shown on your website, in this order. Changes here are saved immediately."
        action={
          <>
            <input
              ref={input}
              id={inputId}
              type="file"
              multiple
              accept={IMAGE_ACCEPT}
              className="sr-only"
              aria-label="Choose images to upload"
              disabled={!canAdd}
              onChange={(event) => {
                void onFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <Button disabled={!canAdd || upload.isPending} onClick={() => input.current?.click()}>
              <ImagePlus className="size-4" aria-hidden="true" />
              Upload images
            </Button>
          </>
        }
      >
        {!uploadsEnabled && (
          <Alert tone="warning" title="Image uploads are not set up" className="mb-4">
            Uploading is disabled because the image service is not configured on this server. Ask your platform administrator.
            You can still edit the rest of your website.
          </Alert>
        )}
        {message && <Alert tone="warning" className="mb-4">{message}</Alert>}
        {reorder.isError && <Alert tone="error" className="mb-4">{getErrorMessage(reorder.error)}</Alert>}
        {remove.isError && <Alert tone="error" className="mb-4">{getErrorMessage(remove.error)}</Alert>}
        <p className="mb-4 text-xs text-slate-500">JPG, PNG, WebP or AVIF, up to 10 MB each. Large photos are resized to 2560 px on upload. {all.length} of {MAX_WEBSITE_MEDIA} images used.</p>

        {rows.length > 0 && (
          <ul className="mb-4 space-y-2" aria-label="Uploads">
            {rows.map((row) => (
              <li key={row.key} className="text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-slate-700">{row.name}</span>
                  <span className={row.error ? 'text-red-600' : 'text-slate-500'}>{row.error ? 'Failed' : row.done ? (row.reused ? 'Already in your gallery' : 'Uploaded') : `${row.percent}%`}</span>
                </div>
                {row.error ? (
                  <p role="alert" className="text-xs text-red-600">{row.error}</p>
                ) : (
                  <progress className="h-1.5 w-full accent-emerald-600" max={100} value={row.percent} aria-label={`Uploading ${row.name}`} />
                )}
              </li>
            ))}
          </ul>
        )}

        {gallery.length === 0 ? (
          <EmptyState
            icon={Images}
            title="No gallery images yet"
            description={uploadsEnabled ? 'Upload photos of your grounds to show them on your website.' : 'Photos can be added once image uploads are set up.'}
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {gallery.map((item, index) => (
              <GalleryCard
                key={item.id}
                item={item}
                canManage={canManage}
                isFirst={index === 0}
                isLast={index === gallery.length - 1}
                busy={reorder.isPending}
                onMove={(offset) => reorder.mutate({ ids: moveItem(gallery, index, offset).map((entry) => entry.id) })}
                onDelete={() => setToDelete(item)}
              />
            ))}
          </ul>
        )}
      </Card>

      <Dialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="Delete this image?"
        description="It is removed from your draft gallery. If your live website shows it, it stays there until you publish again; otherwise it is deleted for good."
        footer={
          <>
            <Button variant="secondary" onClick={() => setToDelete(null)} disabled={remove.isPending}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() =>
                toDelete &&
                remove.mutate(toDelete.id, {
                  onSuccess: (result) =>
                    setMessage(
                      result.retained
                        ? 'Removed from your draft. Your live website keeps showing it until you publish again.'
                        : null,
                    ),
                  onSettled: () => setToDelete(null),
                })
              }
            >
              {remove.isPending ? 'Deleting…' : 'Delete image'}
            </Button>
          </>
        }
      />
    </div>
  );
}

function GalleryCard({
  item,
  canManage,
  isFirst,
  isLast,
  busy,
  onMove,
  onDelete,
}: {
  item: WebsiteMediaDto;
  canManage: boolean;
  isFirst: boolean;
  isLast: boolean;
  busy: boolean;
  onMove: (offset: -1 | 1) => void;
  onDelete: () => void;
}) {
  const update = useUpdateMedia();
  const [alt, setAlt] = useState(item.altText ?? '');
  const [caption, setCaption] = useState(item.caption ?? '');
  const changed = alt !== (item.altText ?? '') || caption !== (item.caption ?? '');
  const altId = `gallery-alt-${item.id}`;
  const captionId = `gallery-caption-${item.id}`;

  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ id: item.id, altText: alt, caption });
  };

  return (
    <li className="overflow-hidden rounded-xl border border-slate-200">
      <img {...imageAttributes(item.url, 480)} alt={item.altText ?? ''} decoding="async" className="aspect-4/3 w-full bg-slate-50 object-cover" loading="lazy" />
      <form onSubmit={save} className="space-y-3 p-3">
        <fieldset disabled={!canManage} className="space-y-3">
          <FormField id={altId} label="Alt text" hint="Describe the photo for people using screen readers.">
            <Input id={altId} value={alt} maxLength={150} onChange={(event) => setAlt(event.target.value)} aria-describedby={`${altId}-hint`} />
          </FormField>
          <FormField id={captionId} label="Caption">
            <Input id={captionId} value={caption} maxLength={200} onChange={(event) => setCaption(event.target.value)} />
          </FormField>
          {update.isError && <p role="alert" className="text-xs font-medium text-red-600">{getErrorMessage(update.error)}</p>}
          <div className="flex flex-wrap items-center gap-1">
            <Button type="submit" size="sm" disabled={!changed || update.isPending}>
              {update.isPending ? 'Saving…' : 'Save details'}
            </Button>
            <span className="flex-1" />
            <Button variant="ghost" size="sm" aria-label="Move image earlier" disabled={isFirst || busy} onClick={() => onMove(-1)}>
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="sm" aria-label="Move image later" disabled={isLast || busy} onClick={() => onMove(1)}>
              <ArrowDown className="size-4" aria-hidden="true" />
            </Button>
            <Button variant="dangerGhost" size="sm" aria-label="Delete image" onClick={onDelete}>
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </fieldset>
      </form>
    </li>
  );
}
