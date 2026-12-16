import { Link, useLocation } from 'react-router';
import { cn } from '@/lib/cn';
import { getActiveTabPath, type Navigation } from './navigation';

/** Mobile tab bar, fixed to the bottom of the screen. `AppLayout` reserves its height (`--bottom-nav-height`). */
export function BottomNav({ navigation }: { navigation: Navigation }) {
  const { pathname } = useLocation();
  const activePath = getActiveTabPath(navigation, pathname);

  return (
    <nav
      aria-label="Main navigation"
      className="fixed inset-x-0 bottom-0 z-30 h-(--bottom-nav-height) border-t border-slate-200 bg-white pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      <ul className="mx-auto flex h-full max-w-2xl">
        {(navigation.mobileTabs ?? []).map(({ label, path, icon: Icon }) => {
          const active = path === activePath;
          return (
            <li key={path} className="min-w-0 flex-1">
              <Link
                to={path}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-full flex-col items-center justify-center gap-1 text-xs font-medium transition-colors',
                  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600',
                  active ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900',
                )}
              >
                {active && <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-brand-green" aria-hidden="true" />}
                <Icon className="size-5.5 shrink-0" aria-hidden="true" />
                <span className="max-w-full truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
