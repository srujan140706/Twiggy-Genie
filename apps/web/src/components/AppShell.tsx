'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ClipboardList,
  LogOut,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  UtensilsCrossed,
} from 'lucide-react';
import { clearToken, type ProfileData } from '@/lib/api';

const NAV = [
  { href: '/', label: 'Genie Chat', icon: Sparkles },
  { href: '/orders', label: 'Orders', icon: ClipboardList },
  { href: '/profile', label: 'Profile', icon: User },
  { href: '/settings', label: 'Settings & MCP', icon: Settings },
];

export function AppShell({
  profile,
  children,
}: {
  profile: ProfileData | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = () => {
    clearToken();
    router.push('/login');
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-surface-950 md:flex-row">
      {/* Sidebar */}
      <aside className="flex w-full shrink-0 flex-row items-center justify-between border-b border-surface-700/70 bg-surface-900/90 px-4 py-3 backdrop-blur md:w-64 md:flex-col md:items-stretch md:justify-start md:border-b-0 md:border-r md:px-4 md:py-5">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-600/25">
            <UtensilsCrossed className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">Twiggy Genie</div>
            <div className="text-[11px] font-medium text-emerald-400 flex items-center gap-1">
              <ShieldCheck className="h-3 w-3" /> Policy Verified
            </div>
          </div>
        </Link>

        <nav className="flex flex-row gap-1 md:mt-7 md:flex-col">
          {NAV.map((item) => {
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors md:text-sm ${
                  active
                    ? 'bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/30'
                    : 'text-zinc-400 hover:bg-surface-800 hover:text-zinc-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:mt-auto md:flex md:flex-col md:gap-3">
          {profile && (
            <div className="rounded-xl border border-surface-700/80 bg-surface-850 p-3">
              <div className="truncate text-xs font-semibold text-zinc-100">{profile.name}</div>
              <div className="truncate text-[11px] text-zinc-400">{profile.city}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
                  {profile.diet}
                </span>
                {profile.allergens.map((a) => (
                  <span
                    key={a}
                    className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-300"
                  >
                    no {a}
                  </span>
                ))}
                {profile.budget && (
                  <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    ≤₹{profile.budget}
                  </span>
                )}
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-surface-800 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</main>
    </div>
  );
}
