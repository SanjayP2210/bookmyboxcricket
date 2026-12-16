import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet } from 'react-router';
import { PageLoader } from '@/components/ui/Spinner';
import { useBodyScrollLock } from '@/lib/hooks/use-body-scroll-lock';
import { useIsDesktop } from '@/lib/hooks/use-media-query';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { useSession } from '@/features/auth/use-session';
import { ConnectionNotice } from '@/features/system/ConnectionNotice';
import { UpdateNotice } from '@/features/system/UpdateNotice';
import { cn } from '@/lib/cn';
import { BottomNav } from './BottomNav';
import { Header } from './Header';
import { filterNavigation, type Navigation } from './navigation';
import { Sidebar } from './Sidebar';

interface AppLayoutProps {
  navigation: Navigation;
  /** A banner under the header, e.g. the preview notice. */
  notice?: ReactNode;
  /** The signed-in user's profile page in this area, if it has one. */
  profilePath?: string;
  /** Business app: label the sidebar with the active business's name. */
  showBusinessName?: boolean;
}

export function AppLayout({ navigation, notice, profilePath, showBusinessName = false }: AppLayoutProps) {
  const { data: session } = useSession();
  const businessName = showBusinessName ? session?.activeBusiness?.name : undefined;
  const visibleNavigation = {
    ...filterNavigation(navigation, session?.user.permissions ?? []),
    ...(businessName ? { areaLabel: businessName } : {}),
  };
  const isDesktop = useIsDesktop();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const showTabs = !isDesktop && navigation.mobileTabs !== undefined;
  const isModalOpen = drawerOpen && !isDesktop && !showTabs;

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);

  // Don't reopen a stale drawer when resizing desktop → mobile.
  useEffect(() => {
    if (isDesktop) setDrawerOpen(false);
  }, [isDesktop]);

  useBodyScrollLock(isModalOpen);

  // Turns on the `mobile-app:` styles (index.css): larger touch targets, bottom sheets.
  useLayoutEffect(() => {
    if (!showTabs) return;
    const root = document.documentElement;
    root.toggleAttribute('data-mobile-app', true);
    // Use the whole screen of phones with rounded corners. The layout keeps clear of them (safe-area-inset-*).
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const original = viewport?.content;
    if (viewport) viewport.content = `${original}, viewport-fit=cover`;
    return () => {
      root.toggleAttribute('data-mobile-app', false);
      if (viewport && original !== undefined) viewport.content = original;
    };
  }, [showTabs]);

  return (
    <div
      className={cn(
        'min-h-dvh',
        showTabs &&
          '[--bottom-nav-height:calc(4rem+env(safe-area-inset-bottom))] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]',
      )}
    >
      {!showTabs && (
        <Sidebar
          navigation={visibleNavigation}
          footer={<SignOutButton variant="sidebar" />}
          variant={isDesktop ? 'static' : 'drawer'}
          open={isModalOpen}
          onClose={closeDrawer}
          returnFocusRef={menuButtonRef}
        />
      )}
      {/* While the drawer is open, the page behind it is inert (not focusable or clickable). */}
      <div className="lg:pl-64" inert={isModalOpen}>
        <Header
          {...(showTabs ? {} : { menu: { onOpen: openDrawer, buttonRef: menuButtonRef, expanded: isModalOpen } })}
          {...(profilePath ? { profilePath } : {})}
        />
        <div className="sticky top-16 z-20">
          <ConnectionNotice />
          <UpdateNotice />
        </div>
        {notice}
        <main
          className={cn(
            'mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8',
            showTabs && 'pb-[calc(var(--bottom-nav-height)+1.5rem)]',
          )}
        >
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      {showTabs && <BottomNav navigation={visibleNavigation} />}
    </div>
  );
}
