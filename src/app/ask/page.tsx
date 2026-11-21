/**
 * @title Multi-Card Grounded Q&A Workspace
 * @notice Lets employees combine authorized Capability Cards and sync them with Claude, ChatGPT, or Copilot.
 */
"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  Send,
  Layers,
  CheckSquare,
  Square,
  Sparkles,
  Plug,
  Copy,
  Check,
  Loader2,
  X,
  Network,
} from "lucide-react";
import { CapabilityCard } from "@/lib/types";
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

/**
 * @notice Interactive Q&A workspace combining selected Capability Cards with Neo4j context filtering.
 */
function AskWorkspaceContent() {
  const { status: authStatus } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialCardId = searchParams.get("cardId");
  const initialQuestion = searchParams.get("q");

  const [cards, setCards] = useState<CapabilityCard[]>([]);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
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
          setCards(all);
          if (initialCardId && all.some((c) => c.id === initialCardId)) {
            setSelectedCardIds([initialCardId]);
          } else {
            setSelectedCardIds(all.map((c) => c.id));
          }
          setLoadingCards(false);
        })
        .catch(() => setLoadingCards(false));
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
        department: c.department,
        cardTitle: c.title,
        question: eq.question,
      })),
    )
    .slice(0, 6);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">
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
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  {selectedCardIds.length === cards.length
                    ? "Select One"
                    : "Combine All"}
                </button>
              )}
            </div>

            <p className="mt-1 text-xs text-slate-500">
              Enable multiple cards (e.g. Engineering + Legal + BD) to answer
              cross-team questions.
            </p>

            <div className="mt-4 space-y-2">
              {cards.map((card) => {
                const checked = selectedCardIds.includes(card.id);
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => toggleCard(card.id)}
                    className={`flex w-full items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                      checked
                        ? "border-indigo-500 bg-indigo-50/50"
                        : "border-slate-200 bg-white opacity-70 hover:opacity-100"
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {card.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {card.department} • {card.ownerName}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Network className="h-3.5 w-3.5 text-indigo-600" />
                Focused Neo4j Context
              </div>
              <p className="mt-1 text-[11px] leading-relaxed">
                Vector and relationship links retrieve only the concepts, rules,
                and tools relevant to each question.
              </p>
            </div>

            <button
              type="button"
              onClick={openSyncDrawer}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
            >
              <Plug className="h-4 w-4 text-indigo-600" />
              Use in Claude, ChatGPT, or Copilot
            </button>
          </div>
        </aside>

        <section className="flex h-[680px] flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-8">
          <div className="space-y-4 overflow-y-auto pr-2">
            {messages.length === 0 ? (
              <div className="space-y-5 py-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                    <Sparkles className="h-3.5 w-3.5" />
                    Grounded Q&amp;A
                  </span>
                  <h1 className="mt-2 text-xl font-bold text-slate-900">
                    Ask across your active Capability Cards
                  </h1>
                  <p className="mt-1 text-xs text-slate-500">
                    Plain-English answers citing each card and maintainer while
                    respecting your tool permissions.
                  </p>
                </div>

                {activeCards.length >= 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      sendMessage({
                        text: "Why is onboarding our new banking partner (Acme Regional Bank) taking longer than expected across Engineering, Legal, and Business Development?",
                      })
                    }
                    className="w-full rounded-2xl border-2 border-indigo-200 bg-indigo-50/70 p-4 text-left transition hover:border-indigo-400"
                  >
                    <div className="text-[11px] font-bold tracking-wider text-indigo-700 uppercase">
                      Cross-Team Example
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      “Why is onboarding our new banking partner taking longer
                      than expected across Engineering, Legal, and Business
                      Development?”
                    </div>
                  </button>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Starter Questions:
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {starterQuestions.map((sq) => (
                      <button
                        key={sq.id}
                        type="button"
                        onClick={() => sendMessage({ text: sq.question })}
                        className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40"
                      >
                        <span className="text-[10px] font-bold text-indigo-600 uppercase">
                          {sq.department}
                        </span>
                        <div className="mt-1 text-xs font-semibold leading-snug text-slate-900">
                          “{sq.question}”
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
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
                    className={`rounded-2xl p-4 ${
                      m.role === "user"
                        ? "ml-10 bg-slate-900 text-sm text-white"
                        : "mr-4 border border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div
                      className={`mb-1 text-[11px] font-semibold ${
                        m.role === "user" ? "text-slate-300" : "text-indigo-600"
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
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                Checking Neo4j concepts and tool permissions...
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
            className="mt-4 border-t border-slate-100 pt-3"
          >
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  selectedCardIds.length === 0
                    ? "Select at least one Capability Card on the left..."
                    : "Ask a question in plain English..."
                }
                disabled={selectedCardIds.length === 0}
                className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={
                  !input.trim() ||
                  chatStatus !== "ready" ||
                  selectedCardIds.length === 0
                }
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                Ask
              </button>
            </div>
          </form>
        </section>
      </div>

      {syncModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Use Active Cards in Claude, ChatGPT &amp; Copilot
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Connect once so your work AI knows which tools to check and
                  stays synced when cards update.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!mcpBundle ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Loading personal connection...
              </div>
            ) : (
              <div className="space-y-5">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs font-bold text-slate-900">
                    1. Recommended Tool Connectors
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {mcpBundle.recommendedConnectors.map((rc, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-white p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            {rc.name} ({rc.requirement})
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {rc.cardTitle}
                          </span>
                        </div>
                        {rc.resources.length > 0 && (
                          <div className="mt-1 font-mono text-[11px] text-indigo-700">
                            {rc.resources.join(", ")}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
                  <div className="text-xs font-bold text-slate-900">
                    2. Live Remote MCP URL (Claude &amp; ChatGPT Connectors)
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Add this personal URL in Custom MCP Connectors to expose all{" "}
                    {mcpBundle.activeCardsCount} authorized cards live:
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <input
                      readOnly
                      value={mcpBundle.mcpEndpointUrl}
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => copyText("url", mcpBundle.mcpEndpointUrl)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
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

                <div className="rounded-2xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        3. Copy Setup Pack (Projects, Custom GPTs &amp; Copilot)
                      </div>
                      <p className="text-xs text-slate-500">
                        Portable instructions containing your card context and
                        rules.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText("pack", mcpBundle.portableInstructionsPack)
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      {copiedKey === "pack" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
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
      )}
    </div>
  );
}

/**
 * @notice Q&A route entry point wrapped in `Suspense`.
 */
export default function AskPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-sm text-slate-500">
          Loading Q&amp;A...
        </div>
      }
    >
      <AskWorkspaceContent />
    </Suspense>
  );
}
