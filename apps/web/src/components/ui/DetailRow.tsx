import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface DetailRowProps {
  label: string;
  /** A short value, such as an amount: stays beside its label on phones. Others go under it, with the full width. */
  inline?: boolean;
  children: ReactNode;
}

/**
 * A label and its value, inside a `<dl>`. Phones stack them, tablets line the values up next to the labels, and
 * desktops put them at either end. Long values wrap.
 */
export function DetailRow({ label, inline = false, children }: DetailRowProps) {
  return (
    <div
      className={cn(
        'sm:max-lg:grid sm:max-lg:grid-cols-[10rem_minmax(0,1fr)] sm:max-lg:gap-4 lg:flex lg:justify-between lg:gap-4',
        inline && 'max-sm:flex max-sm:justify-between max-sm:gap-4',
      )}
    >
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className={cn('min-w-0 font-medium wrap-anywhere text-slate-900 lg:text-right', inline && 'max-sm:text-right')}>{children}</dd>
    </div>
  );
}
