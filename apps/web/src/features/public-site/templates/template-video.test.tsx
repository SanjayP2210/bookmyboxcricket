import { WEBSITE_THEMES, isLegacyWebsiteTheme, type PublicWebsiteDto, type PublicWebsiteVideo } from '@bookmyboxcricket/shared';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SiteShell } from '../SiteShell';
import { sampleWebsite } from './sample-content';

const video = (name: string, overrides: Partial<PublicWebsiteVideo> = {}): PublicWebsiteVideo => ({
  url: `https://res.cloudinary.com/demo/video/upload/v1/bookmybox/production/sixers/videos/${name}.mp4`,
  title: `${name} title`,
  description: `${name} description`,
  durationSeconds: 75,
  ...overrides,
});

const withVideos = (theme: PublicWebsiteDto['theme'], overrides: Partial<PublicWebsiteDto> = {}): PublicWebsiteDto =>
  sampleWebsite({
    theme,
    sections: ['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'CONTACT', 'BOOK_NOW'],
    videos: {
      showcase: { heading: 'Match day', description: 'Highlights of the final', video: video('showcase') },
      gallery: { heading: null, description: null, items: [video('one'), video('two', { description: null, durationSeconds: null }), video('three')] },
    },
    ...overrides,
  });

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Every design (the three original themes and the ten templates) draws both video sections, in its own look. */
describe.each(WEBSITE_THEMES)('%s video sections', (theme) => {
  it('draws the showcase and the gallery with labelled headings, posters and play buttons, and no video file', () => {
    const { container } = render(<SiteShell site={withVideos(theme)} showSampleMarks={false} />);
    const showcase = container.querySelector('#featured-video');
    const gallery = container.querySelector('#videos');
    expect(showcase, 'showcase').toBeTruthy();
    expect(gallery, 'gallery').toBeTruthy();
    expect(within(showcase as HTMLElement).getByRole('heading', { level: 2, name: 'Match day' })).toBeTruthy();
    expect(within(showcase as HTMLElement).getByText('Highlights of the final')).toBeTruthy();
    // The default heading when the business wrote none.
    expect(within(gallery as HTMLElement).getByRole('heading', { level: 2, name: 'Videos' })).toBeTruthy();
    for (const section of [showcase, gallery]) {
      const labelledBy = section?.getAttribute('aria-labelledby');
      expect(labelledBy && container.querySelector(`#${labelledBy}`)).toBeTruthy();
    }
    // One play button per video, a lazy poster for each, and nothing of the video files is requested.
    expect(screen.getAllByRole('button', { name: /^Play video:/ })).toHaveLength(4);
    expect(container.querySelectorAll('video')).toHaveLength(0);
    const posters = [...container.querySelectorAll('img')].filter((img) => img.getAttribute('src')?.includes('/video/upload/'));
    expect(posters).toHaveLength(4);
    for (const poster of posters) {
      expect(poster.getAttribute('src'), 'poster').toMatch(/\/video\/upload\/so_1,q_auto,c_fill,ar_16:9,w_(480|1280)\/.*\.jpg$/);
      expect(poster.getAttribute('loading')).toBe('lazy');
    }
    // Titles, descriptions and a duration are shown; a video without a description or length shows neither.
    expect(screen.getAllByText('one title').length).toBeGreaterThan(0);
    expect(within(gallery as HTMLElement).getAllByText('1:15')).toHaveLength(2);
    expect(within(gallery as HTMLElement).queryByText('two description')).toBeNull();
  });

  it('keeps the design: its own root, theme and the page’s other sections around the videos', () => {
    const { container } = render(<SiteShell site={withVideos(theme)} showSampleMarks={false} />);
    if (!isLegacyWebsiteTheme(theme)) expect(container.querySelector(`[data-template="${theme}"]`)).toBeTruthy();
    const order = [...container.querySelectorAll('main > div > section, main section')].map((element) => element.id).filter(Boolean);
    expect(order.indexOf('gallery')).toBeLessThan(order.indexOf('featured-video'));
    expect(order.indexOf('featured-video')).toBeLessThan(order.indexOf('videos'));
    expect(order.indexOf('videos')).toBeLessThan(order.indexOf('contact'));
    expect(container.querySelector('a[href="#videos"]')).toBeTruthy();
    expect(container.querySelector('a[href="#featured-video"]')).toBeTruthy();
  });

  it('plays a video only after it is chosen, one at a time, from the delivery profile', () => {
    const { container } = render(<SiteShell site={withVideos(theme)} showSampleMarks={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play video: one title' }));
    const first = container.querySelectorAll('video');
    expect(first).toHaveLength(1);
    expect(first[0]?.getAttribute('src')).toBe('https://res.cloudinary.com/demo/video/upload/f_auto:video,q_auto,c_limit,w_1280/v1/bookmybox/production/sixers/videos/one');
    expect(first[0]?.hasAttribute('autoplay')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Play video: three title' }));
    const second = container.querySelectorAll('video');
    expect(second).toHaveLength(1);
    expect(second[0]?.getAttribute('src')).toContain('/three');
    expect(screen.getByRole('button', { name: 'Play video: one title' })).toBeTruthy();
  });

  it('shows the featured video at the high-quality profile when played', () => {
    const { container } = render(<SiteShell site={withVideos(theme)} showSampleMarks={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play video: showcase title' }));
    expect(container.querySelector('video')?.getAttribute('src')).toContain('/f_auto:video,q_auto:best,c_limit,w_1920/');
  });

  it('shows nothing of a video section the business did not publish, or that has no video', () => {
    const noSections = render(<SiteShell site={withVideos(theme, { sections: ['HERO', 'ABOUT', 'CONTACT'] })} showSampleMarks={false} />);
    expect(noSections.container.querySelector('#featured-video')).toBeNull();
    expect(noSections.container.querySelector('#videos')).toBeNull();
    expect([...noSections.container.querySelectorAll('img')].some((img) => img.getAttribute('src')?.includes('/video/upload/'))).toBe(false);
    cleanup();

    const empty = render(
      <SiteShell
        site={withVideos(theme, {
          videos: { showcase: { heading: 'Hidden', description: null, video: null }, gallery: { heading: 'Hidden', description: null, items: [] } },
        })}
        showSampleMarks={false}
      />,
    );
    expect(empty.container.querySelector('#featured-video')).toBeNull();
    expect(empty.container.querySelector('#videos')).toBeNull();
    expect(empty.container.textContent).not.toContain('Hidden');
  });

  it('lays the gallery out in one, two and three columns by the width of its own container', () => {
    const { container } = render(<SiteShell site={withVideos(theme)} showSampleMarks={false} />);
    const grid = container.querySelector('#videos ul');
    expect(grid?.className).toContain('grid-cols-1');
    expect(grid?.className).toContain('@2xl:grid-cols-2');
    expect(grid?.className).toContain('@5xl:grid-cols-3');
    // Every card keeps a 16:9 box whatever the video, so nothing shifts while posters load.
    for (const box of container.querySelectorAll('#videos .aspect-video')) expect(box.className).toContain('w-full');
    expect(container.querySelectorAll('#videos .aspect-video')).toHaveLength(3);
  });
});

describe('a website without videos', () => {
  it('is drawn exactly as before: no video section, no placeholder', () => {
    for (const theme of ['ARENA_PRO', 'MODERN_SPORTS'] as const) {
      const { container } = render(<SiteShell site={sampleWebsite({ theme })} showSampleMarks={false} />);
      expect(container.querySelector('#featured-video')).toBeNull();
      expect(container.querySelector('#videos')).toBeNull();
      expect(screen.queryAllByRole('button', { name: /^Play video:/ })).toHaveLength(0);
      cleanup();
    }
  });
});
