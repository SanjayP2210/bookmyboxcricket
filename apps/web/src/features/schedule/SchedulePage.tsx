import { ChevronLeft, ChevronRight, LandPlot } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function SchedulePage() {
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const isToday = selectedDate.getTime() === startOfDay(new Date()).getTime();

  return (
    <>
      <PageHeader title="Daily Schedule" description="Slot-by-slot view of every facility for a selected day." />

      <Card
        title={dateFormatter.format(selectedDate)}
        action={
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Previous day"
              onClick={() => setSelectedDate((date) => addDays(date, -1))}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={isToday}
              onClick={() => setSelectedDate(startOfDay(new Date()))}
            >
              Today
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Next day"
              onClick={() => setSelectedDate((date) => addDays(date, 1))}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        }
      >
        <EmptyState
          icon={LandPlot}
          title="No facilities to schedule"
          description="Add facilities and their operating hours to see bookable slots for each day."
          action={
            <Link to="/facilities" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
              Go to facilities →
            </Link>
          }
        />
      </Card>
    </>
  );
}
