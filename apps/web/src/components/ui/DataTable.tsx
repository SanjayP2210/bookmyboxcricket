import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useHorizontalOverflow } from '@/lib/hooks/use-horizontal-overflow';
import { ErrorState } from './ErrorState';
import { PageLoader } from './Spinner';

export interface DataTableColumn<TRow> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: TRow) => ReactNode;
}

interface DataTableProps<TRow> {
  /** Accessible name of the table and its scroll region, e.g. "Bookings". */
  label: string;
  columns: DataTableColumn<TRow>[];
  rows: TRow[];
  getRowId: (row: TRow) => string;
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  emptyState: ReactNode;
}

/** Table with built-in loading, error and empty states, and a visible cue when columns overflow. */
export function DataTable<TRow>({
  label,
  columns,
  rows,
  getRowId,
  isLoading = false,
  error = null,
  onRetry,
  emptyState,
}: DataTableProps<TRow>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const overflow = useHorizontalOverflow(scrollRef);
  const isScrollable = overflow.start || overflow.end;

  let body: ReactNode = null;
  if (isLoading) body = <PageLoader />;
  else if (error) body = <ErrorState message={error.message} {...(onRetry ? { onRetry } : {})} />;
  else if (rows.length === 0) body = emptyState;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="relative">
        <div
          ref={scrollRef}
          role="region"
          aria-label={label}
          // Focusable only when it scrolls, so keyboard users can scroll it with arrow keys.
          tabIndex={isScrollable ? 0 : undefined}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600"
        >
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <caption className="sr-only">{label}</caption>
            <thead className="bg-slate-50">
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={cn(
                      'px-4 py-3 text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase',
                      column.align === 'right' ? 'text-right' : 'text-left',
                    )}
                  >
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            {body === null && (
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={getRowId(row)} className="hover:bg-slate-50">
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          'px-4 py-3 whitespace-nowrap text-slate-700',
                          column.align === 'right' && 'text-right tabular-nums',
                        )}
                      >
                        {column.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>

        {/* Edge fades show which side has hidden columns. */}
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-y-0 left-0 w-8 bg-linear-to-r from-slate-900/10 to-transparent transition-opacity',
            overflow.start ? 'opacity-100' : 'opacity-0',
          )}
        />
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-y-0 right-0 w-8 bg-linear-to-l from-slate-900/10 to-transparent transition-opacity',
            overflow.end ? 'opacity-100' : 'opacity-0',
          )}
        />
      </div>

      {isScrollable && (
        <p className="border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs text-slate-500" aria-hidden="true">
          Scroll sideways to see all {columns.length} columns →
        </p>
      )}

      {body}
    </div>
  );
}
