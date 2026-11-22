/**
 * @title Top Navigation Bar
 * @notice Attio-inspired workspace bar for Skill Cards, New Card, Ask, and Org & Teams.
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import {
  LayoutGrid,
  MessageSquareText,
  Plus,
  Building2,
  UserCog,
  Compass,
  LogOut,
  ChevronDown,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";

export function AppNavbar() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeOrgName, setActiveOrgName] = useState<string | null>(null);

  const hasValidUser = Boolean(session?.user?.id && session?.user?.email);

  // Clear any stale JWT cookie left over from deleted accounts
  useEffect(() => {
    if (status === "authenticated" && !hasValidUser) {
      signOut({ redirect: false });
    }
  }, [status, hasValidUser]);

  useEffect(() => {
    if (!hasValidUser) {
      setActiveOrgName(null);
      return;
    }
    fetch("/api/orgs")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.organizations?.length) {
          setActiveOrgName(null);
          return;
        }
        const current =
          data.organizations.find(
            (o: { id: string; name: string }) => o.id === data.activeOrgId,
          ) || data.organizations[0];
        setActiveOrgName(current?.name || null);
      })
      .catch(() => {});
  }, [hasValidUser, pathname]);

  if (
    pathname === "/login" ||
    pathname === "/signup" ||
    (pathname === "/demo" && !hasValidUser)
  ) {
    return null;
  }

  const navItems = [
    { href: "/", label: "Skill Cards", icon: LayoutGrid },
    { href: "/cards/new", label: "New Card", icon: Plus },
    { href: "/ask", label: "Ask AI", icon: MessageSquareText },
    { href: "/org", label: "Org & Teams", icon: Building2 },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-5">
          <Link
            href={hasValidUser ? "/" : "/login"}
            className="flex items-center transition-opacity hover:opacity-90"
          >
            <BrandLogo size="sm" badge={activeOrgName} />
          </Link>

          {hasValidUser && (
            <>
              <span className="hidden h-4 w-px bg-line md:block" />
              <nav className="hidden items-center gap-1 md:flex">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition ${
                        active
                          ? "border border-line bg-surface-subtle text-ink shadow-[0_1px_1px_rgba(20,26,23,0.04)]"
                          : "border border-transparent text-ink-secondary hover:bg-surface-subtle/70 hover:text-ink"
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 ${
                          active ? "text-brand-600" : "text-ink-muted"
                        }`}
                      />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {hasValidUser && session?.user ? (
            <>
              <Link
                href="/demo"
                className="hidden items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition hover:bg-surface-subtle hover:text-ink sm:inline-flex"
              >
                <Compass className="h-3.5 w-3.5 text-brand-600" />
                How It Works
              </Link>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left text-xs transition hover:bg-surface-subtle"
                >
                  <div className="flex h-5 w-5 items-center justify-center rounded-md bg-brand-600 text-[11px] font-semibold text-white">
                    {session.user.name?.slice(0, 1).toUpperCase() || "U"}
                  </div>
                  <span className="hidden font-medium text-ink sm:inline">
                    {session.user.name}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-1.5 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-lg">
                    <div className="border-b border-line px-2.5 py-2">
                      <div className="text-xs font-semibold text-ink">
                        {session.user.name}
                      </div>
                      <div className="truncate text-[11px] text-ink-muted">
                        {session.user.email}
                      </div>
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
                        {session.user.role}
                      </div>
                    </div>

                    <div className="space-y-0.5 py-1">
                      <Link
                        href="/settings/profile"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                      >
                        <UserCog className="h-3.5 w-3.5 text-brand-600" />
                        My Role &amp; Bookmarks
                      </Link>
                      <Link
                        href="/org"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                      >
                        <Building2 className="h-3.5 w-3.5 text-brand-600" />
                        Org &amp; Teams
                      </Link>
                      <Link
                        href="/demo"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                      >
                        <Compass className="h-3.5 w-3.5 text-ink-muted" />
                        How It Works
                      </Link>
                    </div>

                    <div className="border-t border-line pt-1">
                      <button
                        type="button"
                        onClick={() => signOut({ callbackUrl: "/login" })}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-clay-600 hover:bg-clay-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700"
              >
                Get started
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
