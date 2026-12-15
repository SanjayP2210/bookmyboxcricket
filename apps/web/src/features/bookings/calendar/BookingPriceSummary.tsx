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
    <dl className="grid grid-flow-col divide-x divide-slate-200 rounded-lg bg-slate-50 py-2 ring-1 ring-slate-200 ring-inset" aria-label="Price summary">
      {items.map((item) => (
        <div key={item.label} className="min-w-0 px-3 text-center">
          <dt className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{item.label}</dt>
          <dd className={item.strong ? 'truncate text-sm font-semibold text-slate-900 tabular-nums' : 'truncate text-sm text-slate-700 tabular-nums'}>
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
