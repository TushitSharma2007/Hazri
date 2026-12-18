import { Icon, cx } from '@repo/ui';
import { Link, Navigate } from '@tanstack/react-router';
import {
  CalendarDays,
  ClipboardList,
  Fingerprint,
  IndianRupee,
  Radio,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { outletLabel, pickShop, type Outlet } from '@repo/db';
import { useQueryClient } from '@tanstack/react-query';
import { isAdmin, useMe } from '../lib/me.ts';
import { SubscriptionEnded } from './SubscriptionEnded.tsx';

interface Tab { to: string; label: string; icon: LucideIcon }

const adminTabs: Tab[] = [
  { to: '/admin/live', label: 'Live', icon: Radio },
  { to: '/admin/register', label: 'Register', icon: ClipboardList },
  { to: '/admin/staff', label: 'Staff', icon: Users },
  { to: '/admin/pay', label: 'Pay', icon: IndianRupee },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

const employeeTabs: Tab[] = [
  { to: '/today', label: 'Today', icon: Fingerprint },
  { to: '/month', label: 'My month', icon: CalendarDays },
  { to: '/pay', label: 'My pay', icon: IndianRupee },
];

/** Signed-in screens: checks the role, shows a title bar and the bottom tabs. */
export function AppShell({
  role,
  title,
  action,
  children,
}: {
  role: 'admin' | 'employee';
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const me = useMe();
  if (me.isPending) {
    return <div className="flex min-h-dvh items-center justify-center bg-canvas text-ink-2">Loading…</div>;
  }
  if (me.isError) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-canvas p-6 text-center">
        <p className="text-ink-2">Could not connect. Check your internet. You are still signed in.</p>
        <button className="min-h-12 px-4 font-medium text-accent underline" onClick={() => void me.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (!me.data) return <Navigate to="/" />;
  const admin = isAdmin(me.data);
  if (role === 'admin' && !admin) return <Navigate to="/today" />;
  if (role === 'employee' && admin) return <Navigate to="/admin/live" />;
  if (admin && me.data.subscription?.state === 'locked') return <SubscriptionEnded me={me.data} />;
  const tabs = admin ? adminTabs : employeeTabs;

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between gap-2 bg-ink px-4 text-canvas">
        <div className="min-w-0">
          <h1 className="truncate font-display text-lg font-semibold leading-tight">{title}</h1>
          {admin && me.data.outlets.length > 1 ? (
            <ShopPicker outlets={me.data.outlets} current={me.data.shopId} />
          ) : (
            <p className="truncate text-xs text-canvas/70">{me.data.orgName}</p>
          )}
        </div>
        {action}
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-3 pt-3 pb-28">{children}</main>
      <nav
        className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
        aria-label="Main"
      >
        <ul className="mx-auto flex max-w-2xl">
          {tabs.map((tab) => (
            <li key={tab.to} className="flex-1">
              <Link
                to={tab.to}
                className="flex h-16 flex-col items-center justify-center gap-0.5 text-xs text-ink-2"
                activeProps={{ className: cx('text-accent font-semibold') }}
              >
                <Icon icon={tab.icon} size={22} />
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-lg border border-line bg-surface p-4', className)}>{children}</section>
  );
}

/** Full-screen centred layout for sign-in, join and PIN. */
export function Plain({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="flex h-14 shrink-0 items-center bg-ink px-4 text-canvas">
        <span className="font-display text-lg font-semibold">Hazri</span>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">{children}</main>
    </div>
  );
}

/** Owners and admins with more than one outlet (in one business or several): which one the screens show. */
function ShopPicker({ outlets, current }: { outlets: Outlet[]; current: string }) {
  const queryClient = useQueryClient();
  return (
    <select
      aria-label="Outlet"
      className="-ml-1 max-w-64 truncate rounded bg-transparent py-0.5 text-xs text-canvas/80"
      value={current}
      onChange={(e) => {
        pickShop(e.target.value);
        void queryClient.invalidateQueries();
      }}
    >
      {outlets.map((o) => (
        <option key={o.shopId} value={o.shopId} className="text-ink">
          {outletLabel(o, outlets)}
        </option>
      ))}
    </select>
  );
}
