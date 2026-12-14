import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router';
import { PageLoader } from '@/components/ui/Spinner';
import { useBodyScrollLock } from '@/lib/hooks/use-body-scroll-lock';
import { DESKTOP_MEDIA_QUERY, useMediaQuery } from '@/lib/hooks/use-media-query';
import { Header } from './Header';
import { PreviewNotice } from './PreviewNotice';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const isModalOpen = drawerOpen && !isDesktop;

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);

  // Don't reopen a stale drawer when resizing desktop → mobile.
  useEffect(() => {
    if (isDesktop) setDrawerOpen(false);
  }, [isDesktop]);

  useBodyScrollLock(isModalOpen);

  return (
    <div className="min-h-dvh">
      <Sidebar
        variant={isDesktop ? 'static' : 'drawer'}
        open={isModalOpen}
        onClose={closeDrawer}
        returnFocusRef={menuButtonRef}
      />
      {/* While the drawer is open, the page behind it is inert (not focusable or clickable). */}
      <div className="lg:pl-64" inert={isModalOpen}>
        <Header onMenuClick={openDrawer} menuButtonRef={menuButtonRef} menuExpanded={isModalOpen} />
        <PreviewNotice />
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
