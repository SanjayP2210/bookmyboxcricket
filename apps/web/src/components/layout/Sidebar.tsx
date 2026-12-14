import { Box, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { NavLink } from 'react-router';
import { cn } from '@/lib/cn';
import type { Navigation, NavItem } from './navigation';

export const SIDEBAR_ID = 'app-sidebar';

interface SidebarProps {
  navigation: Navigation;
  /** Extra footer content below the footer links, e.g. a sign-out button. */
  footer?: ReactNode;
  /** `static`: permanent desktop sidebar. `drawer`: modal off-canvas panel below the `lg` breakpoint. */
  variant: 'static' | 'drawer';
  open: boolean;
  onClose: () => void;
  /** Element that receives focus again when the drawer closes (the menu button). */
  returnFocusRef: RefObject<HTMLElement | null>;
}

function SidebarLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.path}
      end={item.end ?? false}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          'focus-visible:outline-2 focus-visible:outline-emerald-400',
          isActive ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-300 hover:bg-white/5 hover:text-white',
        )
      }
    >
      <Icon className="size-4.5 shrink-0" aria-hidden="true" />
      {item.label}
    </NavLink>
  );
}

export function Sidebar({ navigation, footer, variant, open, onClose, returnFocusRef }: SidebarProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const isDrawer = variant === 'drawer';
  const isModalOpen = isDrawer && open;

  // Modal drawer: move focus in, close on Escape, hand focus back to the trigger on close.
  useEffect(() => {
    if (!isModalOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    const returnTarget = returnFocusRef.current;
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      returnTarget?.focus();
    };
  }, [isModalOpen, onClose, returnFocusRef]);

  return (
    <>
      {isDrawer && (
        <div
          className={cn(
            'fixed inset-0 z-40 bg-slate-950/60 transition-opacity',
            open ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        id={SIDEBAR_ID}
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-900 transition-transform duration-200',
          !isDrawer || open ? 'translate-x-0' : '-translate-x-full',
        )}
        {...(isDrawer ? { role: 'dialog', 'aria-modal': true, 'aria-label': 'Navigation menu' } : {})}
        // A closed drawer is off-screen: keep its links out of the tab order and accessibility tree.
        inert={isDrawer && !open}
      >
        <div className="flex h-16 shrink-0 items-center justify-between px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Box className="size-4.5" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <span className="block text-base font-semibold tracking-tight text-white">BookMyBoxCricket</span>
              {navigation.areaLabel && (
                <span className="block text-xs font-medium text-emerald-300">{navigation.areaLabel}</span>
              )}
            </div>
          </div>
          {isDrawer && (
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-400 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400"
              aria-label="Close navigation"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav aria-label="Main navigation" className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
            {navigation.sections.map((section) => (
              <div key={section.title}>
                <p className="px-3 pb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  {section.title}
                </p>
                <div className="space-y-1">
                  {section.items.map((item) => (
                    <SidebarLink key={item.path} item={item} onNavigate={onClose} />
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1 border-t border-white/10 p-3">
            {navigation.footerItems.map((item) => (
              <SidebarLink key={item.path} item={item} onNavigate={onClose} />
            ))}
            {footer}
          </div>
        </nav>
      </aside>
    </>
  );
}
