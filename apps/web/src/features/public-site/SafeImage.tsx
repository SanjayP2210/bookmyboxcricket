import { responsiveImage, type ImageProfileName } from '@bookmyboxcricket/shared';
import { ImageOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  /** Shown if the image cannot load. Defaults to a quiet placeholder. */
  fallback?: ReactNode;
  eager?: boolean;
  /** The widest this image is shown, in CSS pixels. Cloudinary images are then delivered resized and compressed. */
  maxWidth?: number;
  /** Overrides the delivery profile that `maxWidth` would pick (thumbnail, card, content or hero). */
  profile?: ImageProfileName;
  /** Overrides the default `sizes` (the image's slot is `maxWidth` wide, or the viewport when narrower). */
  sizes?: string;
}

type Attempt = 'optimized' | 'original' | 'failed';

/**
 * An image that degrades gracefully: lazy by default, delivered through the shared Cloudinary profiles (a `srcset` of a
 * few fixed widths, automatic format and quality, never enlarged) when it is a Cloudinary upload, and a placeholder
 * instead of a broken-image icon. An image that already carries a transformation, or is not a Cloudinary upload, is used
 * as it is. If the optimised version fails, the original is tried before giving up.
 */
export function SafeImage({ src, alt, className, fallback, eager = false, maxWidth, profile, sizes }: SafeImageProps) {
  const delivery = maxWidth ? responsiveImage(src, maxWidth, profile) : null;
  const optimized = delivery?.srcSet ? delivery : null;
  const [attempt, setAttempt] = useState<Attempt>(optimized ? 'optimized' : 'original');
  if (attempt === 'failed') {
    return (
      <div role="img" aria-label={alt || 'Image unavailable'} className={cn('flex items-center justify-center bg-(color:--site-surface) text-(color:--site-muted)', className)}>
        {fallback ?? <ImageOff className="size-6" aria-hidden="true" />}
      </div>
    );
  }
  const useOptimized = attempt === 'optimized' && optimized;
  return (
    <img
      src={useOptimized ? optimized.src : src}
      srcSet={useOptimized ? (optimized.srcSet ?? undefined) : undefined}
      sizes={useOptimized ? (sizes ?? optimized.sizes ?? undefined) : undefined}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager && maxWidth !== undefined && maxWidth > 640 ? 'high' : undefined}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setAttempt(attempt === 'optimized' ? 'original' : 'failed')}
      className={className}
    />
  );
}
