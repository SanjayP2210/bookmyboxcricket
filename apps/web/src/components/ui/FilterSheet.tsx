import { SlidersHorizontal } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

interface FilterSheetProps {
  /** How many filters are set, shown on the button. */
  activeCount: number;
  onClear: () => void;
  /** The filter fields. They apply as soon as they change. */
  children: ReactNode;
}

/** A "Filters" button that opens the list's filters in a dialog, for screens too narrow to show them all. */
export function FilterSheet({ activeCount, onClear, children }: FilterSheetProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={activeCount > 0 ? `Filters, ${activeCount} active` : 'Filters'}
      >
        <SlidersHorizontal className="size-4" aria-hidden="true" />
        Filters
        {activeCount > 0 && (
          <span className="grid size-5 place-items-center rounded-full bg-brand-navy text-xs text-white tabular-nums" aria-hidden="true">
            {activeCount}
          </span>
        )}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Filters"
        footer={
          <>
            <Button variant="secondary" onClick={onClear} disabled={activeCount === 0}>
              Clear filters
            </Button>
            <Button onClick={() => setOpen(false)}>Show results</Button>
          </>
        }
      >
        <div className="space-y-4">{children}</div>
      </Dialog>
    </>
  );
}

/** A filter with a visible label. The control inside keeps its own accessible name. */
export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-slate-700" aria-hidden="true">
        {label}
      </p>
      {children}
    </div>
  );
}
