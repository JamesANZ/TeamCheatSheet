/**
 * @title Activity detail
 * @notice Shows one Ask or MCP log: question, answer, model, and why each source was used.
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { FormattedText } from "@/components/ui/formatted-text";
import type { AuditEvent, AuditKind } from "@/lib/types";

function kindLabel(kind: AuditKind): string {
  if (kind === "ask") return "Ask";
  if (kind === "mcp") return "MCP";
  if (kind === "self_test") return "Self-test";
  if (kind === "card_review") return "Card review";
  return "Public Ask";
}

export default function ActivityDetailPage() {
  const params = useParams<{ id: string }>();
  const { status } = useSession();
  const router = useRouter();
  const [event, setEvent] = useState<AuditEvent | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  useEffect(() => {
    if (status !== "authenticated" || !params.id) return;
    let cancelled = false;
    fetch(`/api/audit/${params.id}`)
      .then(async (res) => {
        if (res.status === 404) {
          if (!cancelled) setMissing(true);
          return null;
        }
        if (!res.ok) throw new Error("Could not load this activity.");
        return (await res.json()) as { event: AuditEvent };
      })
      .then((body) => {
        if (!cancelled && body?.event) setEvent(body.event);
      })
      .catch(() => {
        if (!cancelled) setMissing(true);
      });
    return () => {
      cancelled = true;
    };
  }, [status, params.id]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <Link
        href="/activity"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-secondary hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Activity
      </Link>

      {!event && !missing && (
        <div className="flex items-center gap-2 py-16 text-sm text-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading
        </div>
      )}

      {missing && (
        <p className="py-16 text-sm text-ink-secondary">
          This activity is not available to you.
        </p>
      )}

      {event && (
        <article className="mt-4 space-y-4">
          <header>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
              <span className="rounded-full bg-surface px-2 py-0.5 font-medium text-ink ring-1 ring-black/[0.05]">
                {kindLabel(event.kind)}
              </span>
              {event.toolName && <span>{event.toolName}</span>}
              {event.modelId && <span>{event.modelId}</span>}
              <span>{new Date(event.createdAt).toLocaleString()}</span>
              {event.authMode && <span>{event.authMode}</span>}
            </div>
            <h1 className="mt-2 text-lg font-semibold text-ink">
              {event.question || event.toolName || "Activity"}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              {event.actorName || "Anonymous"}
              {event.actorEmail ? ` · ${event.actorEmail}` : ""}
              {event.cardTitles.length > 0
                ? ` · ${event.cardTitles.join(", ")}`
                : ""}
            </p>
          </header>

          {event.answer && (
            <section className="float-card px-4 py-4">
              <h2 className="text-xs font-semibold text-ink">Answer</h2>
              <div className="mt-2 text-sm text-ink">
                <FormattedText text={event.answer} />
              </div>
            </section>
          )}

          {event.errorMessage && (
            <section className="float-card px-4 py-4">
              <h2 className="text-xs font-semibold text-ink">Error</h2>
              <p className="mt-2 text-sm text-ink">{event.errorMessage}</p>
            </section>
          )}

          <section className="float-card overflow-hidden">
            <div className="border-b border-black/[0.04] px-4 py-3">
              <h2 className="text-xs font-semibold text-ink">
                Sources ({event.citations.length})
              </h2>
            </div>
            {event.citations.length === 0 ? (
              <p className="px-4 py-4 text-sm text-ink-secondary">
                No sources were recorded for this call.
              </p>
            ) : (
              <ul className="divide-y divide-black/[0.04]">
                {event.citations.map((citation) => (
                  <li key={citation.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                        {citation.kind.replaceAll("_", " ")}
                      </span>
                      <span className="text-sm font-medium text-ink">
                        {citation.label}
                      </span>
                      {citation.status && (
                        <span className="text-[11px] text-ink-muted">
                          {citation.status}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {citation.why}
                    </p>
                    {citation.summary && (
                      <p className="mt-1 line-clamp-4 text-xs text-ink-muted">
                        {citation.summary}
                      </p>
                    )}
                    {citation.url && (
                      <a
                        href={citation.url}
                        className="mt-1 inline-block text-xs text-brand-700 hover:underline"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {citation.url}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {event.userAgent && (
            <p className="text-xs text-ink-muted">Client: {event.userAgent}</p>
          )}
        </article>
      )}
    </div>
  );
}
