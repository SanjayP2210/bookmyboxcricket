import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface StatCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  hint?: string;
}

/** KPI tile. Pass "—" as the value when no data exists yet; never show fabricated numbers. */
export function StatCard({ label, value, icon: Icon, hint }: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2 sm:items-center sm:gap-3">
        <p className="min-h-10 text-sm font-medium text-slate-500 sm:min-h-0">{label}</p>
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 max-[22rem]:hidden sm:size-9">
          <Icon className="size-4.5" aria-hidden="true" />
        </div>
      </div>
      {/* On phones a value never breaks: `StatGrid` gives a card that needs it the whole row. */}
      <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums max-sm:whitespace-nowrap sm:wrap-anywhere mobile-app:text-lg">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/**
 * Stat tiles: two to a row on phones, unless a value is too long for half the screen; then that tile takes a full row.
 * `className` sets the gap and columns of larger screens, e.g. `sm:gap-4 xl:grid-cols-4`.
 */
export function StatGrid({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('gap-3 max-sm:flex max-sm:flex-wrap max-sm:*:grow max-sm:*:basis-[calc(50%-0.375rem)] sm:grid sm:grid-cols-2', className)}>
      {children}
    </div>
  );
}
