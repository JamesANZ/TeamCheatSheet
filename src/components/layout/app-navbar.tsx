/**
 * @title Top Navigation Bar
 * @notice Displays workspace navigation, Neo4j Aura sync status, and quick persona switching.
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signIn, signOut, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import {
  Layers,
  MessageSquareText,
  PlusCircle,
  Database,
  LogOut,
  ChevronDown,
  RefreshCw,
  CheckCircle2,
  Clock,
} from "lucide-react";

const QUICK_SWITCH_USERS = [
  {
    name: "Jeanne Bardin",
    email: "jeanne@teamcheatsheet.com",
    role: "Banking Partnerships & Ops",
    department: "Business Development",
  },
  {
    name: "James Sangalli",
    email: "james@teamcheatsheet.com",
    role: "Staff Smart Contract Engineer",
    department: "Engineering",
  },
  {
    name: "Alex Rivera",
    email: "alex@teamcheatsheet.com",
    role: "Chief Executive Officer",
    department: "Executive",
  },
  {
    name: "Sarah Chen",
    email: "sarah@teamcheatsheet.com",
    role: "General Counsel",
    department: "Legal",
  },
  {
    name: "Marcus Vance",
    email: "marcus@teamcheatsheet.com",
    role: "VP Finance & Controller",
    department: "Accounting & Finance",
  },
];

/**
 * @notice Sticky workspace navigation bar hidden on `/login`.
 */
export function AppNavbar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [neo4jOnline, setNeo4jOnline] = useState<boolean | null>(null);
  const [syncingNeo4j, setSyncingNeo4j] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!session?.user) return;
    fetch("/api/neo4j/status")
      .then((r) => r.json())
      .then((d) => setNeo4jOnline(Boolean(d.online)))
      .catch(() => setNeo4jOnline(false));
  }, [session?.user]);

  if (pathname === "/login") {
    return null;
  }

  /**
   * @notice Triggers an on-demand graph synchronization to Neo4j Aura.
   */
  const handleSyncNeo4j = async () => {
    setSyncingNeo4j(true);
    try {
      const res = await fetch("/api/neo4j/status", { method: "POST" });
      const data = await res.json();
      setNeo4jOnline(Boolean(data.online));
    } finally {
      setSyncingNeo4j(false);
    }
  };

  const navItems = [
    { href: "/", label: "My Cards", icon: Layers },
    { href: "/cards/new", label: "Create Card", icon: PlusCircle },
    { href: "/ask", label: "Ask & Combine", icon: MessageSquareText },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                TeamCheatSheet
              </span>
              <span className="ml-2 hidden rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 sm:inline-block">
                AI Capability Cards
              </span>
            </div>
          </Link>

          {session?.user && (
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
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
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
          {session?.user && (
            <button
              type="button"
              onClick={handleSyncNeo4j}
              disabled={syncingNeo4j}
              title={
                neo4jOnline
                  ? "Connected to Neo4j Aura (click to re-sync)"
                  : "Neo4j Aura warming or offline. Local graph active (click to retry sync)"
              }
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition sm:flex ${
                neo4jOnline
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
              }`}
            >
              {syncingNeo4j ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : neo4jOnline ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-amber-600" />
              )}
              <Database className="h-3 w-3 opacity-75" />
              <span>
                {neo4jOnline ? "Neo4j Aura Live" : "Neo4j Graph Ready"}
              </span>
            </button>
          )}

          {session?.user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs transition hover:bg-slate-100"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 font-semibold text-white">
                  {session.user.name?.slice(0, 1).toUpperCase() || "U"}
                </div>
                <div className="hidden sm:block">
                  <div className="font-semibold text-slate-900">
                    {session.user.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {session.user.department}
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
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

                  <div className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Switch Demo User
                  </div>
                  <div className="space-y-0.5">
                    {QUICK_SWITCH_USERS.map((u) => (
                      <button
                        key={u.email}
                        type="button"
                        onClick={async () => {
                          setMenuOpen(false);
                          await signIn("work-identity", {
                            email: u.email,
                            name: u.name,
                            role: u.role,
                            department: u.department,
                            callbackUrl: pathname,
                          });
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs transition ${
                          session.user.email === u.email
                            ? "bg-indigo-50 font-semibold text-indigo-700"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <div>
                          <div>{u.name}</div>
                          <div className="text-[11px] text-slate-400">
                            {u.department}
                          </div>
                        </div>
                        {session.user.email === u.email && (
                          <span className="text-[10px] font-bold text-indigo-600">
                            Active
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="mt-2 border-t border-slate-100 pt-1">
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
            <Link
              href="/login"
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
