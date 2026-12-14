import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

type AlertTone = 'error' | 'success' | 'warning' | 'info';

const tones: Record<AlertTone, { classes: string; icon: LucideIcon }> = {
  error: { classes: 'bg-red-50 text-red-800 ring-red-600/20', icon: CircleAlert },
  success: { classes: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20', icon: CircleCheck },
  warning: { classes: 'bg-amber-50 text-amber-900 ring-amber-600/20', icon: TriangleAlert },
  info: { classes: 'bg-sky-50 text-sky-800 ring-sky-600/20', icon: Info },
};

interface AlertProps {
  tone: AlertTone;
  title?: string;
  children?: ReactNode;
  className?: string;
}

export function Alert({ tone, title, children, className }: AlertProps) {
  const { classes, icon: Icon } = tones[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-lg p-3 text-sm ring-1 ring-inset', classes, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
    </div>
  );
}
