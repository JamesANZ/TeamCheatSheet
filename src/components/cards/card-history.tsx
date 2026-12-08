/**
 * @title Skill Card history
 * @notice Shows each saved version, including attachment names, and lets the owner restore one.
 */
"use client";

import { useMemo, useState } from "react";
import {
  snapshotFromCard,
  snapshotsEqual,
  versionChangeLines,
} from "@/lib/cards/version-snapshot";
import type { CapabilityCard, CardVersion, ReferenceDoc } from "@/lib/types";

const EXCERPT_CHARS = 1200;

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function AttachmentExcerpt({ doc }: { doc: ReferenceDoc }) {
  const [open, setOpen] = useState(false);
  const text = doc.content || "";
  const clipped = text.length > EXCERPT_CHARS;
  const visible = clipped ? text.slice(0, EXCERPT_CHARS) : text;

  return (
    <div className="rounded-lg border border-black/[0.06] bg-surface px-3 py-2">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="text-left text-xs font-semibold text-ink hover:underline"
        aria-expanded={open}
      >
        {open ? "Hide" : "Show"} {doc.title || "Attachment"}
        <span className="ml-1 font-normal text-ink-muted">
          ({doc.docType || "notes"}, {text.length.toLocaleString()} characters)
        </span>
      </button>
      {open && (
        <div className="mt-2">
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-ink-secondary">
            {visible}
          </pre>
          {clipped && (
            <p className="mt-1 text-[10px] text-ink-muted">
              Showing the first {EXCERPT_CHARS.toLocaleString()} characters. The
              full text stays saved so you can restore this version.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function CardVersionHistory({
  card,
  versions,
  isOwner,
  onRestored,
}: {
  card: CapabilityCard;
  versions: CardVersion[];
  isOwner: boolean;
  onRestored: () => Promise<void>;
}) {
  const live = useMemo(() => snapshotFromCard(card), [card]);
  const ordered = useMemo(
    () => [...versions].sort((a, b) => b.version - a.version),
    [versions],
  );
  const [restoring, setRestoring] = useState<number | null>(null);
  const [blocked, setBlocked] = useState<Record<number, string>>({});

  const restore = async (version: number) => {
    setRestoring(version);
    try {
      const res = await fetch(`/api/cards/${card.id}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBlocked((current) => ({
          ...current,
          [version]:
            typeof data.error === "string"
              ? data.error
              : "Could not restore that version.",
        }));
        return;
      }
      await onRestored();
    } catch {
      setBlocked((current) => ({
        ...current,
        [version]: "Could not restore that version.",
      }));
    } finally {
      setRestoring(null);
    }
  };

  return (
    <div>
      <h2 className="text-sm font-bold text-ink">
        Versions ({ordered.length})
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
        Each save keeps the card text and attachments. Asking this card uses the
        current version.
      </p>
      {ordered.length === 0 ? (
        <p className="mt-3 text-xs text-ink-muted">No saved versions yet.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {ordered.map((ver) => {
            const older = ordered.find((item) => item.version < ver.version);
            const lines = versionChangeLines(
              ver.snapshot,
              older ? older.snapshot : null,
            );
            const isLive = snapshotsEqual(ver.snapshot, live);
            const docs = ver.snapshot.referenceDocs;
            const rejection = blocked[ver.version];
            return (
              <article
                key={ver.id}
                className="rounded-xl bg-surface-subtle/60 p-3.5 text-xs ring-1 ring-black/[0.06]"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-semibold text-ink">
                    Version {ver.version}
                    <span className="ml-2 font-normal text-ink-muted">
                      {ver.authorName}
                    </span>
                  </div>
                  <time className="text-ink-muted" dateTime={ver.createdAt}>
                    {formatWhen(ver.createdAt)}
                  </time>
                </div>
                <p className="mt-1 text-ink-secondary">{ver.changeSummary}</p>
                {lines.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-ink-secondary">
                    {lines.map((line, index) => (
                      <li key={`${ver.id}-${index}`}>{line}</li>
                    ))}
                  </ul>
                )}
                {docs && docs.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {docs.map((doc, index) => (
                      <AttachmentExcerpt
                        key={doc.id || `${doc.title}-${index}`}
                        doc={doc}
                      />
                    ))}
                  </div>
                )}
                {isLive &&
                ver.id ===
                  ordered.find((item) => snapshotsEqual(item.snapshot, live))
                    ?.id ? (
                  <p className="mt-2 font-medium text-emerald-800">
                    This is the version people get when they ask this card.
                  </p>
                ) : isLive ? (
                  <p className="mt-2 text-ink-muted">
                    This matches the current card.
                  </p>
                ) : (
                  isOwner && (
                    <div className="mt-2">
                      <button
                        type="button"
                        disabled={restoring !== null || Boolean(rejection)}
                        onClick={() => void restore(ver.version)}
                        className="rounded-full bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                      >
                        {restoring === ver.version
                          ? "Restoring..."
                          : "Use this version"}
                      </button>
                      {rejection && (
                        <p className="mt-1 text-[11px] text-rose-700">
                          {rejection}
                        </p>
                      )}
                    </div>
                  )
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
