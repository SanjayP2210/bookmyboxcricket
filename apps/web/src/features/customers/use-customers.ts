import type {
  CreateCustomerInput,
  CustomerDto,
  CustomerStatus,
  ListCustomersQuery,
  UpdateCustomerInput,
} from '@bookmyboxcricket/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestPage, toQueryString } from '@/lib/api-client';

/**
 * Customers of the session's active business. Switching business clears the whole query cache, so these keys need
 * no business ID; the API scopes every request to the session's business.
 */
export const customerKeys = {
  all: ['customers'] as const,
  list: (query: ListCustomersQuery) => ['customers', 'list', query] as const,
  detail: (id: string) => ['customers', 'detail', id] as const,
};

const customerPath = (id: string) => `/customers/${encodeURIComponent(id)}`;

export function useCustomers(query: ListCustomersQuery) {
  return useQuery({
    queryKey: customerKeys.list(query),
    queryFn: ({ signal }) => apiRequestPage<CustomerDto>(`/customers${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useCustomer(id: string) {
  return useQuery({
    queryKey: customerKeys.detail(id),
    queryFn: ({ signal }) => apiRequest<CustomerDto>(customerPath(id), { signal }),
  });
}

/** After any change: store the customer's new state and refresh the lists. */
function useCustomerChanged() {
  const queryClient = useQueryClient();
  return (customer: CustomerDto) => {
    queryClient.setQueryData(customerKeys.detail(customer.id), customer);
    void queryClient.invalidateQueries({ queryKey: ['customers', 'list'] });
  };
}

export function useCreateCustomer() {
  const onChanged = useCustomerChanged();
  return useMutation({
    mutationFn: (input: CreateCustomerInput) => apiRequest<CustomerDto>('/customers', { method: 'POST', body: input }),
    onSuccess: onChanged,
  });
}

export function useUpdateCustomer(id: string) {
  const onChanged = useCustomerChanged();
  return useMutation({
    mutationFn: (input: UpdateCustomerInput) => apiRequest<CustomerDto>(customerPath(id), { method: 'PATCH', body: input }),
    onSuccess: onChanged,
  });
}

export function useUpdateCustomerStatus(id: string) {
  const onChanged = useCustomerChanged();
  return useMutation({
    mutationFn: (status: CustomerStatus) =>
      apiRequest<CustomerDto>(`${customerPath(id)}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: onChanged,
  });
}
