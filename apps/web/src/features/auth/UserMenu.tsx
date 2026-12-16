import { BUSINESS_ROLE_LABELS, hasPermission, PLATFORM_ROLE_LABELS } from '@bookmyboxcricket/shared';
import { Building2, ChevronDown, Download, LogOut, Shield, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { IosInstallGuide } from '@/features/install/IosInstallGuide';
import { getInitials } from '@/lib/format';
import { useIsDesktop } from '@/lib/hooks/use-media-query';
import { detectIosBrowser, useInstall } from '@/lib/install';
import { BusinessSwitcher } from './BusinessSwitcher';
import { SignOutDialog } from './SignOutDialog';
import { useSession } from './use-session';

interface UserMenuProps {
  profilePath?: string;
}

export function UserMenu({ profilePath }: UserMenuProps) {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const { state: installState, install } = useInstall();
  const [guideOpen, setGuideOpen] = useState(false);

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
  const inPlatform = location.pathname.startsWith('/platform');
  // Only the business app is offered for installation. On phones and tablets that is on the More page.
  const offersInstall = isDesktop && !inPlatform && activeBusiness !== null && installState !== 'standalone';
  const iosBrowser = offersInstall ? detectIosBrowser(navigator) : null;
  const canInstall = offersInstall && (iosBrowser !== null || installState === 'available');
  const canOpenPlatform = hasPermission(user.permissions, 'platform.dashboard.read');

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account menu for ${user.fullName}`}
        className="flex items-center gap-2 rounded-full p-0.5 pr-1.5 max-lg:min-h-11 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-600"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
          {getInitials(user.fullName)}
        </span>
        <ChevronDown className="size-4 text-slate-400" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute right-0 z-40 mt-2 max-h-[calc(100dvh-5rem)] w-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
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
          {!inPlatform && <BusinessSwitcher />}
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
            {canInstall && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  if (iosBrowser) setGuideOpen(true);
                  else install();
                }}
                className={menuItemClasses}
              >
                <Download className="size-4.5 shrink-0" aria-hidden="true" />
                {iosBrowser ? 'Add to Home Screen' : 'Install BookMyBox'}
              </button>
            )}
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                // The menu closes, so the dialog must hand focus back to the button that opens the menu.
                triggerRef.current?.focus();
                setOpen(false);
                setSigningOut(true);
              }}
              className={menuItemClasses}
            >
              <LogOut className="size-4.5 shrink-0" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      )}
      {iosBrowser && <IosInstallGuide browser={iosBrowser} open={guideOpen} onClose={() => setGuideOpen(false)} />}
      <SignOutDialog open={signingOut} onClose={() => setSigningOut(false)} />
    </div>
  );
}

const menuItemClasses =
  'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left max-lg:min-h-11 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600';

function MenuLink({ to, icon: Icon, children }: { to: string; icon: typeof UserRound; children: string }) {
  return (
    <Link to={to} className={menuItemClasses}>
      <Icon className="size-4.5 shrink-0" aria-hidden="true" />
      {children}
    </Link>
  );
}
