import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** On phones and tablets: one row with the title and a single action, without the description. */
  compactOnMobile?: boolean;
}

export function PageHeader({ title, description, actions, compactOnMobile = false }: PageHeaderProps) {
  return (
    <div
      className={cn(
        'mb-6 flex flex-col gap-4 mobile-app:mb-4 sm:flex-row sm:items-end sm:justify-between',
        compactOnMobile && 'mobile-app:flex-row mobile-app:items-center mobile-app:justify-between',
      )}
    >
      <div className="min-w-0 wrap-anywhere">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 mobile-app:text-xl">{title}</h1>
        {description && <p className={cn('mt-1 text-sm text-slate-500', compactOnMobile && 'mobile-app:hidden')}>{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
