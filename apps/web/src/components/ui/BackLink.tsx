import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';

/** The link above a page's title to the list it belongs to. */
export function BackLink({ to, children, className = 'mb-4' }: { to: string; children: string; className?: string }) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 max-lg:-mt-3 max-lg:mb-1 max-lg:min-h-11',
        className,
      )}
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {children}
    </Link>
  );
}
