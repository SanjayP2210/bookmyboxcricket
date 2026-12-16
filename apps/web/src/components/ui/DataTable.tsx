import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useIsDesktop } from '@/lib/hooks/use-media-query';
import { useHorizontalOverflow } from '@/lib/hooks/use-horizontal-overflow';
import { ErrorState } from './ErrorState';
import { Select } from './Input';
import { PageLoader } from './Spinner';

export interface DataTableColumn<TRow> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: TRow) => ReactNode;
  /** Sortable by `key`. The first click sorts in `defaultDirection` (ascending unless set). */
  sortable?: boolean;
  defaultDirection?: SortDirection;
  /** Names for the sort menu of the card layout, e.g. "Newest first". Needed for sortable columns of tables with cards. */
  sortLabels?: Record<SortDirection, string>;
  /** Keep the column pinned to the right edge while the table scrolls sideways (e.g. row actions). */
  pinned?: boolean;
}

const PINNED_CLASSES = 'sticky right-0 z-10 shadow-[-8px_0_8px_-8px_rgb(15_23_42/0.15)]';

export type SortDirection = 'asc' | 'desc';

export interface DataTableSort {
  key: string;
  direction: SortDirection;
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
  sort?: DataTableSort;
  onSortChange?: (sort: DataTableSort) => void;
  /** Draws a row as a card. When given, phones and tablets show a list of cards instead of the table. */
  renderCard?: (row: TRow) => ReactNode;
  /** The rows still belong to the previous filters or page. Cards are dimmed until the new ones arrive. */
  isUpdating?: boolean;
  /** The row to point out for a while, e.g. a record just created. It is scrolled into view when it appears. */
  highlightRowId?: string | null;
}

const SORT_DIRECTIONS = ['asc', 'desc'] as const;

/** Brings a highlighted row into view as it appears. A stable function, so it runs once per row, not on every render. */
function scrollIntoViewOnce(node: HTMLElement | null): void {
  // Not every environment can scroll (jsdom cannot).
  if (node && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' });
}

/** Sorting for the card layout, which has no column headers to press. */
function SortMenu<TRow>({
  columns,
  sort,
  onSortChange,
}: {
  columns: DataTableColumn<TRow>[];
  sort: DataTableSort;
  onSortChange: (sort: DataTableSort) => void;
}) {
  const options = columns.flatMap(({ key, sortable, sortLabels }) =>
    sortable && sortLabels ? SORT_DIRECTIONS.map((direction) => ({ key, direction, label: sortLabels[direction] })) : [],
  );
  if (options.length === 0) return null;
  const valueOf = ({ key, direction }: DataTableSort) => `${key}:${direction}`;
  return (
    <div className="mb-3">
      <Select
        aria-label="Sort by"
        value={valueOf(sort)}
        onChange={(event) => {
          const option = options.find((candidate) => valueOf(candidate) === event.target.value);
          if (option) onSortChange({ key: option.key, direction: option.direction });
        }}
      >
        {options.map((option) => (
          <option key={valueOf(option)} value={valueOf(option)}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );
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
  sort,
  onSortChange,
  renderCard,
  isUpdating = false,
  highlightRowId = null,
}: DataTableProps<TRow>) {
  const isDesktop = useIsDesktop();
  const scrollRef = useRef<HTMLDivElement>(null);
  const overflow = useHorizontalOverflow(scrollRef);
  const isScrollable = overflow.start || overflow.end;

  let body: ReactNode = null;
  if (isLoading) body = <PageLoader />;
  else if (error) body = <ErrorState message={error.message} {...(onRetry ? { onRetry } : {})} />;
  else if (rows.length === 0) body = emptyState;

  if (renderCard && !isDesktop) {
    return (
      <div>
        {sort && onSortChange && rows.length > 1 && <SortMenu columns={columns} sort={sort} onSortChange={onSortChange} />}
        {body ? (
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">{body}</div>
        ) : (
          <ul
            aria-label={label}
            aria-busy={isUpdating}
            className={cn('grid gap-3 transition-opacity md:grid-cols-2', isUpdating && 'opacity-50')}
          >
            {rows.map((row) => {
              const highlighted = getRowId(row) === highlightRowId;
              return (
                <li
                  key={getRowId(row)}
                  ref={highlighted ? scrollIntoViewOnce : undefined}
                  data-highlighted={highlighted || undefined}
                  className={cn(
                    'min-w-0 rounded-xl border shadow-sm transition-colors',
                    highlighted ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/30' : 'border-slate-200 bg-white',
                  )}
                >
                  {renderCard(row)}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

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
                {columns.map((column) => {
                  const active = sort?.key === column.key;
                  const canSort = Boolean(column.sortable && onSortChange);
                  const SortIcon = active ? (sort?.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={active ? (sort?.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                      className={cn(
                        'px-4 py-3 text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase',
                        column.align === 'right' ? 'text-right' : 'text-left',
                        column.pinned && `${PINNED_CLASSES} bg-slate-50`,
                      )}
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSortChange?.({
                              key: column.key,
                              direction: active
                                ? sort?.direction === 'asc'
                                  ? 'desc'
                                  : 'asc'
                                : (column.defaultDirection ?? 'asc'),
                            })
                          }
                          className={cn(
                            'inline-flex items-center gap-1 rounded uppercase hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-600',
                            active && 'text-slate-900',
                          )}
                        >
                          {column.header}
                          <SortIcon className={cn('size-3.5', !active && 'text-slate-300')} aria-hidden="true" />
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            {body === null && (
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const highlighted = getRowId(row) === highlightRowId;
                  return (
                    <tr
                      key={getRowId(row)}
                      ref={highlighted ? scrollIntoViewOnce : undefined}
                      data-highlighted={highlighted || undefined}
                      className={cn('group transition-colors', highlighted ? 'bg-emerald-50' : 'hover:bg-slate-50')}
                    >
                      {columns.map((column) => (
                        <td
                          key={column.key}
                          className={cn(
                            'px-4 py-3 whitespace-nowrap text-slate-700',
                            column.align === 'right' && 'text-right tabular-nums',
                            column.pinned && PINNED_CLASSES,
                            column.pinned && (highlighted ? 'bg-emerald-50' : 'bg-white group-hover:bg-slate-50'),
                          )}
                        >
                          {column.render(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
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
