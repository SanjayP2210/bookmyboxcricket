import { DEFAULT_VIDEO_GALLERY_HEADING, DEFAULT_VIDEO_SHOWCASE_HEADING, type PublicWebsiteDto, type PublicWebsiteVideo } from '@bookmyboxcricket/shared';
import { cn } from '@/lib/cn';
import { formatDuration, NO_VALUE } from '@/lib/format';
import { LazyVideo } from './LazyVideo';
import type { VideoStyle } from './video-styles';

interface SectionProps {
  site: PublicWebsiteDto;
  style: VideoStyle;
}

function SectionHeader({ id, title, description, style, kicker }: { id: string; title: string; description: string | null; style: VideoStyle; kicker: string }) {
  const centered = style.align === 'center';
  return (
    <header className={cn('mb-10 flex flex-col gap-3', centered && 'items-center text-center')}>
      {style.kicker && <p className={style.kickerClass}>{kicker}</p>}
      <h2 id={id} className={style.heading}>
        {title}
      </h2>
      {description && <p className={cn('max-w-2xl whitespace-pre-line', style.intro)}>{description}</p>}
    </header>
  );
}

function Caption({ video, style, centered }: { video: PublicWebsiteVideo; style: VideoStyle; centered: boolean }) {
  const duration = formatDuration(video.durationSeconds);
  return (
    <div className={cn('space-y-1 px-4 py-3', centered && 'text-center')}>
      <h3 className="text-base font-semibold wrap-anywhere">{video.title}</h3>
      {video.description && <p className={cn('text-sm whitespace-pre-line', style.intro)}>{video.description}</p>}
      {duration !== NO_VALUE && <p className={cn('text-xs', style.intro)}>{duration}</p>}
    </div>
  );
}

/**
 * The one featured video of the homepage. A large 16:9 poster with a play button; the video file is not requested until
 * the visitor presses play. Drawn only when the business chose a video, so it never shows an empty frame.
 */
export function VideoShowcaseSection({ site, style }: SectionProps) {
  const { heading, description, video } = site.videos.showcase;
  if (!video) return null;
  return (
    <section id="featured-video" aria-labelledby="featured-video-title" className={cn('scroll-mt-24', style.section)}>
      <div className="mx-auto w-full max-w-6xl px-5 @3xl:px-8">
        <SectionHeader id="featured-video-title" title={heading ?? DEFAULT_VIDEO_SHOWCASE_HEADING} description={description} style={style} kicker="Watch" />
        <figure className={cn('mx-auto w-full max-w-4xl', style.frame)}>
          <LazyVideo src={video.url} title={video.title} posterWidth={1280} profile="high-quality" />
          <figcaption>
            <Caption video={video} style={style} centered={style.align === 'center'} />
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

/**
 * The video gallery: every chosen video as a poster card in the business's order, one column on a phone, two on a
 * tablet, three on a wide screen (container queries, so the admin preview shows the real layouts). Each card loads its
 * video only when pressed, and pressing another card stops the first.
 */
export function VideoGallerySection({ site, style }: SectionProps) {
  const { heading, description, items } = site.videos.gallery;
  if (items.length === 0) return null;
  return (
    <section id="videos" aria-labelledby="videos-title" className={cn('scroll-mt-24', style.section)}>
      <div className="mx-auto w-full max-w-6xl px-5 @3xl:px-8">
        <SectionHeader id="videos-title" title={heading ?? DEFAULT_VIDEO_GALLERY_HEADING} description={description} style={style} kicker="Videos" />
        <ul className="grid grid-cols-1 gap-6 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {items.map((video, index) => (
            <li key={`${video.url}-${index}`} className="min-w-0">
              <figure className={cn('h-full', style.frame)}>
                <LazyVideo src={video.url} title={video.title} posterWidth={480} />
                <figcaption>
                  <Caption video={video} style={style} centered={false} />
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
