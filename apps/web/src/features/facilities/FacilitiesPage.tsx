import { LandPlot, Plus } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { UnavailableAction } from '@/components/ui/UnavailableAction';

export function FacilitiesPage() {
  return (
    <>
      <PageHeader
        title="Facilities"
        description="Grounds and boxes you operate, each with its own operating hours and pricing."
        actions={
          <UnavailableAction label="Add facility" icon={Plus} reason="Facility management is coming soon" />
        }
      />
      <Card>
        <EmptyState
          icon={LandPlot}
          title="No facilities yet"
          description="Add your first box cricket ground to start accepting bookings."
        />
      </Card>
    </>
  );
}
