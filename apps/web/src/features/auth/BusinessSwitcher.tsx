import { ArrowLeftRight } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useSession, useSwitchBusiness } from './use-session';

/** The user's other businesses, each a button that switches to it. Nothing for users with a single business. */
export function BusinessSwitcher() {
  const { data: session } = useSession();
  const switchBusiness = useSwitchBusiness();
  const navigate = useNavigate();
  const otherBusinesses = (session?.businesses ?? []).filter((business) => business.id !== session?.activeBusiness?.id);
  if (otherBusinesses.length === 0) return null;

  return (
    <div className="border-b border-slate-100 py-1">
      <p className="px-3 pt-1.5 pb-1 text-xs font-semibold text-slate-500">Switch business</p>
      {otherBusinesses.map((business) => (
        <button
          key={business.id}
          type="button"
          disabled={switchBusiness.isPending}
          onClick={() =>
            switchBusiness.mutate(
              { businessId: business.id },
              // Pages may show the previous business's records: start again from the dashboard.
              { onSuccess: () => void navigate('/') },
            )
          }
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-60 max-lg:min-h-11"
        >
          <ArrowLeftRight className="size-4.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">{business.name}</span>
        </button>
      ))}
      {switchBusiness.isError && (
        <p role="alert" className="px-3 pb-1 text-xs text-red-600">
          Couldn't switch business. Try again.
        </p>
      )}
    </div>
  );
}
