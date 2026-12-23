import {
  IMAGE_CONTENT_TYPES,
  MAX_WEBSITE_IMAGE_BYTES,
  type ImageContentType,
  type WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';

const ACCEPTED_TYPES: readonly string[] = IMAGE_CONTENT_TYPES;

/** A direct upload that has not finished after this long is abandoned (a 10 MB image is a few seconds on a slow phone). */
const UPLOAD_TIMEOUT_MS = 3 * 60 * 1000;

/** The file's content type when it is one the storage policy knows, otherwise undefined (stored size-limited only). */
export function imageContentType(file: File): ImageContentType | undefined {
  return IMAGE_CONTENT_TYPES.find((type) => type === file.type);
}

/** SHA-256 of the file as lowercase hex, or null when the browser cannot compute it (the upload then goes ahead). */
export async function fileFingerprint(file: File): Promise<string | null> {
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
    request.timeout = UPLOAD_TIMEOUT_MS;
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
      reject(new CloudinaryUploadError(`${file.name}: the image service refused the upload.${reason}`));
    };
    request.send(form);
  });
}
