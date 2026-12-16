import { hasPermission } from '@bookmyboxcricket/shared';
import { Bell, Building, Clock, ShieldCheck, Tags, UserCog, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { PageHeader } from '@/components/ui/PageHeader';
import { useSession } from '@/features/auth/use-session';
import { BookingConfigurationCard } from './BookingConfigurationCard';

interface SettingsSection {
  title: string;
  description: string;
  icon: LucideIcon;
}

// Every business policy below is configured per business. None of it is hardcoded in the app.
const SECTIONS: SettingsSection[] = [
  { title: 'Business profile', description: 'Name, contact details, address and branding.', icon: Building },
  { title: 'Operating hours', description: 'Opening hours and holidays per facility.', icon: Clock },
  { title: 'Booking rules', description: 'Advance booking window, cancellations and rescheduling.', icon: ShieldCheck },
  { title: 'Pricing', description: 'Base rates, peak/off-peak pricing and customer-specific rates.', icon: Tags },
  { title: 'Users & roles', description: 'Staff accounts and what each role can access.', icon: UserCog },
  { title: 'Notifications', description: 'Booking confirmations and payment reminders.', icon: Bell },
];

export function SettingsPage() {
  const { data: session } = useSession();
  const canManage = session ? hasPermission(session.user.permissions, 'settings.manage') : false;
  return (
    <>
      <PageHeader title="Settings" description="Configure how your business operates on BookMyBox." />
      <div className="mb-6">
        <BookingConfigurationCard canManage={canManage} />
      </div>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {SECTIONS.map(({ title, description, icon: Icon }) => (
          <div key={title} className="flex items-center gap-4 px-5 py-4 max-sm:flex-wrap max-sm:items-start max-sm:gap-y-2 max-sm:px-4">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <Icon className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-3.5rem)]">
              <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
              <p className="mt-0.5 text-sm text-slate-500">{description}</p>
            </div>
            <span className="inline-flex max-sm:pl-14">
              <Badge>Not configured</Badge>
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
