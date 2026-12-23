import { videoDeliveryUrl, videoPosterUrl, type VideoProfileName } from '@bookmyboxcricket/shared';
import { AlertCircle, Loader2, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

interface LazyVideoProps {
  /** The stored Cloudinary video address. The delivery version and the poster are derived from it. */
  src: string;
  /** Names the video for screen readers and the play button. */
  title: string;
  profile?: VideoProfileName;
  /** Width of the poster still, one of the image widths (a card needs less than a featured video). */
  posterWidth?: number;
  /** The box every video of a gallery shares, so cards are the same shape and nothing shifts. Defaults to 16:9. */
  className?: string;
}

type Phase = 'idle' | 'loading' | 'playing' | 'error';

/** Only one video of a page plays (and streams) at a time: starting one resets the one that was playing. */
let stopActive: (() => void) | null = null;

/**
 * A video that costs nothing until it is chosen. It shows a poster still (a frame taken from the video itself, lazily
 * loaded) with a play button; the video file is not requested at all until the visitor presses play. It never autoplays,
 * only the one the visitor started streams, and the box keeps its shape through loading, playing and failing.
 */
export function LazyVideo({ src, title, profile = 'standard', posterWidth, className }: LazyVideoProps) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [posterFailed, setPosterFailed] = useState(false);
  // The derived video (format and codec chosen for the browser) is tried first; if it cannot be played, the stored file is.
  const [original, setOriginal] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const poster = posterFailed ? null : videoPosterUrl(src, posterWidth ? { width: posterWidth } : {});

  const reset = () => {
    setPhase('idle');
    setOriginal(false);
  };
  const delivery = videoDeliveryUrl(src, profile);
  const source = original ? src : delivery;
  const fail = () => {
    // First failure of a derived video: the stored file, once. A second failure is an error the visitor can retry.
    if (!original && delivery !== src) setOriginal(true);
    else setPhase('error');
  };

  // Take over as the one playing video, and give the place up when this one unmounts or is stopped.
  useEffect(() => {
    if (phase === 'idle') return;
    if (stopActive && stopActive !== reset) stopActive();
    stopActive = reset;
    return () => {
      if (stopActive === reset) stopActive = null;
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'loading') return;
    // Started by the visitor's press, so the browser allows playback with sound.
    video.current?.play().catch(fail);
  }, [phase, original]);

  return (
    <div className={cn('relative aspect-video w-full overflow-hidden bg-(color:--site-surface)', className)}>
      {phase === 'idle' || phase === 'error' ? (
        <>
          {poster && (
            <img
              src={poster}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setPosterFailed(true)}
              className="absolute inset-0 size-full object-cover"
            />
          )}
          {phase === 'error' ? (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 p-4 text-center text-sm text-white">
              <AlertCircle className="size-6" aria-hidden="true" />
              <span>This video could not be played.</span>
              <button
                type="button"
                onClick={() => {
                  setOriginal(false);
                  setPhase('loading');
                }}
                className="rounded-full bg-white px-3 py-1 font-medium text-slate-900"
              >
                Try again
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPhase('loading')}
              aria-label={`Play video: ${title}`}
              className="absolute inset-0 flex items-center justify-center bg-black/20 transition hover:bg-black/30 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow-lg">
                <Play className="size-6 translate-x-0.5" aria-hidden="true" />
              </span>
            </button>
          )}
        </>
      ) : (
        <>
          <video
            ref={video}
            src={source}
            title={title}
            controls
            playsInline
            preload="auto"
            onPlaying={() => setPhase('playing')}
            onError={fail}
            className="absolute inset-0 size-full bg-black object-contain"
          />
          {phase === 'loading' && (
            <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 text-white">
              <Loader2 className="size-8 animate-spin" aria-hidden="true" />
              <span className="sr-only">Loading video</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
