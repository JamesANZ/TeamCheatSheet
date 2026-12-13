/**
 * @title Activity
 * @notice Lists Ask and MCP audit logs the signed-in user is allowed to open.
 */
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2, ScrollText } from "lucide-react";
import type { AuditEvent, AuditKind } from "@/lib/types";

const FILTERS: Array<{ id: "all" | AuditKind; label: string }> = [
  { id: "all", label: "All" },
  { id: "ask", label: "Ask" },
  { id: "mcp", label: "MCP" },
  { id: "public_ask", label: "Public" },
  { id: "self_test", label: "Self-test" },
  { id: "card_review", label: "Card review" },
];

function kindLabel(kind: AuditKind): string {
  if (kind === "ask") return "Ask";
  if (kind === "mcp") return "MCP";
  if (kind === "self_test") return "Self-test";
  if (kind === "card_review") return "Card review";
  return "Public Ask";
}

function headline(event: AuditEvent): string {
  if (event.question) return event.question;
  if (event.toolName) return event.toolName;
  return "Activity";
}

export default function ActivityPage() {
  const { status } = useSession();
  const router = useRouter();
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [cardId, setCardId] = useState("");

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    fetch("/api/audit")
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load activity.");
        return (await res.json()) as { events: AuditEvent[] };
      })
      .then((body) => {
        if (!cancelled) setEvents(body.events || []);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load activity.",
          );
          setEvents([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  const cardOptions = useMemo(() => {
    const options = new Map<string, string>();
    for (const event of events || []) {
      event.cardIds.forEach((id, index) => {
        if (!options.has(id)) {
          options.set(id, event.cardTitles[index] || id);
        }
      });
    }
    return [...options.entries()];
  }, [events]);

  const visible = (events || []).filter((event) => {
    if (kind !== "all" && event.kind !== kind) return false;
    if (cardId && !event.cardIds.includes(cardId)) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Activity</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Questions asked on site, public card questions, and MCP calls from
            Claude, Cursor, or ChatGPT. You see your own trail, usage of cards
            you own, and your org if you are an admin.
          </p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            onClick={() => setKind(filter.id)}
            className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition ${
              kind === filter.id
                ? "bg-ink text-white"
                : "bg-surface text-ink-secondary ring-1 ring-black/[0.06] hover:text-ink"
            }`}
          >
            {filter.label}
          </button>
        ))}
        {cardOptions.length > 0 && (
          <select
            value={cardId}
            onChange={(event) => setCardId(event.target.value)}
            className="rounded-full bg-surface px-3 py-1.5 text-[13px] text-ink ring-1 ring-black/[0.06]"
            aria-label="Filter by Skill Card"
          >
            <option value="">All cards</option>
            {cardOptions.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        )}
      </div>

      {events === null ? (
        <div className="flex items-center gap-2 py-16 text-sm text-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading activity
        </div>
      ) : error ? (
        <p className="py-16 text-sm text-ink-secondary">{error}</p>
      ) : visible.length === 0 ? (
        <div className="float-card px-5 py-12 text-center">
          <ScrollText className="mx-auto h-5 w-5 text-ink-muted" />
          <p className="mt-3 text-sm font-medium text-ink">No activity yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">
            Ask a question, or use TeamCheatSheet from Claude. The question,
            answer, model, and sources show up here.
          </p>
        </div>
      ) : (
        <ul className="float-card divide-y divide-black/[0.04] overflow-hidden">
          {visible.map((event) => (
            <li key={event.id}>
              <Link
                href={`/activity/${event.id}`}
                className="block px-4 py-3 transition hover:bg-surface-subtle"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-ink ring-1 ring-black/[0.05]">
                    {kindLabel(event.kind)}
                  </span>
                  {event.toolName && event.kind === "mcp" && (
                    <span className="text-[11px] text-ink-muted">
                      {event.toolName}
                    </span>
                  )}
                  {event.modelId && (
                    <span className="text-[11px] text-ink-muted">
                      {event.modelId}
                    </span>
                  )}
                  <span className="text-[11px] text-ink-muted">
                    {new Date(event.createdAt).toLocaleString()}
                  </span>
                  {event.status === "error" && (
                    <span className="text-[11px] font-medium text-red-700">
                      Error
                    </span>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-ink">
                  {headline(event)}
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  {event.actorName || "Anonymous"}
                  {event.cardTitles.length > 0
                    ? ` · ${event.cardTitles.join(", ")}`
                    : ""}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
