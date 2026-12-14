import { AppLayout } from '@/components/layout/AppLayout';
import { PLATFORM_NAVIGATION, PLATFORM_PROFILE_PATH } from './platform-navigation';

export function PlatformLayout() {
  return <AppLayout navigation={PLATFORM_NAVIGATION} profilePath={PLATFORM_PROFILE_PATH} />;
}
