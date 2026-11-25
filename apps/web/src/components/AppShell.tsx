'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BookOpenCheck,
  Columns3,
  FileCheck2,
  FileCode2,
  FolderGit2,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

interface AppShellProps {
  user: {
    fullName: string;
    email: string;
    readinessScore: number;
    planTier: string;
  };
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/vault', label: 'Master Vault', icon: FolderGit2 },
  { href: '/pipeline', label: 'Pipeline & CRM', icon: Columns3 },
  { href: '/tex', label: 'TeX Studio', icon: FileCode2 },
  { href: '/learn', label: 'Skill Engine', icon: BookOpenCheck },
  { href: '/onboarding', label: 'Import / Brag', icon: Sparkles },
  { href: '/cohort', label: 'Cohort View', icon: GraduationCap },
  { href: '/settings', label: 'Settings & Billing', icon: Settings },
];

const PLAN_LABELS: Record<string, string> = {
  free: 'Starter Free',
  pro_monthly: 'Pro Monthly',
  season_pass: '90-Day Pass',
  cohort: 'Campus Cohort',
};

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch('/api/auth/sign-out', { method: 'POST' });
      router.push('/login');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const railContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--bg-rail)] border-r border-[var(--border-hairline)]">
      <div>
        <div className="flex items-center justify-between px-4 py-4 border-b border-[var(--border-hairline)]">
          <Link href="/dashboard" className="flex items-center gap-2.5 no-underline">
            <BrandMark size={28} />
            <div>
              <div className="font-display text-[15.5px] font-bold tracking-tight text-[var(--ink-primary)] leading-none">
                PlacementOS
              </div>
              <div className="font-mono-code text-[12px] text-[var(--ink-muted)] mt-1">
                theWAR · v1.1
              </div>
            </div>
          </Link>
        </div>

        <nav className="px-2.5 py-3 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active =
              pathname === item.href ||
              (item.href !== '/dashboard' && pathname.startsWith(item.href));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2 text-[13.5px] rounded-md transition-colors no-underline ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--accent)] font-semibold border border-[var(--accent-border)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'
                  }`}
                  strokeWidth={1.85}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <Link
            href="/auth/extension-connect"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-2.5 px-3 py-2 text-[13.5px] rounded-md transition-colors no-underline ${
              pathname.startsWith('/auth/extension-connect')
                ? 'bg-[var(--bg-surface)] text-[var(--accent)] font-semibold border border-[var(--accent-border)]'
                : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] border border-transparent'
            }`}
          >
            <FileCheck2
              className={`w-4 h-4 shrink-0 ${
                pathname.startsWith('/auth/extension-connect')
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--ink-muted)]'
              }`}
              strokeWidth={1.85}
            />
            <span>Pair Extension</span>
          </Link>
        </nav>
      </div>

      <div className="p-3 border-t border-[var(--border-hairline)] space-y-3">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md p-3 space-y-2">
          <div className="flex items-center justify-between text-[12px] text-[var(--ink-secondary)]">
            <span className="font-medium">Readiness</span>
            <span className="font-mono-code font-bold text-[var(--accent)] tabular-nums">
              {user.readinessScore}%
            </span>
          </div>
          <Progress value={user.readinessScore} />
          <div className="flex items-center justify-between text-[12px] text-[var(--ink-muted)] pt-0.5">
            <span>{PLAN_LABELS[user.planTier] ?? user.planTier}</span>
            <Link
              href="/settings#billing"
              className="text-[var(--accent)] hover:underline font-semibold"
            >
              Manage
            </Link>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
              {user.fullName}
            </div>
            <div className="text-[12px] text-[var(--ink-muted)] truncate">
              {user.email}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleSignOut}
            disabled={signingOut}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bg-canvas)]">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] sticky top-0 z-30">
        <Link href="/dashboard" className="flex items-center gap-2 no-underline">
          <BrandMark size={24} />
          <span className="font-display font-bold text-[15px] text-[var(--ink-primary)]">
            PlacementOS
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <span className="font-mono-code text-[12px] font-semibold text-[var(--accent)] tabular-nums">
            {user.readinessScore}% ready
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu className="w-4 h-4" />
          </Button>
        </div>
      </header>

      {/* Desktop Fixed Rail */}
      <aside className="hidden lg:block lg:w-[244px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {railContent}
      </aside>

      {/* Accessible Radix Sheet Mobile Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">Workspace Navigation</SheetTitle>
          {railContent}
        </SheetContent>
      </Sheet>

      <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
        {children}
      </main>
    </div>
  );
}
