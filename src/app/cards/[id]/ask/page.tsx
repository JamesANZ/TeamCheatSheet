/**
 * @title Public shareable Ask chat for one Skill Card
 * @notice Outsiders can query a published public card without signing in.
 */
"use client";

import {
  FormEvent,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  ArrowLeft,
  Globe,
  Loader2,
  Paperclip,
  Send,
  Sparkles,
} from "lucide-react";
import {
  DocumentAttachments,
  type AttachedDocument,
} from "@/components/connectors/document-attachments";
import { FormattedText } from "@/components/ui/formatted-text";
import { CapabilityCard } from "@/lib/types";

function PublicCardAskContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const cardId = params.id;
  const initialQuestion = searchParams.get("q");

  const [card, setCard] = useState<CapabilityCard | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [guestDocs, setGuestDocs] = useState<AttachedDocument[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const autoSentRef = useRef(false);
  const guestDocsRef = useRef<AttachedDocument[]>([]);
  guestDocsRef.current = guestDocs;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetch(`/api/cards/${encodeURIComponent(cardId)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            data.error ||
              "This Skill Card is private or unavailable for public chat.",
          );
        }
        if (!cancelled) setCard(data.card as CapabilityCard);
      })
      .catch((error: Error) => {
        if (!cancelled) {
          setCard(null);
          setLoadError(error.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/qa/public-chat",
        body: () => ({
          cardId,
          guestAttachments: guestDocsRef.current.map((d) => ({
            title: d.title,
            content: d.content,
          })),
        }),
      }),
    [cardId],
  );

  const { messages, sendMessage, status: chatStatus } = useChat({ transport });

  useEffect(() => {
    if (
      !loading &&
      card &&
      initialQuestion &&
      !autoSentRef.current &&
      chatStatus === "ready"
    ) {
      autoSentRef.current = true;
      sendMessage({ text: initialQuestion });
    }
  }, [loading, card, initialQuestion, chatStatus, sendMessage]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!input.trim() || chatStatus !== "ready" || !card) return;
    sendMessage({ text: input.trim() });
    setInput("");
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading shared chat...
      </div>
    );
  }

  if (!card || loadError) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-lg font-bold text-ink">Chat unavailable</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          {loadError || "This Skill Card is not published for public Q&A yet."}
        </p>
        <Link
          href={`/cards/${cardId}`}
          className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to card
        </Link>
      </div>
    );
  }

  const starterQuestions = (card.exampleQuestions || []).slice(0, 4);
  const cardDocs = card.referenceDocs || [];
  const mcpServers = card.mcpServers || [];
  const liveMcp = mcpServers.some(
    (server) => server.enabled && server.transport === "http",
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/cards/${card.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {card.title}
        </Link>
        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          <Globe className="h-3 w-3" />
          Public shared chat
        </span>
      </div>

      <section className="float-card flex h-[min(720px,calc(100dvh-8rem))] min-h-96 flex-col overflow-hidden">
        <div className="border-b border-black/[0.04] px-5 py-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                Ask about {card.title}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">
                Grounded on this card
                {cardDocs.length > 0
                  ? ` and ${cardDocs.length} attached document${cardDocs.length === 1 ? "" : "s"}`
                  : ""}
                {liveMcp
                  ? ". Live MCP tools use the environment saved on the card, so you do not add keys"
                  : ""}
                . Maintained by {card.ownerName}.
              </p>
            </div>
          </div>
          {mcpServers.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {mcpServers.map((server) => (
                <span
                  key={server.id}
                  className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-800"
                >
                  {server.name || "MCP server"}
                  {server.enabled && server.transport === "http"
                    ? " · live"
                    : ""}
                </span>
              ))}
            </div>
          )}
          {cardDocs.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {cardDocs.slice(0, 6).map((doc) => (
                <span
                  key={doc.id}
                  className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-ink-secondary"
                >
                  {doc.title}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="space-y-4 py-2">
              <p className="text-sm text-ink-secondary">{card.summary}</p>
              {starterQuestions.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {starterQuestions.map((eq) => (
                    <button
                      key={eq.id}
                      type="button"
                      onClick={() => sendMessage({ text: eq.question })}
                      className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/60 p-3 text-left text-xs font-medium text-ink transition hover:bg-brand-50/40"
                    >
                      “{eq.question}”
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            messages.map((m) => {
              const text = (m.parts || [])
                .filter(
                  (p): p is { type: "text"; text: string } => p.type === "text",
                )
                .map((p) => p.text)
                .join("");
              return (
                <div
                  key={m.id}
                  className={`rounded-xl p-4 ${
                    m.role === "user"
                      ? "ml-8 bg-ink text-sm text-white"
                      : "mr-4 border border-black/[0.06] bg-surface-subtle"
                  }`}
                >
                  <div
                    className={`mb-1 text-[11px] font-semibold ${
                      m.role === "user" ? "text-stone-300" : "text-brand-700"
                    }`}
                  >
                    {m.role === "user" ? "You" : card.title}
                  </div>
                  {m.role === "user" ? (
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {text}
                    </p>
                  ) : (
                    <FormattedText text={text} />
                  )}
                </div>
              );
            })
          )}

          {(chatStatus === "submitted" || chatStatus === "streaming") && (
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
              {liveMcp
                ? "Reading the card and calling its MCP server..."
                : "Reading the shared card and documents..."}
            </div>
          )}
        </div>

        <div className="border-t border-black/[0.06] bg-surface p-4">
          {showAttach && (
            <div className="mb-3">
              <DocumentAttachments
                docs={guestDocs}
                onChange={setGuestDocs}
                compact
                heading="Extra attachments for this chat"
                hint="Optional. Added only for this conversation, not saved to the card."
              />
            </div>
          )}
          <form onSubmit={onSubmit} className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowAttach((value) => !value)}
              className={`inline-flex items-center justify-center rounded-lg border px-2.5 ${
                guestDocs.length > 0 || showAttach
                  ? "border-brand-300 bg-brand-50 text-brand-800"
                  : "border-black/[0.12] text-ink-muted hover:text-ink"
              }`}
              title="Attach documents"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask a question about this card..."
              className="flex-1 rounded-lg border border-black/[0.12] bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || chatStatus !== "ready"}
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Ask
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

export default function PublicCardAskPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading shared chat...
        </div>
      }
    >
      <PublicCardAskContent />
    </Suspense>
  );
}
