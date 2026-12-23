import { describe, expect, it } from 'vitest';
import {
  IMAGE_PROFILES,
  IMAGE_WIDTH_RUNGS,
  imageDeliveryUrl,
  imageProfileForWidth,
  responsiveImage,
  videoDeliveryUrl,
  videoPosterUrl,
} from './media.js';

const image = 'https://res.cloudinary.com/demo-cloud/image/upload';
const video = 'https://res.cloudinary.com/demo-cloud/video/upload';

describe('image profiles', () => {
  it('only ever request widths from one small ladder, so each image has few derived versions', () => {
    const used = new Set(Object.values(IMAGE_PROFILES).flatMap((profile) => profile.widths));
    for (const width of used) expect(IMAGE_WIDTH_RUNGS).toContain(width);
    expect(used.size).toBeLessThanOrEqual(IMAGE_WIDTH_RUNGS.length);
  });

  it('picks a profile from the display width', () => {
    expect(imageProfileForWidth(128)).toBe('thumbnail');
    expect(imageProfileForWidth(200)).toBe('thumbnail');
    expect(imageProfileForWidth(480)).toBe('card');
    expect(imageProfileForWidth(900)).toBe('content');
    expect(imageProfileForWidth(1600)).toBe('hero');
  });
});

describe('responsiveImage', () => {
  const url = `${image}/v1700000000/bookmybox/local/boundarybox/images/photo.jpg`;

  it('builds a srcset of the profile widths with automatic format and quality, never enlarging', () => {
    const result = responsiveImage(url, 480);
    expect(result.srcSet).toBe(
      [320, 480, 800].map((w) => `${image}/f_auto,q_auto,c_limit,w_${w}/v1700000000/bookmybox/local/boundarybox/images/photo.jpg ${w}w`).join(', '),
    );
    expect(result.src).toBe(`${image}/f_auto,q_auto,c_limit,w_800/v1700000000/bookmybox/local/boundarybox/images/photo.jpg`);
    expect(result.sizes).toBe('(min-width: 480px) 480px, 100vw');
  });

  it('keeps small images and logos at the best quality and a small width', () => {
    const result = responsiveImage(url, 128);
    expect(result.src).toContain('f_auto,q_auto:best,c_limit,w_320/');
    expect(result.srcSet).toContain('w_160/');
  });

  it('serves a hero at up to 1920 px and never past the stored limit', () => {
    const result = responsiveImage(url, 1800);
    expect(result.srcSet).toContain('w_1920/');
    expect(result.srcSet).not.toContain('w_2560');
  });

  it('lets a caller pick the profile', () => {
    expect(responsiveImage(url, 300, 'content').srcSet).toContain('w_1280/');
  });

  it('leaves everything else exactly as stored: other hosts, other resource types, existing transformations, queries', () => {
    for (const other of [
      'https://example.com/photo.jpg',
      'https://res.cloudinary.com.evil.example/demo/image/upload/v1/x.jpg',
      'http://res.cloudinary.com/demo/image/upload/v1/x.jpg',
      `${video}/v1/x.mp4`,
      `${image}/w_300,h_200/v1/x.jpg`,
      `${image}/f_auto,q_auto,c_limit,w_960/v1/x.jpg`,
      `${image}/v1/x.jpg?cache=1`,
      `${image}/`,
      'not a url',
    ]) {
      expect(responsiveImage(other, 480), other).toEqual({ src: other, srcSet: null, sizes: null });
      expect(imageDeliveryUrl(other, 'card', 480), other).toBe(other);
    }
  });

  it('works for legacy assets in the old per-business folder and for those with no version', () => {
    expect(responsiveImage(`${image}/v1/bookmybox/websites/abc/x.webp`, 480).src).toContain('/f_auto,q_auto,c_limit,w_800/v1/bookmybox/websites/abc/x.webp');
    expect(responsiveImage(`${image}/cld-sample-4.jpg`, 480).src).toBe(`${image}/f_auto,q_auto,c_limit,w_800/cld-sample-4.jpg`);
  });
});

describe('video delivery', () => {
  const url = `${video}/v1700000000/bookmybox/production/boundarybox/videos/match.mp4`;

  it('derives a delivery URL per profile without touching the stored original', () => {
    expect(videoDeliveryUrl(url)).toBe(`${video}/f_auto:video,q_auto,c_limit,w_1280/v1700000000/bookmybox/production/boundarybox/videos/match`);
    expect(videoDeliveryUrl(url, 'high-quality')).toBe(`${video}/f_auto:video,q_auto:best,c_limit,w_1920/v1700000000/bookmybox/production/boundarybox/videos/match`);
  });

  it('drops the extension so Cloudinary can choose the format and codec per browser, and keeps dots inside the name', () => {
    expect(videoDeliveryUrl(`${video}/v1/a/b.v2.webm`)).toBe(`${video}/f_auto:video,q_auto,c_limit,w_1280/v1/a/b.v2`);
    expect(videoDeliveryUrl(`${video}/v1/a/noextension`)).toBe(`${video}/f_auto:video,q_auto,c_limit,w_1280/v1/a/noextension`);
  });

  it('derives a poster from the video itself: one frame, fixed 16:9, a JPEG, no separate stored asset', () => {
    expect(videoPosterUrl(url)).toBe(`${video}/so_1,q_auto,c_fill,ar_16:9,w_800/v1700000000/bookmybox/production/boundarybox/videos/match.jpg`);
    expect(videoPosterUrl(url, { width: 480, startOffsetSeconds: 3 })).toContain('so_3,q_auto,c_fill,ar_16:9,w_480/');
  });

  it('returns the URL unchanged (or no poster) for anything that is not a plain Cloudinary video upload', () => {
    for (const other of ['https://example.com/a.mp4', `${image}/v1/x.jpg`, `${video}/q_auto/v1/x.mp4`, `${video}/v1/x.mp4?x=1`]) {
      expect(videoDeliveryUrl(other), other).toBe(other);
      expect(videoPosterUrl(other), other).toBeNull();
    }
  });
});
