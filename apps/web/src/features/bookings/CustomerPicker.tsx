import { formatMobileNumber, hasPermission, normalizeMobileNumber, type CustomerDto } from '@bookmyboxcricket/shared';
import { UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SearchInput } from '@/components/ui/SearchInput';
import { Spinner } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { CustomerFormDialog, type NewCustomerDefaults } from '@/features/customers/CustomerFormDialog';
import { useCustomers } from '@/features/customers/use-customers';
import { getErrorMessage } from '@/lib/api-client';

export type PickedCustomer = Pick<CustomerDto, 'id' | 'name' | 'mobile'>;

const SEARCH_DEBOUNCE_MS = 250;
const RESULT_LIMIT = 8;

interface CustomerPickerProps {
  value: PickedCustomer | null;
  onChange: (customer: PickedCustomer | null) => void;
  error?: string | undefined;
}

/** Finds an active customer by name or mobile, or adds one on the spot (customers.create). */
export function CustomerPicker({ value, onChange, error }: CustomerPickerProps) {
  const { data: session } = useSession();
  const canAdd = session ? hasPermission(session.user.permissions, 'customers.create') : false;
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(text.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  const customers = useCustomers({
    page: 1,
    pageSize: RESULT_LIMIT,
    status: 'active',
    sortBy: 'name',
    sortOrder: 'asc',
    search: search || undefined,
  });

  // Start a new customer from what was typed: a number goes to mobile, anything else to the name.
  const defaults: NewCustomerDefaults = normalizeMobileNumber(text) ? { mobile: text.trim() } : { name: text.trim() };

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold wrap-anywhere text-slate-900">{value.name}</p>
          <p className="text-xs text-slate-500">{value.mobile ? formatMobileNumber(value.mobile) : 'No mobile number'}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
          Change
        </Button>
      </div>
    );
  }

  const results = customers.data?.items ?? [];
  const typing = text.trim() !== '';
  return (
    <div className="@container">
      <div className="flex flex-col gap-2 @md:flex-row">
        <SearchInput
          label="Find a customer"
          placeholder="Search by name or mobile"
          className="sm:max-w-none"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={Boolean(error)}
        />
        {canAdd && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <UserPlus className="size-4" aria-hidden="true" />
            New customer
          </Button>
        )}
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}

      <div className={typing ? 'mt-2 rounded-lg border border-slate-200' : 'sr-only'} aria-live="polite">
        {!typing ? (
          <p>Type a name or mobile number to find a customer.</p>
        ) : search !== text.trim() || customers.isPending ? (
          <div className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500">
            <Spinner className="size-4" /> Searching…
          </div>
        ) : customers.isError ? (
          <p className="px-4 py-3 text-sm text-red-600">{getErrorMessage(customers.error)}</p>
        ) : results.length === 0 ? (
          <p className="px-4 py-3 text-sm text-slate-500">
            {search ? 'No active customer matches.' : 'No customers yet.'}
            {canAdd ? ' Add them as a new customer.' : ''}
          </p>
        ) : (
          <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
            {results.map((customer) => (
              <li key={customer.id}>
                <button
                  type="button"
                  onClick={() => onChange({ id: customer.id, name: customer.name, mobile: customer.mobile })}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left max-lg:min-h-11 hover:bg-emerald-50 focus-visible:bg-emerald-50 focus-visible:outline-none"
                >
                  <span className="min-w-0 text-sm font-medium wrap-anywhere text-slate-900">{customer.name}</span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {customer.mobile ? formatMobileNumber(customer.mobile) : 'No mobile'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <CustomerFormDialog
        open={adding}
        customer={null}
        defaults={defaults}
        onClose={() => setAdding(false)}
        onSaved={(customer) => onChange({ id: customer.id, name: customer.name, mobile: customer.mobile })}
      />
    </div>
  );
}
