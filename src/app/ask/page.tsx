/**
 * @title Multi-Card Grounded Q&A Workspace
 * @notice Attio-inspired Q&A workspace combining authorized Skill Cards and syncing them with Claude, ChatGPT, or Copilot.
 */
"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  Send,
  LayoutGrid,
  CheckSquare,
  Square,
  Sparkles,
  Plug,
  Copy,
  Check,
  Loader2,
  X,
  Plus,
} from "lucide-react";
import { CapabilityCard } from "@/lib/types";
import { remoteDataReducer } from "@/lib/state/machines";
import { FormattedText } from "@/components/ui/formatted-text";

interface McpSyncBundle {
  mcpEndpointUrl: string;
  claudeDesktopConfigJson: string;
  activeCardsCount: number;
  recommendedConnectors: Array<{
    cardTitle: string;
    name: string;
    requirement: "required" | "optional";
    resources: string[];
    whyNeeded: string;
  }>;
  portableInstructionsPack: string;
}

function AskWorkspaceContent() {
  const { status: authStatus } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialCardId = searchParams.get("cardId");
  const initialQuestion = searchParams.get("q");

  const [catalog, dispatchCatalog] = useReducer(
    remoteDataReducer<CapabilityCard[]>,
    { status: "loading" },
  );
  const loadingCards = catalog.status === "loading";
  const cards = catalog.status === "ready" ? catalog.data : [];
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [input, setInput] = useState("");

  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [mcpBundle, setMcpBundle] = useState<McpSyncBundle | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const autoSentRef = useRef(false);

  useEffect(() => {
    if (authStatus === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (authStatus === "authenticated") {
      fetch("/api/cards")
        .then((r) => r.json())
        .then((d) => {
          const all: CapabilityCard[] = [
            ...(d.ownedCards || []),
            ...(d.sharedCards || []).map(
              (s: { card: CapabilityCard }) => s.card,
            ),
          ];
          dispatchCatalog({ type: "ready", data: all });
          if (initialCardId && all.some((c) => c.id === initialCardId)) {
            setSelectedCardIds([initialCardId]);
          } else {
            setSelectedCardIds(all.map((c) => c.id));
          }
        })
        .catch(() => dispatchCatalog({ type: "ready", data: [] }));
    }
  }, [authStatus, router, initialCardId]);

  const selectedCardIdsRef = useRef<string[]>([]);
  selectedCardIdsRef.current = selectedCardIds;

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/qa/chat",
        body: () => ({
          selectedCardIds: selectedCardIdsRef.current,
        }),
      }),
    [],
  );

  const {
    messages,
    sendMessage,
    status: chatStatus,
  } = useChat({
    transport,
  });

  useEffect(() => {
    if (
      !loadingCards &&
      initialQuestion &&
      !autoSentRef.current &&
      selectedCardIds.length > 0 &&
      chatStatus === "ready"
    ) {
      autoSentRef.current = true;
      sendMessage({ text: initialQuestion });
    }
  }, [loadingCards, initialQuestion, selectedCardIds, chatStatus, sendMessage]);

  const openSyncDrawer = async () => {
    setSyncModalOpen(true);
    if (!mcpBundle) {
      const res = await fetch("/api/mcp");
      if (res.ok) {
        setMcpBundle(await res.json());
      }
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const toggleCard = (id: string) => {
    setSelectedCardIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const activeCards = cards.filter((c) => selectedCardIds.includes(c.id));
  const starterQuestions = activeCards
    .flatMap((c) =>
      c.exampleQuestions.map((eq) => ({
        id: `${c.id}-${eq.id}`,
        department: c.teamName || c.department,
        cardTitle: c.title,
        question: eq.question,
      })),
    )
    .slice(0, 6);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="grid gap-5 lg:grid-cols-12">
        <aside className="space-y-4 lg:col-span-4">
          <div className="float-card overflow-hidden">
            <div className="border-b border-black/[0.04] flex items-center justify-between px-4 py-2.5">
              <div className="flex items-center gap-2">
                <LayoutGrid className="h-3.5 w-3.5 text-brand-600" />
                <h2 className="text-xs font-semibold text-ink">
                  Active Cards ({selectedCardIds.length}/{cards.length})
                </h2>
              </div>
              {cards.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedCardIds(
                      selectedCardIds.length === cards.length
                        ? [cards[0].id]
                        : cards.map((c) => c.id),
                    )
                  }
                  className="text-[11px] font-semibold text-brand-700 hover:underline"
                >
                  {selectedCardIds.length === cards.length
                    ? "Select One"
                    : "Combine All"}
                </button>
              )}
            </div>

            <div className="p-4">
              <p className="text-xs text-ink-muted">
                Enable multiple cards across teams to answer cross-functional
                questions.
              </p>

              {cards.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-black/[0.12] bg-surface-subtle p-4 text-center text-xs text-ink-secondary">
                  <p>You do not have any active Skill Cards yet.</p>
                  <Link
                    href="/cards/new"
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 font-semibold text-white hover:bg-brand-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create a Card
                  </Link>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {cards.map((card) => {
                    const checked = selectedCardIds.includes(card.id);
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => toggleCard(card.id)}
                        className={`flex w-full items-start gap-2.5 rounded-lg border p-3 text-left transition ${
                          checked
                            ? "border-brand-600 bg-brand-50/50"
                            : "border-black/[0.06] bg-surface opacity-70 hover:opacity-100"
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                        ) : (
                          <Square className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                        )}
                        <div>
                          <div className="text-xs font-semibold text-ink">
                            {card.title}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            {card.teamName || card.department} ·{" "}
                            {card.ownerName}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={openSyncDrawer}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-black/[0.12] bg-surface px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface-subtle"
              >
                <Plug className="h-3.5 w-3.5 text-brand-600" />
                Use in Claude, ChatGPT, or Copilot
              </button>
            </div>
          </div>
        </aside>

        <section className="float-card flex h-[660px] flex-col justify-between overflow-hidden lg:col-span-8">
          <div className="border-b border-black/[0.04] flex items-center justify-between px-5 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Sparkles className="h-3.5 w-3.5 text-brand-600" />
              Grounded Q&amp;A
            </span>
            <span className="font-mono text-[11px] text-ink-muted">
              {activeCards.length} card{activeCards.length === 1 ? "" : "s"}{" "}
              active
            </span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <div className="space-y-5 py-3">
                <div>
                  <h1 className="text-lg font-bold text-ink">
                    Ask across your active Skill Cards
                  </h1>
                  <p className="mt-1 text-xs text-ink-secondary">
                    Plain-English answers citing each card and maintainer while
                    respecting your tool permissions.
                  </p>
                </div>

                {starterQuestions.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-ink-secondary">
                      Starter questions from your active cards:
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {starterQuestions.map((sq) => (
                        <button
                          key={sq.id}
                          type="button"
                          onClick={() => sendMessage({ text: sq.question })}
                          className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/60 p-3.5 text-left transition hover:border-brand-500 hover:bg-brand-50/40"
                        >
                          <span className="text-[10px] font-semibold tracking-wider text-brand-700 uppercase">
                            {sq.department}
                          </span>
                          <div className="mt-1 text-xs font-semibold leading-snug text-ink">
                            “{sq.question}”
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              messages.map((m) => {
                const text = (m.parts || [])
                  .filter(
                    (p): p is { type: "text"; text: string } =>
                      p.type === "text",
                  )
                  .map((p) => p.text)
                  .join("");
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl p-4 ${
                      m.role === "user"
                        ? "ml-10 bg-ink text-sm text-white"
                        : "mr-4 border border-black/[0.06] bg-surface-subtle"
                    }`}
                  >
                    <div
                      className={`mb-1 text-[11px] font-semibold ${
                        m.role === "user" ? "text-stone-300" : "text-brand-700"
                      }`}
                    >
                      {m.role === "user"
                        ? "You"
                        : `TeamCheatSheet Q&A (${activeCards.length} active card${activeCards.length === 1 ? "" : "s"})`}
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
                Checking your active cards and tool access...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                !input.trim() ||
                chatStatus !== "ready" ||
                selectedCardIds.length === 0
              )
                return;
              sendMessage({ text: input.trim() });
              setInput("");
            }}
            className="border-t border-black/[0.06] bg-surface p-4"
          >
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  selectedCardIds.length === 0
                    ? "Create or select at least one Skill Card on the left..."
                    : "Ask a question in plain English..."
                }
                disabled={selectedCardIds.length === 0}
                className="flex-1 rounded-lg border border-black/[0.12] bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={
                  !input.trim() ||
                  chatStatus !== "ready" ||
                  selectedCardIds.length === 0
                }
                className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-700 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Ask
              </button>
            </div>
          </form>
        </section>
      </div>

      {syncModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl ring-1 ring-black/[0.06] bg-surface shadow-2xl">
            <div className="border-b border-black/[0.04] flex items-start justify-between px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-ink">
                  Use Active Cards in Claude, ChatGPT &amp; Copilot
                </h3>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Connect once so your work AI knows which tools to check and
                  stays synced when cards update.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6">
              {!mcpBundle ? (
                <div className="py-8 text-center text-xs text-ink-muted">
                  Loading personal connection...
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle p-4">
                    <div className="text-xs font-semibold text-ink">
                      1. Recommended Tool Connectors
                    </div>
                    <div className="mt-2.5 space-y-2">
                      {mcpBundle.recommendedConnectors.length === 0 ? (
                        <p className="text-xs text-ink-muted">
                          No external tool connectors configured on your active
                          cards yet.
                        </p>
                      ) : (
                        mcpBundle.recommendedConnectors.map((rc, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl ring-1 ring-black/[0.06] bg-surface p-3 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-ink">
                                {rc.name} ({rc.requirement})
                              </span>
                              <span className="text-[11px] text-ink-muted">
                                {rc.cardTitle}
                              </span>
                            </div>
                            {rc.resources.length > 0 && (
                              <div className="mt-1 font-mono text-[11px] text-brand-700">
                                {rc.resources.join(", ")}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4">
                    <div className="text-xs font-semibold text-ink">
                      2. Live Remote MCP URL (Claude &amp; ChatGPT Connectors)
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      Add this personal URL in Custom MCP Connectors to expose
                      all {mcpBundle.activeCardsCount} authorized cards live:
                    </p>
                    <div className="mt-2.5 flex gap-2">
                      <input
                        readOnly
                        value={mcpBundle.mcpEndpointUrl}
                        className="flex-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          copyText("url", mcpBundle.mcpEndpointUrl)
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                      >
                        {copiedKey === "url" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === "url" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl ring-1 ring-black/[0.06] p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-ink">
                          3. Copy Setup Pack (Projects, Custom GPTs &amp;
                          Copilot)
                        </div>
                        <p className="text-xs text-ink-muted">
                          Portable instructions containing your card context and
                          rules.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText("pack", mcpBundle.portableInstructionsPack)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-subtle"
                      >
                        {copiedKey === "pack" ? (
                          <Check className="h-3.5 w-3.5 text-brand-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === "pack" ? "Copied" : "Copy Pack"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AskPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-sm text-ink-muted">
          Loading Q&amp;A...
        </div>
      }
    >
      <AskWorkspaceContent />
    </Suspense>
  );
}
