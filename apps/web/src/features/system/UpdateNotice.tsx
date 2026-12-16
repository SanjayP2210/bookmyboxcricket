import { useIsMutating } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { Button } from '@/components/ui/Button';
import { useAppUpdate } from '@/lib/app-update';
import { cn } from '@/lib/cn';

/** Pages that are one long form (a new booking, user or business, an import): the notice waits until they are left. */
const ENTRY_PAGE = /\/(new|import)\/?$/;

/** Offers a new version of the app. Nothing reloads until the user chooses to, and never while a change is being sent. */
export function UpdateNotice({ className }: { className?: string }) {
  const { state, apply } = useAppUpdate();
  const { pathname } = useLocation();
  const isSaving = useIsMutating() > 0;
  const [refreshing, setRefreshing] = useState(false);
  if (state === 'none' || ENTRY_PAGE.test(pathname)) return null;

  return (
    <div role="status" className={cn('border-b border-emerald-200 bg-emerald-50 px-4 py-2 sm:px-6 lg:px-8', className)}>
      <div className="mx-auto flex max-w-7xl items-center gap-3">
        <RefreshCw className="size-5 shrink-0 text-emerald-700" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm text-emerald-900">
          <strong className="font-semibold">
            {state === 'available' ? 'A new version of BookMyBox is ready.' : 'BookMyBox was updated in another tab.'}
          </strong>{' '}
          Refresh when you are done: anything typed but not saved is lost.
        </p>
        <Button
          size="sm"
          disabled={isSaving || refreshing}
          onClick={() => {
            setRefreshing(true);
            apply();
          }}
        >
          {isSaving ? 'Saving…' : refreshing ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
    </div>
  );
}
