import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Stars for a rating (whole or with a decimal). One image for assistive technology, with the value in words; the
 * individual stars are decoration. Partly filled stars show the fraction.
 */
export function StarRating({ value, className, starClass, size = 'size-5' }: { value: number; className?: string; starClass: string; size?: string }) {
  const rounded = Math.round(value * 10) / 10;
  return (
    <span role="img" aria-label={`${rounded} out of 5 stars`} className={cn('inline-flex items-center gap-0.5', className)}>
      {[1, 2, 3, 4, 5].map((position) => {
        const fill = Math.max(0, Math.min(1, value - (position - 1)));
        return (
          <span key={position} className="relative inline-flex" aria-hidden="true">
            <Star className={cn(size, 'opacity-30', starClass)} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className={cn(size, 'fill-current', starClass)} />
            </span>
          </span>
        );
      })}
    </span>
  );
}
