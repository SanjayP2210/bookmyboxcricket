import { formatPaise, parseRupeesToPaise, type Paise } from '@bookmyboxcricket/shared';
import { NO_VALUE } from '@/lib/format';

/** Rupees as typed, in paise, or null while the text is not a valid amount. Display only: the form validates. */
export function previewPaise(text: string): Paise | null {
  const trimmed = text.trim().replaceAll(',', '');
  if (trimmed === '') return null;
  try {
    const paise = parseRupeesToPaise(trimmed);
    return paise >= 0 ? paise : null;
  } catch {
    return null;
  }
}

interface BookingPriceSummaryProps {
  pricePaise: Paise | null;
  /** Null when no advance is entered (or it is not valid yet). */
  advancePaise: Paise | null;
  showAdvance: boolean;
}

/** Total, advance and the balance due once the advance is taken. */
export function BookingPriceSummary({ pricePaise, advancePaise, showAdvance }: BookingPriceSummaryProps) {
  const advance = advancePaise ?? 0;
  const due = pricePaise === null ? null : Math.max(0, pricePaise - advance);
  const items = [
    { label: 'Total', value: pricePaise === null ? NO_VALUE : formatPaise(pricePaise), strong: true },
    ...(showAdvance ? [{ label: 'Advance', value: advancePaise === null ? NO_VALUE : formatPaise(advancePaise), strong: false }] : []),
    { label: 'Due', value: due === null ? NO_VALUE : formatPaise(due), strong: true },
  ];
  return (
    <dl className="divide-slate-200 rounded-lg max-sm:space-y-1 max-sm:px-3 sm:grid sm:grid-flow-col sm:divide-x bg-slate-50 py-2 ring-1 ring-slate-200 ring-inset" aria-label="Price summary">
      {items.map((item) => (
        <div key={item.label} className="min-w-0 max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3 sm:px-2 sm:text-center">
          <dt className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{item.label}</dt>
          <dd className={item.strong ? 'text-sm font-semibold wrap-anywhere text-slate-900 tabular-nums' : 'text-sm wrap-anywhere text-slate-700 tabular-nums'}>
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
