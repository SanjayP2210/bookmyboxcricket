import {
  DEFAULT_VIDEO_GALLERY_HEADING,
  DEFAULT_VIDEO_SHOWCASE_HEADING,
  MAX_VIDEO_GALLERY_ITEMS,
  MAX_WEBSITE_VIDEOS,
  VIDEO_UPLOAD_POLICY,
  type WebsiteMediaDto,
  type WebsiteSection,
} from '@bookmyboxcricket/shared';
import { ArrowDown, ArrowUp, Plus, Trash2, Video as VideoIcon, X } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { getErrorMessage } from '@/lib/api-client';
import { formatDuration, NO_VALUE } from '@/lib/format';
import { LazyVideo } from '../public-site/LazyVideo';
import { probeVideoFile, uploadErrorMessage, VIDEO_ACCEPT, validateVideoFile, validateVideoProbe } from './cloudinary-upload';
import { moveItem } from './FacilitiesSection';
import { TextField, type SectionProps } from './fields';
import { useDeleteMedia, useUpdateMedia, useUploadWebsiteMedia } from './use-website';
import { normalizeConfig, textOrNull } from './website-draft';

interface VideosProps extends SectionProps {
  media: WebsiteMediaDto[];
  mediaError: string | null;
  uploadsEnabled: boolean;
  canManage: boolean;
}

interface UploadRow {
  key: number;
  name: string;
  percent: number;
  error: string | null;
  done: boolean;
  reused: boolean;
}

const formatSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;

const videoTitle = (video: WebsiteMediaDto) => video.altText ?? 'Untitled video';

/**
 * Videos: the library (uploads, titles, deletes save straight away, like the image gallery) and the two homepage
 * sections, the Video showcase and the Video gallery, whose headings, selection and order are part of the draft and are
 * saved with the page's Save button. Nothing here is visible to visitors until the website is published.
 */
