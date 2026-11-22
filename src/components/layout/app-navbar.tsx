/**
 * @title Top Navigation Bar
 * @notice Minimal workspace navigation for Skill Cards, Org & Teams, and Profile.
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import {
  Layers,
  MessageSquareText,
  PlusCircle,
  Building2,
  UserCog,
  LayoutTemplate,
  LogOut,
  ChevronDown,
} from "lucide-react";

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
    { href: "/", label: "Skill Cards", icon: Layers },
    { href: "/cards/new", label: "New Card", icon: PlusCircle },
    { href: "/ask", label: "Ask", icon: MessageSquareText },
    { href: "/org", label: "Org & Teams", icon: Building2 },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href={hasValidUser ? "/" : "/login"}
            className="flex items-center gap-2.5"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Layers className="h-4 w-4" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-slate-900">
                TeamCheatSheet
              </span>
              {activeOrgName && (
                <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700 sm:inline-block">
                  {activeOrgName}
                </span>
              )}
            </div>
          </Link>

          {hasValidUser && (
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
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-3">
          {hasValidUser && session?.user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs transition hover:bg-slate-100"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 font-semibold text-white">
                  {session.user.name?.slice(0, 1).toUpperCase() || "U"}
                </div>
                <span className="hidden font-semibold text-slate-900 sm:inline">
                  {session.user.name}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  <div className="border-b border-slate-100 px-3 py-2">
                    <div className="text-xs font-semibold text-slate-900">
                      {session.user.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {session.user.email}
                    </div>
                    <div className="mt-1 inline-block rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {session.user.role}
                    </div>
                  </div>

                  <div className="space-y-0.5 py-1">
                    <Link
                      href="/settings/profile"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <UserCog className="h-3.5 w-3.5 text-indigo-600" />
                      My Role &amp; Bookmarks
                    </Link>
                    <Link
                      href="/org"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Building2 className="h-3.5 w-3.5 text-indigo-600" />
                      Org &amp; Teams
                    </Link>
                    <Link
                      href="/demo"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <LayoutTemplate className="h-3.5 w-3.5 text-slate-500" />
                      How It Works
                    </Link>
                  </div>

                  <div className="border-t border-slate-100 pt-1">
                    <button
                      type="button"
                      onClick={() => signOut({ callbackUrl: "/login" })}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
