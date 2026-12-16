import { formatMobileNumber, type CustomerDto } from '@bookmyboxcricket/shared';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { formatDate, getInitials } from '@/lib/format';
import { CustomerStatusBadge } from './CustomerStatusBadge';

/** A customer in the mobile list. The whole card opens the customer. */
export function CustomerCard({ customer }: { customer: CustomerDto }) {
  return (
    <Link
      to={`/customers/${customer.id}`}
      className="flex h-full items-center gap-3 rounded-xl p-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
    >
      <span
        className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-800"
        aria-hidden="true"
      >
        {getInitials(customer.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium wrap-anywhere text-slate-900">{customer.name}</span>
        <span className="block text-sm text-slate-500 tabular-nums">
          {customer.mobile ? formatMobileNumber(customer.mobile) : 'No mobile number'}
        </span>
        {customer.email && <span className="block text-sm wrap-anywhere text-slate-500">{customer.email}</span>}
        <span className="block text-xs text-slate-500">Added {formatDate(customer.createdAt)}</span>
      </span>
      {customer.status === 'archived' && <CustomerStatusBadge status={customer.status} />}
      <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
    </Link>
  );
}
