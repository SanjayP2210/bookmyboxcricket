import { Menu } from 'lucide-react';
import type { RefObject } from 'react';
import { useMatches } from 'react-router';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { UserMenu } from '@/features/auth/UserMenu';
import { ApiStatusBadge } from '@/features/system/ApiStatusBadge';
import { getRouteTitle } from './route-title';
import { SIDEBAR_ID } from './Sidebar';

interface HeaderProps {
  /** The button that opens the slide-out menu on small screens. Left out when a tab bar replaces that menu. */
  menu?: { onOpen: () => void; buttonRef: RefObject<HTMLButtonElement | null>; expanded: boolean };
  profilePath?: string;
}

export function Header({ menu, profilePath }: HeaderProps) {
  const title = getRouteTitle(useMatches()) ?? 'BookMyBox';

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b sm:gap-3 border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      {menu && (
        <button
          ref={menu.buttonRef}
          type="button"
          onClick={menu.onOpen}
          className="-ml-3 grid size-11 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Open navigation"
          aria-controls={SIDEBAR_ID}
          aria-expanded={menu.expanded}
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
      )}

      <BrandLogo variant="icon" className="h-8 max-[22rem]:hidden lg:hidden" />

      <p className="truncate text-sm font-semibold text-slate-900">{title}</p>

      <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
        <ApiStatusBadge />
        <UserMenu {...(profilePath ? { profilePath } : {})} />
      </div>
    </header>
  );
}
