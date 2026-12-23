import { describe, expect, it } from 'vitest';
import { createUploadSignature, folderUploadParams, signCloudinaryParams } from './cloudinary.client.js';
import {
  buildImageUploadSpec,
  buildVideoUploadSpec,
  imageIncomingTransformation,
  verifyImageAsset,
  verifyVideoAsset,
  type UploadContext,
} from './media-policy.js';

const context: UploadContext = { tenantId: 'tenant1', websiteSlug: 'boundarybox', environment: 'local', folderMode: 'dynamic' };
const CONFIG = { cloudName: 'demo-cloud', apiKey: '123456', apiSecret: 'super-secret-value' };

describe('imageIncomingTransformation', () => {
  it('limits every image to 2560 px without enlarging (c_limit)', () => {
    expect(imageIncomingTransformation({ mediaType: 'GALLERY' })).toBe('c_limit,h_2560,w_2560');
    expect(imageIncomingTransformation({ mediaType: 'HERO' })).toBe('c_limit,h_2560,w_2560');
  });

  it('re-compresses only large JPEG photographs', () => {
    expect(imageIncomingTransformation({ mediaType: 'GALLERY', contentType: 'image/jpeg', sizeBytes: 400 * 1024 })).toBe('c_limit,h_2560,w_2560/q_auto:good');
    expect(imageIncomingTransformation({ mediaType: 'HERO', contentType: 'image/jpeg', sizeBytes: 6_000_000 })).toBe('c_limit,h_2560,w_2560/q_auto:good');
    // Already lean: left alone.
    expect(imageIncomingTransformation({ mediaType: 'GALLERY', contentType: 'image/jpeg', sizeBytes: 400 * 1024 - 1 })).toBe('c_limit,h_2560,w_2560');
  });

  it('never re-compresses PNG (transparency, text, logos), WebP, AVIF or an unknown type', () => {
    for (const contentType of ['image/png', 'image/webp', 'image/avif'] as const) {
      expect(imageIncomingTransformation({ mediaType: 'GALLERY', contentType, sizeBytes: 9_000_000 })).toBe('c_limit,h_2560,w_2560');
    }
    expect(imageIncomingTransformation({ mediaType: 'GALLERY', sizeBytes: 9_000_000 })).toBe('c_limit,h_2560,w_2560');
    expect(imageIncomingTransformation({ mediaType: 'GALLERY', contentType: 'image/jpeg' })).toBe('c_limit,h_2560,w_2560');
  });

  it('keeps logos and favicons crisp: a smaller limit and never any compression, even for a large JPEG', () => {
    expect(imageIncomingTransformation({ mediaType: 'LOGO', contentType: 'image/jpeg', sizeBytes: 9_000_000 })).toBe('c_limit,h_1024,w_1024');
    expect(imageIncomingTransformation({ mediaType: 'FAVICON', contentType: 'image/png', sizeBytes: 1000 })).toBe('c_limit,h_1024,w_1024');
  });

  it('never uses f_auto or metadata stripping flags in an incoming transformation', () => {
    for (const mediaType of ['GALLERY', 'HERO', 'LOGO', 'FAVICON'] as const) {
      const value = imageIncomingTransformation({ mediaType, contentType: 'image/jpeg', sizeBytes: 9_000_000 });
      expect(value).not.toMatch(/f_auto|fl_/);
    }
  });
});

describe('upload specs', () => {
  it('puts image uploads in the images folder and video uploads in the videos folder, from the same utility', () => {
    const image = buildImageUploadSpec(context, { mediaType: 'GALLERY' });
    expect(image.folderParams).toEqual({ asset_folder: 'bookmybox/local/boundarybox/images', public_id_prefix: 'bookmybox/local/boundarybox/images' });
    expect(image).toMatchObject({ resourceType: 'image', tags: ['bmb-tenant-tenant1'], maxFileSizeBytes: 10 * 1024 * 1024 });
    expect(image.allowedFormats).toEqual(['jpg', 'jpeg', 'png', 'webp', 'avif']);

    const video = buildVideoUploadSpec({ ...context, environment: 'production' });
    expect(video.folderParams.asset_folder).toBe('bookmybox/production/boundarybox/videos');
    expect(video).toMatchObject({ resourceType: 'video', transformation: null, maxFileSizeBytes: 100 * 1024 * 1024 });
    expect(video.allowedFormats).toEqual(['mp4', 'webm']);
  });

  it('uses the legacy folder parameter only for a fixed-folder-mode account', () => {
    expect(folderUploadParams('bookmybox/local/boundarybox/images', 'fixed')).toEqual({ folder: 'bookmybox/local/boundarybox/images' });
    expect(buildImageUploadSpec({ ...context, folderMode: 'fixed' }, { mediaType: 'GALLERY' }).folderParams).toEqual({ folder: 'bookmybox/local/boundarybox/images' });
  });

  it('refuses to build a spec without a trusted environment', () => {
    expect(() => buildImageUploadSpec({ ...context, environment: undefined }, { mediaType: 'GALLERY' })).toThrow();
    expect(() => buildVideoUploadSpec({ ...context, environment: undefined })).toThrow();
  });
});

