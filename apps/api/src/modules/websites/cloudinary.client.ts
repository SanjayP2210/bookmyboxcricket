import { createHash } from 'node:crypto';
import type { WebsiteUploadSignatureDto } from '@bookmyboxcricket/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';

/**
 * The one Cloudinary client, for website images and videos, over plain HTTPS: signing is a SHA-1 and verification is
 * one Admin API call, so no SDK is needed (none is installed). The API secret never leaves this module. What may be
 * uploaded (folders, formats, incoming transformations) is decided in `media-folders.ts` and `media-policy.ts`.
 */

export type CloudinaryResourceType = 'image' | 'video';

export type CloudinaryFolderMode = 'dynamic' | 'fixed';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** The configured credentials, or null when uploads are not set up (uploads then stay disabled). */
export function getCloudinaryConfig(): CloudinaryConfig | null {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = env;
  return cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret } : null;
}

/**
 * The per-business folder that images were uploaded to before the website folders (`bookmybox/<environment>/...`). New uploads no longer
 * go there, but images already uploaded keep their public ids, and a signature issued just before an upgrade can still
 * be registered.
 */
export function tenantUploadFolder(tenantId: string): string {
  return `bookmybox/websites/${tenantId}`;
}

/** Cloudinary's signature: the signed parameters sorted by name, `k=v` joined with `&`, plus the secret, SHA-1. */
export function signCloudinaryParams(params: Record<string, string | number>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(toSign + apiSecret).digest('hex');
}

/**
 * The folder fields for an upload, by the account's folder mode. Dynamic folder mode (default for current accounts)
 * separates the Media Library folder (`asset_folder`) from the public id path (`public_id_prefix`); the legacy
 * `folder` parameter does both in fixed mode and is deprecated in dynamic mode.
 */
export function folderUploadParams(folder: string, mode: CloudinaryFolderMode): Record<string, string> {
  return mode === 'dynamic' ? { asset_folder: folder, public_id_prefix: folder } : { folder };
}

/** Everything that is signed for one direct upload, decided by the server. */
export interface UploadSpec {
  resourceType: CloudinaryResourceType;
  /** Folder fields from `folderUploadParams`. */
  folderParams: Record<string, string>;
  tags: readonly string[];
  allowedFormats: readonly string[];
  /** An incoming transformation: applied before the asset is stored, so it replaces the original. Null stores it as sent. */
  transformation: string | null;
  maxFileSizeBytes: number;
}

/**
 * Signed parameters for one direct upload. Every field of the spec is part of the signature, so the browser can neither
 * change the folder, tags, formats or transformation nor add to them. `api_key`, `file` and `resource_type` are never signed.
 */
export function createUploadSignature(
  config: CloudinaryConfig,
  spec: UploadSpec,
  timestamp = Math.floor(Date.now() / 1000),
): WebsiteUploadSignatureDto {
  const params: Record<string, string> = {
    ...spec.folderParams,
    allowed_formats: spec.allowedFormats.join(','),
    tags: spec.tags.join(','),
    ...(spec.transformation ? { transformation: spec.transformation } : {}),
  };
  const signature = signCloudinaryParams({ ...params, timestamp }, config.apiSecret);
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/${spec.resourceType}/upload`,
    apiKey: config.apiKey,
    timestamp,
    signature,
    params,
    maxFileSizeBytes: spec.maxFileSizeBytes,
  };
}

export interface CloudinaryAsset {
  publicId: string;
  resourceType: string;
  format: string;
  bytes: number;
  width: number | null;
  height: number | null;
  secureUrl: string;
  tags: string[];
  /** Seconds. Only videos have one; null when Cloudinary did not report it. */
  duration: number | null;
}

const TIMEOUT_MS = 8000;

const basicAuth = (config: CloudinaryConfig) =>
  `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString('base64')}`;

/** The asset as Cloudinary knows it, or null when it does not exist. Failures to reach Cloudinary are a 503. */
export async function fetchCloudinaryAsset(
  config: CloudinaryConfig,
  publicId: string,
  resourceType: CloudinaryResourceType = 'image',
): Promise<CloudinaryAsset | null> {
  const path = publicId.split('/').map(encodeURIComponent).join('/');
  let response: Response;
  try {
    // A video's duration is only reported with media metadata (checked against the Admin API on the local account).
    const query = resourceType === 'video' ? '?media_metadata=true' : '';
    response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/resources/${resourceType}/upload/${path}${query}`, {
      headers: { Authorization: basicAuth(config) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw AppError.serviceUnavailable('We could not reach the media service. Please try again.');
  }
  if (response.status === 404) return null;
  if (!response.ok) throw AppError.serviceUnavailable('We could not verify the upload. Please try again.');
  const body = (await response.json()) as Record<string, unknown>;
  const text = (key: string) => (typeof body[key] === 'string' ? (body[key] as string) : '');
  const num = (key: string) => (typeof body[key] === 'number' ? (body[key] as number) : null);
  return {
    publicId: text('public_id'),
    resourceType: text('resource_type'),
    format: text('format').toLowerCase(),
    bytes: num('bytes') ?? 0,
    width: num('width'),
    height: num('height'),
    secureUrl: text('secure_url'),
    tags: Array.isArray(body.tags) ? body.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    duration: num('duration'),
  };
}

/** Deletes an asset from Cloudinary. Best effort: the caller has already removed its own record. */
export async function destroyCloudinaryAsset(
  config: CloudinaryConfig,
  publicId: string,
  resourceType: CloudinaryResourceType = 'image',
): Promise<void> {
  const timestamp = Math.floor(Date.now() / 1000);
  // `invalidate` asks the CDN to stop serving cached copies too (otherwise a deleted file can keep being served from the
  // CDN for a while): website media is public, so deleting it should end its delivery.
  const signature = signCloudinaryParams({ invalidate: 'true', public_id: publicId, timestamp }, config.apiSecret);
  const form = new URLSearchParams({ public_id: publicId, invalidate: 'true', timestamp: String(timestamp), api_key: config.apiKey, signature });
  try {
    await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/destroy`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // An orphaned asset is harmless; the record is already gone.
  }
}
