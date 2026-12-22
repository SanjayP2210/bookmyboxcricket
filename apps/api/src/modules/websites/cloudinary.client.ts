import { createHash } from 'node:crypto';
import {
  MAX_WEBSITE_IMAGE_BYTES,
  WEBSITE_IMAGE_FORMATS,
  type WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';

/**
 * Cloudinary access for website images, over plain HTTPS: signing is a SHA-1 and verification is one Admin API call,
 * so no SDK is needed. The API secret never leaves this module.
 */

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

/** The only Cloudinary folder a business may upload to and register images from. */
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

/** Signed parameters for one direct upload. The folder and the allowed formats are part of the signature. */
export function createUploadSignature(
  config: CloudinaryConfig,
  folder: string,
  timestamp = Math.floor(Date.now() / 1000),
): WebsiteUploadSignatureDto {
  const allowedFormats = WEBSITE_IMAGE_FORMATS.join(',');
  const signature = signCloudinaryParams({ allowed_formats: allowedFormats, folder, timestamp }, config.apiSecret);
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`,
    apiKey: config.apiKey,
    timestamp,
    signature,
    folder,
    allowedFormats,
    maxFileSizeBytes: MAX_WEBSITE_IMAGE_BYTES,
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
}

const TIMEOUT_MS = 8000;

const basicAuth = (config: CloudinaryConfig) =>
  `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString('base64')}`;

/** The asset as Cloudinary knows it, or null when it does not exist. Failures to reach Cloudinary are a 503. */
export async function fetchCloudinaryAsset(config: CloudinaryConfig, publicId: string): Promise<CloudinaryAsset | null> {
  const path = publicId.split('/').map(encodeURIComponent).join('/');
  let response: Response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/resources/image/upload/${path}`, {
      headers: { Authorization: basicAuth(config) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw AppError.serviceUnavailable('We could not reach the image service. Please try again.');
  }
  if (response.status === 404) return null;
  if (!response.ok) throw AppError.serviceUnavailable('We could not verify the image. Please try again.');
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
  };
}

/** Deletes an asset from Cloudinary. Best effort: the caller has already removed its own record. */
export async function destroyCloudinaryAsset(config: CloudinaryConfig, publicId: string): Promise<void> {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ public_id: publicId, timestamp }, config.apiSecret);
  const form = new URLSearchParams({ public_id: publicId, timestamp: String(timestamp), api_key: config.apiKey, signature });
  try {
    await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/destroy`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // An orphaned asset is harmless; the record is already gone.
  }
}
