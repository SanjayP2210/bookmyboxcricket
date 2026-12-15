import { Menu } from 'lucide-react';
import type { RefObject } from 'react';
import { useMatches } from 'react-router';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { UserMenu } from '@/features/auth/UserMenu';
import { ApiStatusBadge } from '@/features/system/ApiStatusBadge';
import { getRouteTitle } from './route-title';
import { SIDEBAR_ID } from './Sidebar';

interface HeaderProps {
  onMenuClick: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  menuExpanded: boolean;
  profilePath?: string;
}

export function Header({ onMenuClick, menuButtonRef, menuExpanded, profilePath }: HeaderProps) {
  const title = getRouteTitle(useMatches()) ?? 'BookMyBox';

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button
        ref={menuButtonRef}
        type="button"
        onClick={onMenuClick}
        className="-ml-1 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
        aria-label="Open navigation"
        aria-controls={SIDEBAR_ID}
        aria-expanded={menuExpanded}
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>

      <BrandLogo variant="icon" className="h-8 lg:hidden" />

      <p className="truncate text-sm font-semibold text-slate-900">{title}</p>

      <div className="ml-auto flex shrink-0 items-center gap-3">
        <ApiStatusBadge />
        <UserMenu {...(profilePath ? { profilePath } : {})} />
      </div>
    </header>
  );
}