export function VideosSection({ draft, onChange, errors, media, mediaError, uploadsEnabled, canManage }: VideosProps) {
  const videos = media.filter((item) => item.type === 'VIDEO');
  const byId = new Map(videos.map((video) => [video.id, video]));
  const showcaseId = draft.videos.showcase.videoId;
  const galleryIds = draft.videos.gallery.videoIds;
  const sections = normalizeConfig(draft).sections;
  const enabled = (section: WebsiteSection) => sections.find((entry) => entry.section === section)?.enabled === true;
  const setEnabled = (section: WebsiteSection, value: boolean) =>
    onChange({ sections: sections.map((entry) => (entry.section === section ? { ...entry, enabled: value } : entry)) });

  const setShowcase = (patch: Partial<typeof draft.videos.showcase>) => onChange({ videos: { ...draft.videos, showcase: { ...draft.videos.showcase, ...patch } } });
  const setGallery = (patch: Partial<typeof draft.videos.gallery>) => onChange({ videos: { ...draft.videos, gallery: { ...draft.videos.gallery, ...patch } } });

  const usage = (video: WebsiteMediaDto) => [
    ...(video.id === showcaseId ? ['Video showcase'] : []),
    ...(galleryIds.includes(video.id) ? ['Video gallery'] : []),
  ];

  return (
    <div className="space-y-6">
      <VideoLibrary videos={videos} mediaError={mediaError} usage={usage} uploadsEnabled={uploadsEnabled} canManage={canManage} />

      <Card
        title="Video showcase"
        description="One video shown prominently on your homepage, with a poster and a play button. The video file is only downloaded when a visitor presses play."
      >
        <fieldset disabled={!canManage} className="grid max-w-2xl gap-4">
          <legend className="sr-only">Video showcase</legend>
          <SectionSwitch
            id="website-video-showcase-on"
            label="Show the Video showcase on the homepage"
            checked={enabled('VIDEO_SHOWCASE')}
            onChange={(value) => setEnabled('VIDEO_SHOWCASE', value)}
            empty={showcaseId === null}
          />
          <TextField
            id="website-video-showcase-heading"
            label="Section heading"
            maxLength={80}
            value={draft.videos.showcase.heading}
            error={errors['videos.showcase.heading']}
            hint={`Leave empty to show “${DEFAULT_VIDEO_SHOWCASE_HEADING}”.`}
            onChange={(value) => setShowcase({ heading: textOrNull(value) })}
          />
          <TextField
            id="website-video-showcase-description"
            label="Section description (optional)"
            maxLength={200}
            multiline
            value={draft.videos.showcase.description}
            error={errors['videos.showcase.description']}
            onChange={(value) => setShowcase({ description: textOrNull(value) })}
          />
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Featured video</p>
            {errors['videos.showcase.videoId'] && <p role="alert" className="mb-2 text-xs font-medium text-red-600">{errors['videos.showcase.videoId']}</p>}
            {videos.length === 0 ? (
              <p className="text-sm text-slate-500">Upload a video above to choose it here.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Choose the featured video">
                {videos.map((video) => (
                  <li key={video.id} className="flex flex-wrap items-center gap-3 p-3">
                    <span className="min-w-0 flex-1 text-sm font-medium text-slate-900 wrap-anywhere">
                      {videoTitle(video)} <span className="font-normal text-slate-500">· {formatDuration(video.durationSeconds)}</span>
                    </span>
                    {video.id === showcaseId ? (
                      <>
                        <Badge tone="success">Featured</Badge>
                        <Button variant="ghost" size="sm" aria-label={`Stop featuring ${videoTitle(video)}`} onClick={() => setShowcase({ videoId: null })}>
                          <X className="size-4" aria-hidden="true" />
                          Clear
                        </Button>
                      </>
                    ) : (
                      <Button variant="secondary" size="sm" aria-label={`Feature ${videoTitle(video)}`} onClick={() => setShowcase({ videoId: video.id })}>
                        Feature this video
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </fieldset>
      </Card>

      <Card
        title="Video gallery"
        description={`Up to ${MAX_VIDEO_GALLERY_ITEMS} videos in a responsive grid, in the order you choose. Visitors see a poster for each and load a video only when they press play.`}
      >
        <fieldset disabled={!canManage} className="grid max-w-2xl gap-4">
          <legend className="sr-only">Video gallery</legend>
          <SectionSwitch
            id="website-video-gallery-on"
            label="Show the Video gallery on the homepage"
            checked={enabled('VIDEO_GALLERY')}
            onChange={(value) => setEnabled('VIDEO_GALLERY', value)}
            empty={galleryIds.length === 0}
          />
          <TextField
            id="website-video-gallery-heading"
            label="Section heading"
            maxLength={80}
            value={draft.videos.gallery.heading}
            error={errors['videos.gallery.heading']}
            hint={`Leave empty to show “${DEFAULT_VIDEO_GALLERY_HEADING}”.`}
            onChange={(value) => setGallery({ heading: textOrNull(value) })}
          />
          <TextField
            id="website-video-gallery-description"
            label="Section description (optional)"
            maxLength={200}
            multiline
            value={draft.videos.gallery.description}
            error={errors['videos.gallery.description']}
            onChange={(value) => setGallery({ description: textOrNull(value) })}
          />
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Videos in the gallery ({galleryIds.length} of {MAX_VIDEO_GALLERY_ITEMS})</p>
            {galleryIds.length === 0 ? (
              <p className="text-sm text-slate-500">No videos chosen yet.</p>
            ) : (
              <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Videos in the gallery, in order">
                {galleryIds.map((id, index) => {
                  const video = byId.get(id);
                  const label = video ? videoTitle(video) : 'A video that is no longer available';
                  return (
                    <li key={id} className="flex flex-wrap items-center gap-3 p-3">
                      <span className="w-6 text-sm text-slate-500">{index + 1}.</span>
                      <span className={`min-w-0 flex-1 text-sm font-medium wrap-anywhere ${video ? 'text-slate-900' : 'text-red-600'}`}>{label}</span>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => setGallery({ videoIds: moveItem(galleryIds, index, -1) })}>
                          <ArrowUp className="size-4" aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" size="sm" aria-label={`Move ${label} down`} disabled={index === galleryIds.length - 1} onClick={() => setGallery({ videoIds: moveItem(galleryIds, index, 1) })}>
                          <ArrowDown className="size-4" aria-hidden="true" />
                        </Button>
                        <Button variant="dangerGhost" size="sm" aria-label={`Remove ${label} from the gallery`} onClick={() => setGallery({ videoIds: galleryIds.filter((other) => other !== id) })}>
                          <X className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {errors['videos.gallery.videoIds'] && <p role="alert" className="mt-2 text-xs font-medium text-red-600">{errors['videos.gallery.videoIds']}</p>}
          </div>
          {videos.some((video) => !galleryIds.includes(video.id)) && (
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">Add a video</p>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Videos you can add to the gallery">
                {videos
                  .filter((video) => !galleryIds.includes(video.id))
                  .map((video) => (
                    <li key={video.id} className="flex flex-wrap items-center gap-3 p-3">
                      <span className="min-w-0 flex-1 text-sm text-slate-900 wrap-anywhere">
                        {videoTitle(video)} <span className="text-slate-500">· {formatDuration(video.durationSeconds)}</span>
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Add ${videoTitle(video)} to the gallery`}
                        disabled={galleryIds.length >= MAX_VIDEO_GALLERY_ITEMS}
                        onClick={() => setGallery({ videoIds: [...galleryIds, video.id] })}
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        Add
                      </Button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </fieldset>
      </Card>
    </div>
  );
}

function SectionSwitch({ id, label, checked, onChange, empty }: { id: string; label: string; checked: boolean; onChange: (value: boolean) => void; empty: boolean }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="checkbox"
          className="size-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600 max-lg:size-5"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <label htmlFor={id} className="text-sm font-medium text-slate-900">
          {label}
        </label>
        <Badge tone={checked ? 'success' : 'neutral'}>{checked ? 'Shown' : 'Hidden'}</Badge>
      </div>
      {checked && empty && (
        <p className="mt-2 text-xs text-amber-800">Nothing is shown to visitors until you choose a video below.</p>
      )}
    </div>
  );
}

function VideoLibrary({
  videos,
  mediaError,
  usage,
  uploadsEnabled,
  canManage,
}: {
  videos: WebsiteMediaDto[];
  mediaError: string | null;
  usage: (video: WebsiteMediaDto) => string[];
  uploadsEnabled: boolean;
  canManage: boolean;
}) {
  const upload = useUploadWebsiteMedia();
  const remove = useDeleteMedia();
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const nextKey = useRef(0);
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [toDelete, setToDelete] = useState<WebsiteMediaDto | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const canAdd = canManage && uploadsEnabled && videos.length < MAX_WEBSITE_VIDEOS;

  const patchRow = (key: number, patch: Partial<UploadRow>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const onFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setMessage(null);
    const room = MAX_WEBSITE_VIDEOS - videos.length;
    const chosen = Array.from(files);
    if (chosen.length > room) setMessage(`Only ${Math.max(room, 0)} more video(s) fit: a website holds up to ${MAX_WEBSITE_VIDEOS}.`);
    // One at a time: a video can be large, so progress and errors stay readable and only one upload uses the connection.
    for (const file of chosen.slice(0, Math.max(room, 0))) {
      const key = (nextKey.current += 1);
      const invalid = validateVideoFile(file) ?? validateVideoProbe(file, await probeVideoFile(file));
      setRows((current) => [...current, { key, name: file.name, percent: 0, error: invalid, done: false, reused: false }]);
      if (invalid) continue;
      try {
        const { reused } = await upload.mutateAsync({ file, type: 'VIDEO', onProgress: (percent) => patchRow(key, { percent }) });
        patchRow(key, { percent: 100, done: true, reused });
      } catch (error) {
        patchRow(key, { error: uploadErrorMessage(error) });
      }
    }
  };

  return (
    <Card
      title="Video library"
      description={`Upload videos from your computer: MP4 or WebM, up to ${VIDEO_UPLOAD_POLICY.maxBytes / (1024 * 1024)} MB, ${VIDEO_UPLOAD_POLICY.maxDurationSeconds / 60} minutes and ${VIDEO_UPLOAD_POLICY.maxWidth}x${VIDEO_UPLOAD_POLICY.maxHeight}. Changes here are saved immediately. Choose which videos your website shows below.`}
      action={
        <>
          <input
            ref={input}
            id={inputId}
            type="file"
            multiple
            accept={VIDEO_ACCEPT}
            className="sr-only"
            aria-label="Choose videos to upload"
            disabled={!canAdd}
            onChange={(event) => {
              void onFiles(event.target.files);
              event.target.value = '';
            }}
          />
          <Button disabled={!canAdd || upload.isPending} onClick={() => input.current?.click()}>
            <VideoIcon className="size-4" aria-hidden="true" />
            Upload videos
          </Button>
        </>
      }
    >
      {!uploadsEnabled && (
        <Alert tone="warning" title="Uploads are not set up" className="mb-4">
          Uploading is disabled because the media service is not configured on this server. Ask your platform administrator.
        </Alert>
      )}
      {mediaError && <Alert tone="error" className="mb-4">{mediaError}</Alert>}
      {message && <Alert tone="warning" className="mb-4">{message}</Alert>}
      {remove.isError && <Alert tone="error" className="mb-4">{getErrorMessage(remove.error)}</Alert>}
      <p className="mb-4 text-xs text-slate-500">
        {videos.length} of {MAX_WEBSITE_VIDEOS} videos used. Videos are kept as you upload them: shorter, smaller files load faster for your visitors.
      </p>

      {rows.length > 0 && (
        <ul className="mb-4 space-y-2" aria-label="Video uploads">
          {rows.map((row) => (
            <li key={row.key} className="text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-slate-700">{row.name}</span>
                <span className={row.error ? 'text-red-600' : 'text-slate-500'}>
                  {row.error ? 'Failed' : row.done ? (row.reused ? 'Already in your library' : 'Uploaded') : `${row.percent}%`}
                </span>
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

      {videos.length === 0 ? (
        <EmptyState
          icon={VideoIcon}
          title="No videos yet"
          description={uploadsEnabled ? 'Upload a video of your ground, a match or your facilities.' : 'Videos can be added once uploads are set up.'}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {videos.map((video) => (
            <VideoCard key={video.id} video={video} used={usage(video)} canManage={canManage} onDelete={() => setToDelete(video)} />
          ))}
        </ul>
      )}

      <Dialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="Delete this video?"
        description="It is removed from your library. If your live website shows it, it stays there until you publish again; otherwise it is deleted for good."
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
                  onSuccess: (result) => setMessage(result.retained ? 'Removed from your library. Your live website keeps showing it until you publish again.' : null),
                  onSettled: () => setToDelete(null),
                })
              }
            >
              {remove.isPending ? 'Deleting…' : 'Delete video'}
            </Button>
          </>
        }
      />
    </Card>
  );
}

function VideoCard({ video, used, canManage, onDelete }: { video: WebsiteMediaDto; used: string[]; canManage: boolean; onDelete: () => void }) {
  const update = useUpdateMedia();
  const [title, setTitle] = useState(video.altText ?? '');
  const [description, setDescription] = useState(video.caption ?? '');
  const changed = title !== (video.altText ?? '') || description !== (video.caption ?? '');
  const titleId = `video-title-${video.id}`;
  const descriptionId = `video-description-${video.id}`;
  const inUse = used.length > 0;

  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ id: video.id, altText: title, caption: description });
  };

  return (
    <li className="overflow-hidden rounded-xl border border-slate-200">
      {/* The same lazy player visitors get: a poster, and the file only after a press. */}
      <LazyVideo src={video.url} title={videoTitle(video)} posterWidth={480} className="bg-slate-100" />
      <form onSubmit={save} className="space-y-3 p-3">
        <p className="text-xs text-slate-500">
          {formatDuration(video.durationSeconds)} · {formatSize(video.bytes)} · {video.width && video.height ? `${video.width}x${video.height}` : NO_VALUE} · {video.format.toUpperCase()}
        </p>
        {inUse && (
          <p className="flex flex-wrap gap-1.5">
            {used.map((place) => (
              <Badge key={place} tone="info">
                {place}
              </Badge>
            ))}
          </p>
        )}
        <fieldset disabled={!canManage} className="space-y-3">
          <FormField id={titleId} label="Title" hint="Shown under the video and read out by screen readers.">
            <Input id={titleId} value={title} maxLength={150} onChange={(event) => setTitle(event.target.value)} aria-describedby={`${titleId}-hint`} />
          </FormField>
          <FormField id={descriptionId} label="Description">
            <Input id={descriptionId} value={description} maxLength={200} onChange={(event) => setDescription(event.target.value)} />
          </FormField>
          {update.isError && <p role="alert" className="text-xs font-medium text-red-600">{getErrorMessage(update.error)}</p>}
          <div className="flex flex-wrap items-center gap-1">
            <Button type="submit" size="sm" disabled={!changed || update.isPending}>
              {update.isPending ? 'Saving…' : 'Save details'}
            </Button>
            <span className="flex-1" />
            <Button
              variant="dangerGhost"
              size="sm"
              aria-label={`Delete ${videoTitle(video)}`}
              disabled={inUse}
              title={inUse ? 'Remove it from the Video showcase or Video gallery first (and save) to delete it.' : undefined}
              onClick={onDelete}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </fieldset>
      </form>
    </li>
  );
}
