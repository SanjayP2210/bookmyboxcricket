import { WifiOff } from 'lucide-react';
import { useState } from 'react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { checkConnection, useIsOnline } from '@/lib/connection';

/** Asks the server again, and says so when it still cannot be reached. */
function useConnectionCheck() {
  const [status, setStatus] = useState<'idle' | 'checking' | 'failed'>('idle');
  const check = async () => {
    setStatus('checking');
    setStatus((await checkConnection()) ? 'idle' : 'failed');
  };
  return { status, check: () => void check() };
}

const STILL_OFFLINE = 'Still offline. Check your Wi-Fi or mobile data.';

/** A bar shown while the device is offline. What is loaded stays readable; nothing can be saved. */
export function ConnectionNotice({ className }: { className?: string }) {
  const online = useIsOnline();
  const { status, check } = useConnectionCheck();
  if (online) return null;
  return (
    <div role="status" className={cn('bg-slate-800 px-4 py-2 text-white sm:px-6 lg:px-8', className)}>
      <div className="mx-auto flex max-w-7xl items-center gap-3">
        <WifiOff className="size-5 shrink-0 text-amber-300" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm">
          <strong className="font-semibold">You are offline.</strong>{' '}
          {status === 'failed'
            ? STILL_OFFLINE
            : 'What you see may be out of date, and nothing can be saved until you reconnect.'}
        </p>
        <Button variant="secondary" size="sm" onClick={check} disabled={status === 'checking'}>
          {status === 'checking' ? 'Checking…' : 'Try again'}
        </Button>
      </div>
    </div>
  );
}

/** Shown when the app is opened offline: who is signed in can only be learned from the server. */
export function OfflineScreen() {
  const { status, check } = useConnectionCheck();
  return (
    <main className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
      <BrandLogo className="mb-8 h-16" />
      <WifiOff className="size-10 text-slate-400" aria-hidden="true" />
      <h1 className="mt-4 text-lg font-semibold text-slate-900">You are offline</h1>
      <p className="mt-2 text-sm text-slate-600">
        BookMyBox needs a connection to show your bookings, customers and payments. They are not stored on this device.
      </p>
      <Button className="mt-6" onClick={check} disabled={status === 'checking'}>
        {status === 'checking' ? 'Checking…' : 'Try again'}
      </Button>
      <p role="status" className="mt-3 min-h-5 text-sm text-slate-600">
        {status === 'failed' && STILL_OFFLINE}
      </p>
    </main>
  );
}
