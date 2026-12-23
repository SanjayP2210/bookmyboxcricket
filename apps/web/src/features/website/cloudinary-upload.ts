import {
  IMAGE_CONTENT_TYPES,
  MAX_WEBSITE_IMAGE_BYTES,
  VIDEO_CONTENT_TYPES,
  VIDEO_UPLOAD_POLICY,
  type ImageContentType,
  type VideoContentType,
  type WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';

const ACCEPTED_TYPES: readonly string[] = IMAGE_CONTENT_TYPES;

/**
 * A direct upload that has not finished after this long is abandoned: at least 3 minutes, more for a big file (assuming
 * a slow 150 KB/s link), never more than 20 minutes.
 */
export function uploadTimeoutMs(bytes: number): number {
  return Math.min(20 * 60 * 1000, Math.max(3 * 60 * 1000, (bytes / (150 * 1024)) * 1000));
}

/** The file's content type when it is one the storage policy knows, otherwise undefined (stored size-limited only). */
export function mediaContentType(file: File): ImageContentType | VideoContentType | undefined {
  return [...IMAGE_CONTENT_TYPES, ...VIDEO_CONTENT_TYPES].find((type) => type === file.type);
}

/**
 * Files up to this size are fingerprinted in the browser (the digest needs the whole file in memory). A larger video is
 * simply uploaded without the duplicate check.
 */
const FINGERPRINT_MAX_BYTES = 64 * 1024 * 1024;

/** SHA-256 of the file as lowercase hex, or null when the browser cannot compute it (the upload then goes ahead). */
export async function fileFingerprint(file: File): Promise<string | null> {
  if (file.size > FINGERPRINT_MAX_BYTES) return null;
  try {
    const bytes = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/** A direct upload to Cloudinary failed. Its message is written for the person uploading. */
export class CloudinaryUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudinaryUploadError';
  }
}

/**
 * Why an upload failed, in words a person can act on: the API's own reasons (such as "Images can be up to 5 MB.")
 * rather than its generic "Request validation failed", or why the image service refused the file.
 */
export function uploadErrorMessage(error: unknown): string {
  if (error instanceof CloudinaryUploadError) return error.message;
  if (error instanceof ApiClientError && error.details && error.details.length > 0) {
    return [...new Set(error.details.map((detail) => detail.message))].join(' ');
  }
  return getErrorMessage(error);
}

export const IMAGE_ACCEPT = ACCEPTED_TYPES.join(',');

/** A message when the browser can already tell the file will be refused; null when it may go ahead. The API checks again. */
export function validateImageFile(file: File): string | null {
  if (!ACCEPTED_TYPES.includes(file.type)) return `${file.name}: use a JPG, PNG, WebP or AVIF image.`;
  if (file.size > MAX_WEBSITE_IMAGE_BYTES) {
    return `${file.name}: images can be up to ${MAX_WEBSITE_IMAGE_BYTES / (1024 * 1024)} MB.`;
  }
  return null;
}

/** A starting title for a video, from its file name ("final-over_2.mp4" becomes "final over 2"); null when nothing is left. */
export function titleFromFileName(name: string): string | null {
  const title = name.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150);
  return title === '' ? null : title;
}

export const VIDEO_ACCEPT = VIDEO_CONTENT_TYPES.join(',');

/** A message when the browser can already tell the video will be refused; null when it may go ahead. The API checks again. */
export function validateVideoFile(file: File): string | null {
  if (!(VIDEO_CONTENT_TYPES as readonly string[]).includes(file.type)) return `${file.name}: use an MP4 or WebM video.`;
  if (file.size > VIDEO_UPLOAD_POLICY.maxBytes) return `${file.name}: videos can be up to ${VIDEO_UPLOAD_POLICY.maxBytes / (1024 * 1024)} MB.`;
  return null;
}

export interface VideoProbe {
  duration: number;
  width: number;
  height: number;
}

/**
 * What the browser itself reads from a video's header (length and size in pixels), or null when it cannot (an unsupported
 * codec, no object URLs, too slow). Advisory only: it spares a long upload that would be refused. The API never uses it:
 * it checks the stored video's own metadata.
 */
export function probeVideoFile(file: File, timeoutMs = 4000): Promise<VideoProbe | null> {
  return new Promise((resolve) => {
    if (typeof URL.createObjectURL !== 'function') return resolve(null);
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const finish = (result: VideoProbe | null) => {
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    video.preload = 'metadata';
    video.onloadedmetadata = () =>
      finish(Number.isFinite(video.duration) && video.videoWidth > 0 ? { duration: video.duration, width: video.videoWidth, height: video.videoHeight } : null);
    video.onerror = () => finish(null);
    video.src = url;
  });
}

/** A message when a probed video is over the length or size limits, else null. */
export function validateVideoProbe(file: File, probe: VideoProbe | null): string | null {
  if (!probe) return null;
  if (probe.duration > VIDEO_UPLOAD_POLICY.maxDurationSeconds) return `${file.name}: videos can be up to ${VIDEO_UPLOAD_POLICY.maxDurationSeconds / 60} minutes.`;
  const long = Math.max(probe.width, probe.height);
  const short = Math.min(probe.width, probe.height);
  if (long > VIDEO_UPLOAD_POLICY.maxWidth || short > VIDEO_UPLOAD_POLICY.maxHeight) {
    return `${file.name}: videos can be up to ${VIDEO_UPLOAD_POLICY.maxWidth}x${VIDEO_UPLOAD_POLICY.maxHeight}.`;
  }
  return null;
}

/**
 * Sends a file straight to Cloudinary with the parameters the API signed, and returns its public id. XMLHttpRequest
 * because `fetch` cannot report upload progress.
 */
export function uploadToCloudinary(
  file: File,
  signature: WebsiteUploadSignatureDto,
  onProgress?: (percent: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    form.append('api_key', signature.apiKey);
    form.append('timestamp', String(signature.timestamp));
    form.append('signature', signature.signature);
    // Exactly the signed fields, as the API gave them: Cloudinary refuses the upload if any differs.
    for (const [name, value] of Object.entries(signature.params)) form.append(name, value);

    const request = new XMLHttpRequest();
    request.open('POST', signature.uploadUrl);
    request.timeout = uploadTimeoutMs(file.size);
    request.ontimeout = () => reject(new CloudinaryUploadError(`${file.name}: the upload took too long and was stopped. Try again.`));
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(new CloudinaryUploadError(`${file.name}: the upload failed. Check your connection and try again.`));
    request.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(request.responseText);
      } catch {
        // Handled below.
      }
      const result = typeof body === 'object' && body !== null ? (body as { public_id?: unknown; error?: { message?: unknown } }) : {};
      if (request.status >= 200 && request.status < 300 && typeof result.public_id === 'string') {
        onProgress?.(100);
        resolve(result.public_id);
        return;
      }
      const reason = typeof result.error?.message === 'string' ? ` ${result.error.message}` : '';
      reject(new CloudinaryUploadError(`${file.name}: the upload service refused the file.${reason}`));
    };
    request.send(form);
  });
}
