import { IMAGE_WIDTH_RUNGS, WEBSITE_THEMES } from '@bookmyboxcricket/shared';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SiteShell } from '../SiteShell';
import { sampleWebsite } from './sample-content';

const cloudinary = (name: string) => `https://res.cloudinary.com/demo/image/upload/v1/bookmybox/production/sixers/images/${name}.jpg`;
const image = (name: string) => ({ url: cloudinary(name), alt: `${name} alt`, caption: null });

/** Every theme (the three original ones and the ten templates) shows its images through the shared delivery profiles. */
describe.each(WEBSITE_THEMES)('%s media delivery', (theme) => {
  const site = sampleWebsite({
    theme,
    logo: { url: cloudinary('logo'), alt: '', caption: null },
    hero: { heading: 'Welcome', description: 'Play', image: image('hero') },
    gallery: [1, 2, 3, 4, 5, 6].map((n) => image(`gallery-${n}`)),
  });

  it('delivers every Cloudinary image resized and compressed from a few fixed widths, never the stored original', () => {
    const { container } = render(<SiteShell site={site} showSampleMarks={false} />);
    const images = [...container.querySelectorAll('img')].filter((img) => img.getAttribute('src')?.includes('res.cloudinary.com'));
    expect(images.length).toBeGreaterThan(2);
    const widths = new Set<number>();
    for (const img of images) {
      const src = img.getAttribute('src') ?? '';
      expect(src, 'src').toMatch(/\/image\/upload\/f_auto,q_auto(?::best)?,c_limit,w_\d+\/v1\/bookmybox\/production\/sixers\/images\//);
      const srcSet = img.getAttribute('srcset') ?? '';
      expect(srcSet, 'srcset').not.toBe('');
      for (const match of srcSet.matchAll(/w_(\d+)\//g)) widths.add(Number(match[1]));
      expect(img.getAttribute('sizes'), 'sizes').toBeTruthy();
    }
    // Few derived versions per image: only widths from the shared ladder, whatever the template asks for.
    for (const width of widths) expect(IMAGE_WIDTH_RUNGS as readonly number[]).toContain(width);
  });

  it('loads gallery photos lazily and keeps only the hero and logo eager', () => {
    const { container } = render(<SiteShell site={site} showSampleMarks={false} />);
    const gallery = [...container.querySelectorAll('img')].filter((img) => /gallery-\d/.test(img.getAttribute('src') ?? ''));
    expect(gallery.length).toBeGreaterThan(0);
    for (const img of gallery) expect(img.getAttribute('loading'), img.getAttribute('src') ?? '').toBe('lazy');
    const eager = [...container.querySelectorAll('img')].filter((img) => img.getAttribute('loading') === 'eager');
    for (const img of eager) expect(img.getAttribute('src') ?? '').toMatch(/\/(hero|logo|gallery-1)[^/]*$/);
  });
});
