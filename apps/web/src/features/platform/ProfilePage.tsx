import { PLATFORM_ROLE_LABELS } from '@bookmyboxcricket/shared';
import { ProfileView } from '@/features/auth/ProfileView';
import { useSession } from '@/features/auth/use-session';
import { NO_VALUE } from '@/lib/format';

export function ProfilePage() {
  const { data: session } = useSession();
  const role = session?.user.platformRole;
  return (
    <ProfileView
      details={[{ label: 'Role', value: role ? PLATFORM_ROLE_LABELS[role] : NO_VALUE }]}
      contactNote="To change your name or email, ask another Super Admin."
    />
  );
}
