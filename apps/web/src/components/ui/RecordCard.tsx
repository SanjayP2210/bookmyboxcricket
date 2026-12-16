import type { ReactNode } from 'react';

export interface RecordField {
  label: string;
  value: ReactNode;
}

interface RecordCardProps {
  title: ReactNode;
  /** The record's main figure or status, kept whole at the end of the title row. */
  aside?: ReactNode;
  /** A short line under the title, for records with little else to say. */
  note?: ReactNode;
  /** The record's other values, each with its label. Leave one out with `false` or `null`. */
  fields?: ReadonlyArray<RecordField | false | null>;
  /** Buttons and links, in a row that wraps. */
  actions?: ReactNode;
}

/**
 * A table row as a card, for `DataTable`'s `renderCard`. Every column of the table belongs here: long values wrap, so
 * nothing is cut off and nothing needs sideways scrolling.
 */
export function RecordCard({ title, aside, note, fields = [], actions }: RecordCardProps) {
  const shown = fields.filter((field) => field !== false && field !== null);
  return (
    <div className="flex h-full flex-col p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 font-medium wrap-anywhere text-slate-900">{title}</div>
        {aside && <div className="max-w-3/5 shrink-0 text-right">{aside}</div>}
      </div>
      {note && <div className="mt-1 wrap-anywhere text-slate-500">{note}</div>}
      {shown.length > 0 && (
        <dl className="mt-3 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
          {shown.map(({ label, value }) => (
            <div key={label} className="contents">
              <dt className="text-slate-500">{label}</dt>
              <dd className="wrap-anywhere text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {actions && <div className="mt-auto pt-3"><div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 *:grow">{actions}</div></div>}
    </div>
  );
}
