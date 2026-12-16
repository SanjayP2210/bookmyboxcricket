import { LoaderCircle, WifiOff } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useIsOnline } from '@/lib/connection';

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn('size-5 animate-spin text-emerald-600', className)} aria-hidden="true" />;
}

/** Shown while something loads. Offline nothing can, so it says that instead of spinning without end. */
export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  const online = useIsOnline();
  return (
    <div role="status" className="flex min-h-64 items-center justify-center gap-3 text-sm text-slate-500">
      {online ? (
        <>
          <Spinner />
          {label}
        </>
      ) : (
        <>
          <WifiOff className="size-5 shrink-0 text-slate-400" aria-hidden="true" />
          You are offline. This will load once you reconnect.
        </>
      )}
    </div>
  );
}
