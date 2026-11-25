/**
 * @title Top Navigation Bar
 * @notice Compact Attio-style workspace bar with 1px hairlines and understated controls.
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
  BookOpen,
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
    { href: "/", label: "Cards", icon: LayoutGrid },
    { href: "/cards/new", label: "New", icon: Plus },
    { href: "/ask", label: "Ask", icon: MessageSquareText },
    { href: "/org", label: "Org", icon: Building2 },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.04] bg-canvas/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-4">
          <Link
            href={hasValidUser ? "/" : "/login"}
            className="flex items-center"
          >
            <BrandLogo size="sm" badge={activeOrgName} />
          </Link>

          {hasValidUser && (
            <>
              <span className="hidden h-4 w-px bg-line md:block" />
              <nav className="hidden items-center gap-0.5 md:flex">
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
                      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition ${
                        active
                          ? "bg-surface text-ink shadow-[0_1px_2px_rgba(16,24,40,0.06)] ring-1 ring-black/[0.05]"
                          : "text-ink-secondary hover:text-ink"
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

        <div className="flex items-center gap-2">
          {hasValidUser && session?.user ? (
            <>
              <Link
                href="/demo"
                className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-ink-secondary transition hover:text-ink sm:inline-flex"
              >
                <BookOpen className="h-3.5 w-3.5 text-ink-muted" />
                Overview
              </Link>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  className="flex items-center gap-2 rounded-full bg-surface px-2.5 py-1.5 text-left text-[13px] ring-1 ring-black/[0.06] transition hover:bg-surface-subtle"
                >
                  <div className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-[10px] font-semibold text-white">
                    {session.user.name?.slice(0, 1).toUpperCase() || "U"}
                  </div>
                  <span className="hidden font-medium text-ink sm:inline">
                    {session.user.name}
                  </span>
                  <ChevronDown className="h-3 w-3 text-ink-muted" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-surface p-1.5 shadow-[0_16px_40px_-16px_rgba(16,24,40,0.25)] ring-1 ring-black/[0.06]">
                    <div className="border-b border-black/[0.05] px-2.5 py-2">
                      <div className="text-xs font-semibold text-ink">
                        {session.user.name}
                      </div>
                      <div className="truncate text-[11px] text-ink-muted">
                        {session.user.email}
                      </div>
                      <div className="mt-1 inline-block rounded border border-black/[0.05] bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                        {session.user.role}
                      </div>
                    </div>

                    <div className="space-y-0.5 py-1">
                      <Link
                        href="/settings/profile"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                      >
                        <UserCog className="h-3.5 w-3.5 text-ink-muted" />
                        Profile &amp; tools
                      </Link>
                      <Link
                        href="/org"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                      >
                        <Building2 className="h-3.5 w-3.5 text-ink-muted" />
                        Org &amp; teams
                      </Link>
                      <Link
                        href="/demo"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                      >
                        <BookOpen className="h-3.5 w-3.5 text-ink-muted" />
                        Overview
                      </Link>
                    </div>

                    <div className="border-t border-black/[0.05] pt-1">
                      <button
                        type="button"
                        onClick={() => signOut({ callbackUrl: "/login" })}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-medium text-clay-600 hover:bg-clay-50"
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
            <div className="flex items-center gap-1">
              <Link
                href="/login"
                className="rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink-secondary transition hover:text-ink"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-ink px-4 py-1.5 text-[13px] font-medium text-white transition hover:bg-ink/85"
              >
                Start free
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
