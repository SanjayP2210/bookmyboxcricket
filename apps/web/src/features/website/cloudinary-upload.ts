import {
  MAX_WEBSITE_IMAGE_BYTES,
  type WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';

const ACCEPTED_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];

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
  if (!ACCEPTED_TYPES.includes(file.type)) return `${file.name}: use a JPG, PNG or WebP image.`;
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
    form.append('folder', signature.folder);
    form.append('allowed_formats', signature.allowedFormats);

    const request = new XMLHttpRequest();
    request.open('POST', signature.uploadUrl);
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
