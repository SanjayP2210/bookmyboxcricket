import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LazyVideo } from './LazyVideo';

const video = 'https://res.cloudinary.com/demo-cloud/video/upload/v1/bookmybox/production/boundarybox/videos/match.mp4';

describe('LazyVideo', () => {
  let play: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows only a lazy poster and a play button: the video file is not requested before the visitor chooses it', () => {
    const { container } = render(<LazyVideo src={video} title="Match highlights" />);
    expect(container.querySelector('video')).toBeNull();
    const poster = container.querySelector('img');
    expect(poster?.getAttribute('src')).toBe('https://res.cloudinary.com/demo-cloud/video/upload/so_1,q_auto,c_fill,ar_16:9,w_800/v1/bookmybox/production/boundarybox/videos/match.jpg');
    expect(poster?.getAttribute('loading')).toBe('lazy');
    expect(screen.getByRole('button', { name: 'Play video: Match highlights' })).toBeTruthy();
    expect(play).not.toHaveBeenCalled();
  });

  it('asks for a smaller poster for a card than for a featured video', () => {
    const { container } = render(<LazyVideo src={video} title="Card" posterWidth={480} />);
    expect(container.querySelector('img')?.getAttribute('src')).toContain('/so_1,q_auto,c_fill,ar_16:9,w_480/');
  });

  it('loads the optimised video and plays it only after the press, never autoplaying', () => {
    const { container } = render(<LazyVideo src={video} title="Match highlights" />);
    fireEvent.click(screen.getByRole('button', { name: /Play video/ }));
    const element = container.querySelector('video');
    expect(element?.getAttribute('src')).toBe('https://res.cloudinary.com/demo-cloud/video/upload/f_auto:video,q_auto,c_limit,w_1280/v1/bookmybox/production/boundarybox/videos/match');
    expect(element?.hasAttribute('autoplay')).toBe(false);
    expect(element?.hasAttribute('controls')).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toBeTruthy();
    fireEvent.playing(element as HTMLVideoElement);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('falls back to the stored file when the derived video cannot be played, and only then reports a failure', () => {
    const { container } = render(<LazyVideo src={video} title="Match highlights" />);
    fireEvent.click(screen.getByRole('button', { name: /Play video/ }));
    fireEvent.error(container.querySelector('video') as HTMLVideoElement);
    // First failure: the stored file is tried, no error yet.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.querySelector('video')?.getAttribute('src')).toBe(video);
    fireEvent.error(container.querySelector('video') as HTMLVideoElement);
    expect(screen.getByRole('alert').textContent).toContain('could not be played');
  });

  it('reports a playback failure and lets the visitor try again, keeping the poster', () => {
    const { container } = render(<LazyVideo src={video} title="Match highlights" />);
    fireEvent.click(screen.getByRole('button', { name: /Play video/ }));
    fireEvent.error(container.querySelector('video') as HTMLVideoElement);
    fireEvent.error(container.querySelector('video') as HTMLVideoElement);
    expect(screen.getByRole('alert').textContent).toContain('could not be played');
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('img')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    // The retry starts again from the derived video.
    expect(container.querySelector('video')?.getAttribute('src')).toContain('f_auto:video');
  });

  it('treats a refused play() as a playback failure', async () => {
    play.mockRejectedValue(new Error('NotAllowedError'));
    render(<LazyVideo src={video} title="Match highlights" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Play video/ }));
    });
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('lets only one video stream at a time', () => {
    const { container } = render(
      <>
        <LazyVideo src={video} title="One" />
        <LazyVideo src={video.replace('match', 'other')} title="Two" />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Play video: One' }));
    expect(container.querySelectorAll('video')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Play video: Two' }));
    const videos = container.querySelectorAll('video');
    expect(videos).toHaveLength(1);
    expect(videos[0]?.getAttribute('src')).toContain('/other');
    expect(screen.getByRole('button', { name: 'Play video: One' })).toBeTruthy();
  });

  it('plays a video that is not a plain Cloudinary upload as it is, with no poster', () => {
    const { container } = render(<LazyVideo src="https://cdn.example.com/legacy.mp4" title="Old" />);
    expect(container.querySelector('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Play video/ }));
    expect(container.querySelector('video')?.getAttribute('src')).toBe('https://cdn.example.com/legacy.mp4');
  });

  it('falls back to a plain box if the poster cannot load, keeping the play button', () => {
    const { container } = render(<LazyVideo src={video} title="Match highlights" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('button', { name: /Play video/ })).toBeTruthy();
  });
});
