import type { ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BellRing,
  CalendarDays,
  Home,
  LogOut,
  Network,
  Settings,
  Users,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { Logo, LogoMark } from '@/components/Logo';
import { AppMenu } from '@/features/app-menu/AppMenu';
import { useAuth } from '@/features/auth/auth-context';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { cn } from '@/lib/cn';
import { initialsFor, ROLE_LABEL } from '@/lib/format';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/family', label: 'Family', icon: Users },
  { to: '/tree', label: 'Tree', icon: Network },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/reminders', label: 'Reminders', icon: BellRing },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, membership, signOut } = useAuth();
  const online = useOnlineStatus();
  const family = membership?.family;
  const role = membership?.role;

  const currentPage =
    [...NAV_ITEMS]
      .sort((a, b) => b.to.length - a.to.length)
      .find((item) => (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`)))
      ?.label ?? 'My Family';

  async function handleSignOut() {
    await signOut();
    navigate('/signin', { replace: true });
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'group flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-bold transition-all',
      isActive
        ? 'bg-brand-soft text-brand-strong shadow-[inset_0_0_0_1px_rgb(234_88_12/0.1)]'
        : 'text-muted hover:bg-surface-3 hover:text-ink',
    );

  const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 text-[0.63rem] font-bold transition-colors',
      isActive ? 'bg-brand-soft text-brand-strong' : 'text-muted hover:text-ink',
    );

  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-surface px-4 py-2 font-bold text-ink shadow-lg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-4 py-6 lg:flex">
        <div className="px-2">
          <Logo />
        </div>

        <div className="mt-7 rounded-2xl border border-line bg-surface-2/70 p-3.5">
          <div className="flex items-center gap-3">
            <div className="bg-brand-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold text-white">
              {(family?.name ?? 'M').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-ink">{family?.name ?? 'My Family'}</p>
              <p className="mt-0.5 text-[0.7rem] font-semibold text-muted">Private family space</p>
            </div>
          </div>
          {!online && (
            <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-warning-soft px-2.5 py-1.5 text-[0.7rem] font-bold text-warning">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              Offline — changes will need a connection
            </div>
          )}
        </div>

        <nav aria-label="Primary" className="mt-6 flex-1 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={navLinkClass}>
              <Icon className="h-[1.15rem] w-[1.15rem] shrink-0" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-4 rounded-2xl border border-line bg-surface p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-extrabold text-accent">
              {initialsFor(user?.email)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-ink" title={user?.email ?? undefined}>
                {user?.email}
              </p>
              {role && <p className="mt-0.5 text-[0.68rem] font-semibold text-muted">{ROLE_LABEL[role]}</p>}
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-danger-soft hover:text-danger"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        {/* Top bar with the three-dot app menu (install, export, import) */}
        <header className="safe-top sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur-xl">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-3">
              <div className="lg:hidden">
                <Logo />
              </div>
              <div className="hidden min-w-0 lg:block">
                <p className="truncate text-[0.66rem] font-extrabold tracking-[0.16em] text-muted uppercase">
                  {family?.name ?? 'My Family'}
                </p>
                <p className="truncate text-sm font-extrabold text-ink">{currentPage}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {!online && (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-[0.68rem] font-bold text-warning">
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Offline</span>
                </span>
              )}
              <NavLink
                to="/settings"
                aria-label="Account and settings"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-xs font-extrabold text-accent ring-2 ring-surface lg:hidden"
              >
                {initialsFor(user?.email)}
              </NavLink>
              <AppMenu />
            </div>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 sm:px-6 sm:pt-7 sm:pb-32 lg:px-10 lg:pt-9 lg:pb-12">
          <Outlet />
        </main>

        {/* Mobile bottom navigation. It is fixed to the viewport with an opaque
            background (no backdrop filter) so it stays visible on every tab and
            at every scroll position while the routed page changes inside main. */}
        <nav
          aria-label="Primary"
          className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-surface px-2 pt-1.5 shadow-[0_-8px_30px_-18px_rgb(61_36_18/0.35)] lg:hidden"
        >
          <div className="mx-auto grid max-w-lg grid-cols-6">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={mobileLinkClass}>
                <Icon className="h-5 w-5" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}

/** Small brand-only loader used by full-screen guard states. */
export function GuardShell({ children }: { children: ReactNode }) {
  return (
    <div className="bg-mesh flex min-h-dvh flex-col">
      <header className="px-5 py-5 sm:px-8">
        <LogoMark className="h-10 w-10 rounded-2xl shadow-sm" />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-10 sm:px-6">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
