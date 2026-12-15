import { Info } from 'lucide-react';

/**
 * States plainly which parts of the business app are live. Remove once the business data features ship.
 */
export function PreviewNotice() {
  return (
    <div role="note" className="border-b border-amber-200 bg-amber-50 px-4 py-2 sm:px-6 lg:px-8">
      <p className="mx-auto flex max-w-7xl items-start gap-2 text-xs text-amber-900 sm:items-center sm:text-sm">
        <Info className="mt-0.5 size-4 shrink-0 sm:mt-0" aria-hidden="true" />
        <span>
          <strong className="font-semibold">Preview.</strong> Facilities, customers, bookings, payments and
          booking imports are live. Reports are not yet.
        </span>
      </p>
    </div>
  );
}
