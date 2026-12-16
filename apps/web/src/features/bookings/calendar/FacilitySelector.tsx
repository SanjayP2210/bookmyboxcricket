import { cn } from '@/lib/cn';

interface FacilitySelectorProps {
  facilities: readonly { id: string; name: string }[];
  value: string;
  onChange: (facilityId: string) => void;
}

/** The business's active facilities as segmented buttons; wraps for any number of them. */
export function FacilitySelector({ facilities, value, onChange }: FacilitySelectorProps) {
  return (
    <div role="group" aria-label="Facility" className="flex flex-wrap gap-1.5">
      {facilities.map((facility) => {
        const selected = facility.id === value;
        return (
          <button
            key={facility.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(facility.id)}
            className={cn(
              'min-h-9 max-w-full rounded-lg px-4 wrap-anywhere max-lg:min-h-11 max-lg:py-1.5 max-lg:text-left lg:h-9 lg:truncate text-sm font-medium transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600',
              selected
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 ring-inset hover:bg-emerald-50 hover:text-emerald-700',
            )}
          >
            {facility.name}
          </button>
        );
      })}
    </div>
  );
}
