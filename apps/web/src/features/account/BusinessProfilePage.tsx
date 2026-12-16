import { BUSINESS_ROLE_LABELS } from '@bookmyboxcricket/shared';
import { ProfileView } from '@/features/auth/ProfileView';
import { useSession } from '@/features/auth/use-session';

export function BusinessProfilePage() {
  const { data: session } = useSession();
  const business = session?.activeBusiness;
  return (
    <ProfileView
      details={business ? [{ label: 'Business', value: business.name }, { label: 'Role', value: BUSINESS_ROLE_LABELS[business.role] }] : []}
      contactNote="To change your name or email, ask your platform administrator."
    />
  );
}
