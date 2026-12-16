import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface CardProps {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export function Card({ title, description, action, className, bodyClassName, children }: CardProps) {
  const hasHeader = Boolean(title || description || action);

  return (
    <section className={cn('min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm', className)}>
      {hasHeader && (
        <header className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 mobile-app:flex-wrap mobile-app:gap-y-3 mobile-app:px-4">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cn('p-5 mobile-app:px-4', bodyClassName)}>{children}</div>
    </section>
  );
}
