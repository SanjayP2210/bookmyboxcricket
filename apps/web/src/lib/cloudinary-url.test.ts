import { describe, expect, it } from 'vitest';
import { optimizedImageUrl } from './cloudinary-url';

const base = 'https://res.cloudinary.com/demo-cloud/image/upload';

describe('optimizedImageUrl', () => {
  it('adds resize and compression to a plain upload URL, requesting twice the displayed width', () => {
    expect(optimizedImageUrl(`${base}/v1700000000/bookmybox/websites/abc/photo.jpg`, 480)).toBe(
      `${base}/f_auto,q_auto,c_limit,w_960/v1700000000/bookmybox/websites/abc/photo.jpg`,
    );
    expect(optimizedImageUrl(`${base}/cld-sample-4.jpg`, 128)).toBe(`${base}/f_auto,q_auto,c_limit,w_256/cld-sample-4.jpg`);
  });

  it('keeps the width within sensible bounds', () => {
    expect(optimizedImageUrl(`${base}/v1/x.jpg`, 5000)).toContain(',w_2400/');
    expect(optimizedImageUrl(`${base}/v1/x.jpg`, 1)).toContain(',w_64/');
  });

  it('leaves anything else alone: other hosts, other resource types, existing transformations, queries', () => {
    for (const url of [
      'https://example.com/photo.jpg',
      'https://res.cloudinary.com.evil.example/demo/image/upload/v1/x.jpg',
      'http://res.cloudinary.com/demo/image/upload/v1/x.jpg',
      'https://res.cloudinary.com/demo/video/upload/v1/x.mp4',
      `${base}/w_300,h_200/v1/x.jpg`,
      `${base}/f_auto/v1/x.jpg`,
      `${base}/v1/x.jpg?cache=1`,
      `${base}/`,
      'not a url',
    ]) {
      expect(optimizedImageUrl(url, 480), url).toBe(url);
    }
  });
});
