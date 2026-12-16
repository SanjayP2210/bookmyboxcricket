import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * A record's actions. Phones show two to a row, and a label too long for half the screen gets a row of its own; from
 * tablets up they stay side by side and wrap when they must.
 */
export function ActionGroup({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 empty:hidden max-sm:w-full max-sm:*:grow max-sm:*:basis-[calc(50%-0.25rem)] max-sm:*:whitespace-nowrap',
        className,
      )}
    >
      {children}
    </div>
  );
}
