import { ImageOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { optimizedImageUrl } from '@/lib/cloudinary-url';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  /** Shown if the image cannot load. Defaults to a quiet placeholder. */
  fallback?: ReactNode;
  eager?: boolean;
  /** The widest this image is shown, in CSS pixels. Cloudinary images are then delivered resized and compressed. */
  maxWidth?: number;
}

type Attempt = 'optimized' | 'original' | 'failed';

/**
 * An image that degrades gracefully: lazy by default, resized and compressed when it is a Cloudinary upload, and a
 * placeholder instead of a broken-image icon. If the optimised version fails, the original is tried before giving up.
 */
export function SafeImage({ src, alt, className, fallback, eager = false, maxWidth }: SafeImageProps) {
  const optimized = maxWidth ? optimizedImageUrl(src, maxWidth) : src;
  const [attempt, setAttempt] = useState<Attempt>(optimized === src ? 'original' : 'optimized');
  if (attempt === 'failed') {
    return (
      <div role="img" aria-label={alt || 'Image unavailable'} className={cn('flex items-center justify-center bg-(color:--site-surface) text-(color:--site-muted)', className)}>
        {fallback ?? <ImageOff className="size-6" aria-hidden="true" />}
      </div>
    );
  }
  return (
    <img
      src={attempt === 'optimized' ? optimized : src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setAttempt(attempt === 'optimized' ? 'original' : 'failed')}
      className={className}
    />
  );
}
