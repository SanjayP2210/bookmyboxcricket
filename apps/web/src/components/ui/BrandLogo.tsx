import { cn } from '@/lib/cn';

const ASSETS = {
  full: { src: '/brand/logo-full.png', width: 980, height: 261, alt: 'BookMyBox logo' },
  icon: { src: '/brand/favicon.png', width: 192, height: 192, alt: 'BookMyBox icon' },
} as const;

interface BrandLogoProps {
  /** `full`: the horizontal logo. `icon`: the square mark, for places too narrow for the full logo. */
  variant?: keyof typeof ASSETS;
  /** Set the height (e.g. `h-12`); the width follows the artwork. */
  className?: string;
}

/** The official logo. Its dark navy lettering needs a white or very light background. */
export function BrandLogo({ variant = 'full', className }: BrandLogoProps) {
  return <img {...ASSETS[variant]} className={cn('w-auto shrink-0', className)} />;
}
