import { formatMobileNumber, hasPermission, type CustomerDto } from '@bookmyboxcricket/shared';
import { Archive, ArrowLeft, Pencil, RotateCcw, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { CustomerBookings } from '@/features/bookings/CustomerBookings';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { CustomerFormDialog } from './CustomerFormDialog';
import { CustomerStatusBadge } from './CustomerStatusBadge';
import { useCustomer, useUpdateCustomerStatus } from './use-customers';

function BackToCustomers() {
  return (
    <Link to="/customers" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
      <ArrowLeft className="size-4" aria-hidden="true" />
      All customers
    </Link>
  );
}

export function CustomerDetailPage() {
  const { id = '' } = useParams();
  const customer = useCustomer(id);
  const { data: session } = useSession();
  const canManage = session ? hasPermission(session.user.permissions, 'customers.manage') : false;
  const [editing, setEditing] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);

  if (customer.isPending) return <PageLoader />;
  if (customer.isError) {
    const notFound =
      customer.error instanceof ApiClientError && (customer.error.status === 404 || customer.error.status === 400);
    return (
      <>
        <BackToCustomers />
        <Card>
          {notFound ? (
            <EmptyState icon={UserRound} title="Customer not found" description="The link may be wrong." />
          ) : (
            <ErrorState message={getErrorMessage(customer.error)} onRetry={() => void customer.refetch()} />
          )}
        </Card>
      </>
    );
  }

  const data = customer.data;
  const archived = data.status === 'archived';

  return (
    <>
      <BackToCustomers />
      <PageHeader
        title={data.name}
        {...(data.mobile ? { description: formatMobileNumber(data.mobile) } : {})}
        actions={
          <div className="flex items-center gap-2 mobile-app:flex-wrap">
            <CustomerStatusBadge status={data.status} />
            {canManage && (
              <>
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit
                </Button>
                <Button variant="secondary" onClick={() => setChangingStatus(true)}>
                  {archived ? <RotateCcw className="size-4" aria-hidden="true" /> : <Archive className="size-4" aria-hidden="true" />}
                  {archived ? 'Reactivate' : 'Archive'}
                </Button>
              </>
            )}
          </div>
        }
      />
      {archived && (
        <Alert tone="info" className="mb-6" title="This customer is archived.">
          Their details and history are kept, and their mobile number stays reserved for them.
          {canManage ? ' Reactivate them to make them available again.' : ''}
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 mobile-app:min-w-0 lg:col-span-2">
          <Card title="Contact details">
            <dl className="space-y-3 text-sm">
              <DetailRow label="Mobile">{data.mobile ? formatMobileNumber(data.mobile) : NO_VALUE}</DetailRow>
              <DetailRow label="Email">{data.email ?? NO_VALUE}</DetailRow>
              <DetailRow label="Notes">
                <span className="whitespace-pre-line">{data.notes ?? NO_VALUE}</span>
              </DetailRow>
            </dl>
          </Card>
          <Card title="Bookings" bodyClassName="p-0 mobile-app:p-3">
            <CustomerBookings customerId={data.id} />
          </Card>
        </div>
        <Card title="Record">
          <dl className="space-y-3 text-sm">
            <DetailRow label="Added">
              {formatDateTime(data.createdAt)}
              {data.createdBy && <span className="block text-xs text-slate-500">by {data.createdBy.fullName}</span>}
            </DetailRow>
            <DetailRow label="Last updated">
              {formatDateTime(data.updatedAt)}
              {data.updatedBy && <span className="block text-xs text-slate-500">by {data.updatedBy.fullName}</span>}
            </DetailRow>
            {archived && (
              <DetailRow label="Archived">
                {formatDateTime(data.archivedAt)}
                {data.archivedBy && <span className="block text-xs text-slate-500">by {data.archivedBy.fullName}</span>}
              </DetailRow>
            )}
          </dl>
        </Card>
      </div>

      <CustomerFormDialog open={editing} customer={data} onClose={() => setEditing(false)} />
      <CustomerStatusDialog customer={data} open={changingStatus} onClose={() => setChangingStatus(false)} />
    </>
  );
}

function CustomerStatusDialog({ customer, open, onClose }: { customer: CustomerDto; open: boolean; onClose: () => void }) {
  const updateStatus = useUpdateCustomerStatus(customer.id);
  const archiving = customer.status === 'active';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={archiving ? `Archive ${customer.name}?` : `Reactivate ${customer.name}?`}
      description={
        archiving
          ? 'They will be hidden from the customer list by default. Their details and history are kept, and nobody else can be given their mobile number.'
          : 'They will appear in the customer list again.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={updateStatus.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => updateStatus.mutate(archiving ? 'archived' : 'active', { onSuccess: onClose })}
            disabled={updateStatus.isPending}
          >
            {updateStatus.isPending ? 'Saving…' : archiving ? 'Archive customer' : 'Reactivate customer'}
          </Button>
        </>
      }
    >
      {updateStatus.isError && <Alert tone="error">{getErrorMessage(updateStatus.error)}</Alert>}
    </Dialog>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere] text-slate-900">{children}</dd>
    </div>
  );
}
