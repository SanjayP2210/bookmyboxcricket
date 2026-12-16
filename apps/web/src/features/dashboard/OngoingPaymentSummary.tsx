import { formatPaise } from '@bookmyboxcricket/shared';
import { cn } from '@/lib/cn';
import type { OngoingPayments } from './ongoing-bookings';

/**
 * The size of the three amounts, by the longest of them, so they stay one line each on a 320px screen and match one
 * another. Up to ₹9,999.00 is full size; the larger the figure, the smaller the type. A figure that still does not fit
 * breaks (never overflows), as a last resort.
 */
function amountSize(amounts: readonly string[]): string {
  const longest = Math.max(...amounts.map((amount) => amount.length));
  if (longest >= 13) return 'text-[11px]';
  if (longest >= 12) return 'text-xs';
  if (longest >= 10) return 'text-sm';
  return 'text-base max-[22rem]:text-sm';
}

/** A figure of the row. Zero is shown like any other amount. */
function Figure({
  label,
  amount,
  size,
  align,
  emphasis,
}: {
  label: string;
  amount: string;
  size: string;
  align: 'left' | 'center' | 'right';
  /** Pending only: amber while money is still owed, green once it is all in. */
  emphasis?: 'owed' | 'clear';
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col justify-between gap-0.5',
        align === 'left' && 'text-left',
        align === 'center' && 'text-center',
        align === 'right' && 'text-right',
      )}
    >
      <dt
        className={cn(
          'text-xs',
          emphasis === 'owed' && 'font-semibold text-amber-800',
          emphasis === 'clear' && 'font-semibold text-emerald-700',
          !emphasis && 'font-medium text-slate-500',
        )}
      >
        {label}
      </dt>
      <dd
        className={cn(
          'tabular-nums wrap-anywhere',
          size,
          emphasis === 'owed' && 'font-bold text-amber-800',
          emphasis === 'clear' && 'font-bold text-emerald-700',
          !emphasis && 'font-semibold text-slate-900',
        )}
      >
        {amount}
      </dd>
    </div>
  );
}

/** What one booking in play still owes, has paid and costs, side by side: pending, paid, total. */
export function OngoingPaymentSummary({ payments }: { payments: OngoingPayments }) {
  const pending = formatPaise(payments.pendingPaise);
  const paid = formatPaise(payments.paidPaise);
  const total = formatPaise(payments.totalPaise);
  const size = amountSize([pending, paid, total]);
  return (
    <dl className="grid grid-cols-3 gap-2 border-t border-emerald-200 pt-3">
      <Figure label="Pending Amount" amount={pending} size={size} align="left" emphasis={payments.pendingPaise > 0 ? 'owed' : 'clear'} />
      <Figure label="Paid Amount" amount={paid} size={size} align="center" />
      <Figure label="Total Amount" amount={total} size={size} align="right" />
    </dl>
  );
}
