import { describe, expect, it } from 'vitest';
import { imageAttributes } from './cloudinary-url';

describe('imageAttributes', () => {
  it('gives a Cloudinary upload a profile srcset and sizes', () => {
    const attributes = imageAttributes('https://res.cloudinary.com/demo/image/upload/v1/x.jpg', 112);
    expect(attributes.src).toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto:best,c_limit,w_320/v1/x.jpg');
    expect(attributes.srcSet).toContain('w_160/v1/x.jpg 160w');
    expect(attributes.sizes).toBe('(min-width: 112px) 112px, 100vw');
  });

  it('returns anything else as it is, with no srcset', () => {
    expect(imageAttributes('https://example.com/x.jpg', 112)).toEqual({ src: 'https://example.com/x.jpg' });
  });
});
