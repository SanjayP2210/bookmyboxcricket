import { formatPaise, PAYMENT_METHOD_LABELS, type PaymentMethodShare, type Paise } from '@bookmyboxcricket/shared';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

/** One colour per payment method, validated ≥3:1 against white. Order follows PAYMENT_METHODS. */
export const PAYMENT_METHOD_COLORS: Record<PaymentMethodShare['method'], string> = {
  cash: '#059669', // emerald-600
  upi: '#2563eb', // blue-600
  card: '#d97706', // amber-600
  bank_transfer: '#7c3aed', // violet-600
  other: '#64748b', // slate-500
};

interface PaymentMethodDonutProps {
  methods: PaymentMethodShare[];
  totalPaise: Paise;
}

/** Donut of what was collected per method, with the total in the middle and a legend table of the same numbers. */
export function PaymentMethodDonut({ methods, totalPaise }: PaymentMethodDonutProps) {
  const slices = methods.filter((method) => method.amountPaise > 0);
  const summary = slices.map((m) => `${PAYMENT_METHOD_LABELS[m.method]} ${formatPaise(m.amountPaise)}`).join(', ');

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative size-52 shrink-0" role="img" aria-label={`Payments collected by method: ${summary}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="amountPaise" nameKey="method" innerRadius="62%" outerRadius="100%" paddingAngle={slices.length > 1 ? 2 : 0} stroke="none">
              {slices.map((slice) => (
                <Cell key={slice.method} fill={PAYMENT_METHOD_COLORS[slice.method]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value, name) => [formatPaise(Number(value)), PAYMENT_METHOD_LABELS[name as PaymentMethodShare['method']]]}
              contentStyle={{ borderRadius: 8, borderColor: '#e2e8f0', fontSize: 12 }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs text-slate-500">Total collected</span>
          <span className="text-base font-semibold text-slate-900 tabular-nums">{formatPaise(totalPaise, { showDecimals: false })}</span>
        </div>
      </div>

      <table className="w-full table-fixed text-sm">
        <thead className="sr-only">
          <tr>
            <th scope="col">Payment method</th>
            <th scope="col">Collected</th>
            <th scope="col">Share</th>
          </tr>
        </thead>
        <tbody>
          {slices.map((m) => (
            <tr key={m.method} className="border-b border-slate-100">
              <th scope="row" className="w-2/5 truncate py-2 pr-2 text-left font-medium text-slate-700">
                <span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ backgroundColor: PAYMENT_METHOD_COLORS[m.method] }} aria-hidden="true" />
                {PAYMENT_METHOD_LABELS[m.method]}
              </th>
              <td className="py-2 pr-2 text-right text-slate-900 tabular-nums">{formatPaise(m.amountPaise)}</td>
              <td className="w-16 py-2 text-right text-slate-500 tabular-nums">{m.percentage}%</td>
            </tr>
          ))}
          <tr>
            <th scope="row" className="py-2 pr-2 text-left font-semibold text-slate-900">Total</th>
            <td className="py-2 pr-2 text-right font-semibold text-slate-900 tabular-nums">{formatPaise(totalPaise)}</td>
            <td className="w-16 py-2 text-right text-slate-500 tabular-nums">{slices.length > 0 ? '100%' : '—'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
