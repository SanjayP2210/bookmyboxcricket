import { BUSINESS_ROLE_LABELS, hasPermission, PLATFORM_ROLE_LABELS } from '@bookmyboxcricket/shared';
import { ArrowLeftRight, Building2, ChevronDown, Shield, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { getInitials } from '@/lib/format';
import { SignOutButton } from './SignOutButton';
import { useSession, useSwitchBusiness } from './use-session';

interface UserMenuProps {
  profilePath?: string;
}

export function UserMenu({ profilePath }: UserMenuProps) {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const location = useLocation();
  const navigate = useNavigate();
  const switchBusiness = useSwitchBusiness();

  // Close on navigation, outside click and Escape.
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!session) return null;
  const { user, activeBusiness, businesses } = session;
  const otherBusinesses = businesses.filter((business) => business.id !== activeBusiness?.id);
  const inPlatform = location.pathname.startsWith('/platform');
  const canOpenPlatform = hasPermission(user.permissions, 'platform.dashboard.read');

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account menu for ${user.fullName}`}
        className="flex items-center gap-2 rounded-full p-0.5 pr-1.5 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-600"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
          {getInitials(user.fullName)}
        </span>
        <ChevronDown className="size-4 text-slate-400" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute right-0 z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          <div className="border-b border-slate-100 px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
            {user.platformRole && (
              <p className="mt-1 text-xs font-medium text-emerald-700">{PLATFORM_ROLE_LABELS[user.platformRole]}</p>
            )}
            {activeBusiness && !inPlatform && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {activeBusiness.name} · {BUSINESS_ROLE_LABELS[activeBusiness.role]}
                </span>
              </p>
            )}
          </div>
          {!inPlatform && otherBusinesses.length > 0 && (
            <div className="border-b border-slate-100 py-1">
              <p className="px-3 pt-1.5 pb-1 text-xs font-semibold text-slate-500">Switch business</p>
              {otherBusinesses.map((business) => (
                <button
                  key={business.id}
                  type="button"
                  disabled={switchBusiness.isPending}
                  onClick={() =>
                    switchBusiness.mutate(
                      { businessId: business.id },
                      // Pages may show the previous business's records: start again from the dashboard.
                      { onSuccess: () => void navigate('/') },
                    )
                  }
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-60"
                >
                  <ArrowLeftRight className="size-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{business.name}</span>
                </button>
              ))}
              {switchBusiness.isError && (
                <p role="alert" className="px-3 pb-1 text-xs text-red-600">
                  Couldn't switch business. Try again.
                </p>
              )}
            </div>
          )}
          <div className="py-1">
            {profilePath && (
              <MenuLink to={profilePath} icon={UserRound}>
                Profile
              </MenuLink>
            )}
            {inPlatform && businesses.length > 0 && (
              <MenuLink to="/" icon={Building2}>
                Business app
              </MenuLink>
            )}
            {canOpenPlatform && !inPlatform && (
              <MenuLink to="/platform" icon={Shield}>
                Platform administration
              </MenuLink>
            )}
            <SignOutButton variant="menu" />
          </div>
        </div>
      )}
    </div>
  );
}

function MenuLink({ to, icon: Icon, children }: { to: string; icon: typeof UserRound; children: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
    >
      <Icon className="size-4.5 shrink-0" aria-hidden="true" />
      {children}
    </Link>
  );
}