describe('createUploadSignature', () => {
  it('signs every field, targets the right resource type and never contains the secret', () => {
    const image = createUploadSignature(CONFIG, buildImageUploadSpec(context, { mediaType: 'GALLERY', contentType: 'image/jpeg', sizeBytes: 1_000_000 }), 1700000000);
    expect(image.uploadUrl).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/upload');
    expect(image.signature).toBe(signCloudinaryParams({ ...image.params, timestamp: 1700000000 }, CONFIG.apiSecret));
    expect(JSON.stringify(image)).not.toContain(CONFIG.apiSecret);
    // Changing any signed field changes the signature, so a tampered upload is refused by Cloudinary.
    for (const [key, value] of [
      ['asset_folder', 'bookmybox/production/boundarybox/images'],
      ['public_id_prefix', 'bookmybox/production/boundarybox/images'],
      ['tags', 'bmb-tenant-other'],
      ['transformation', 'q_100'],
      ['allowed_formats', 'svg'],
    ] as const) {
      expect(signCloudinaryParams({ ...image.params, [key]: value, timestamp: 1700000000 }, CONFIG.apiSecret), key).not.toBe(image.signature);
    }

    const video = createUploadSignature(CONFIG, buildVideoUploadSpec(context), 1700000000);
    expect(video.uploadUrl).toBe('https://api.cloudinary.com/v1_1/demo-cloud/video/upload');
    expect(video.params).not.toHaveProperty('transformation');
  });
});

describe('verifyImageAsset', () => {
  it('accepts an image within the policy and refuses (and deletes) one outside it', () => {
    expect(verifyImageAsset({ format: 'jpg', bytes: 10 * 1024 * 1024 })).toBeNull();
    expect(verifyImageAsset({ format: 'avif', bytes: 1000 })).toBeNull();
    expect(verifyImageAsset({ format: 'svg', bytes: 1000 })).toMatchObject({ destroy: true });
    expect(verifyImageAsset({ format: 'png', bytes: 10 * 1024 * 1024 + 1 })).toMatchObject({ destroy: true });
  });
});

describe('verifyVideoAsset', () => {
  const ok = { format: 'mp4', bytes: 50 * 1024 * 1024, width: 1920, height: 1080, duration: 120 };

  it('accepts MP4 and WebM within 100 MB, 5 minutes and 1920x1080, landscape or portrait', () => {
    expect(verifyVideoAsset(ok)).toBeNull();
    expect(verifyVideoAsset({ ...ok, format: 'webm' })).toBeNull();
    expect(verifyVideoAsset({ ...ok, width: 1080, height: 1920 })).toBeNull();
    expect(verifyVideoAsset({ ...ok, duration: 300, bytes: 100 * 1024 * 1024 })).toBeNull();
  });

  it('refuses and deletes a video that is too big, too long, too large in pixels or in another format', () => {
    expect(verifyVideoAsset({ ...ok, format: 'mov' })).toMatchObject({ destroy: true });
    expect(verifyVideoAsset({ ...ok, bytes: 100 * 1024 * 1024 + 1 })).toMatchObject({ destroy: true });
    expect(verifyVideoAsset({ ...ok, duration: 301 })).toMatchObject({ destroy: true });
    expect(verifyVideoAsset({ ...ok, width: 3840, height: 2160 })).toMatchObject({ destroy: true });
  });

  it('refuses, without deleting, a video whose length cannot be checked', () => {
    expect(verifyVideoAsset({ ...ok, duration: null })).toMatchObject({ destroy: false });
  });
});
