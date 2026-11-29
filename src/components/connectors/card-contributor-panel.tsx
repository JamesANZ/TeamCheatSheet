/**
 * @title Teammate context panel
 * @notice Lets someone in the same function connect the card's sources with the
 * same permission prompt, then append context only they know.
 */
"use client";

import { useState } from "react";
import { Loader2, Shield, Users } from "lucide-react";
import { planConnectorsForSignup } from "@/lib/catalog/role-connectors";
import { TOOL_CONNECTOR_CATALOG } from "@/lib/catalog/templates-and-tools";
import {
  CapabilityCard,
  ConnectionProviderKey,
  ToolKey,
} from "@/lib/types";

interface CardContributorPanelProps {
  card: CapabilityCard;
  isOwner: boolean;
  onAdded: () => Promise<void> | void;
  onOpenProvider: (provider: ConnectionProviderKey) => void;
}

export function CardContributorPanel({
  card,
  isOwner,
  onAdded,
  onOpenProvider,
}: CardContributorPanelProps) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [toolKey, setToolKey] = useState<ToolKey | "">(
    card.toolConnectors[0]?.toolKey || "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [pendingProvider, setPendingProvider] =
    useState<ConnectionProviderKey | null>(null);

  const asks = card.toolConnectors
    .map((connector) => {
      const plan = planConnectorsForSignup({
        department: String(card.department),
        whatYouDo: connector.name,
      });
      return plan.find((ask) => ask.toolKey === connector.toolKey) || null;
    })
    .filter((ask): ask is NonNullable<typeof ask> => Boolean(ask));

  const pendingAsk = asks.find((ask) => ask.provider === pendingProvider);

  const connect = (provider: ConnectionProviderKey, scopes: string[]) => {
    if (provider === "github") {
      const params = new URLSearchParams({
        returnTo: `/cards/${card.id}`,
        scopes: scopes.join(" "),
      });
      window.location.assign(`/api/connectors/github/oauth?${params.toString()}`);
      return;
    }
    if (provider === "google_drive") {
      window.location.assign(
        `/api/connectors/google/oauth?returnTo=${encodeURIComponent(`/cards/${card.id}`)}`,
      );
      return;
    }
    onOpenProvider(provider);
    setPendingProvider(null);
    setAccepted(false);
  };

  const submit = async () => {
    if (!title.trim() || !content.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/cards/${card.id}/contribute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          toolKey: toolKey || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not add your context.");
        return;
      }
      setTitle("");
      setContent("");
      await onAdded();
    } catch {
      setError("Network error while saving your context.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="float-card overflow-hidden">
      <div className="border-b border-black/[0.04] flex items-center gap-2 px-5 py-3">
        <Users className="h-4 w-4 text-brand-600" />
        <h2 className="text-xs font-semibold text-ink">
          {isOwner
            ? `Teammates in ${card.department} can connect and add context`
            : `Add your context to this ${card.department} card`}
        </h2>
      </div>
      <div className="space-y-4 p-5">
        <p className="text-xs leading-relaxed text-ink-secondary">
          {isOwner
            ? "Anyone in your organisation with the same function can connect the sources on this card with their own account and append what they know. Their login stays theirs."
            : "Connect the same sources with your own account, then add the context the owner does not have. You only grant the permissions listed here."}
        </p>

        {asks.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {asks.map((ask) => {
              const meta = TOOL_CONNECTOR_CATALOG[ask.toolKey];
              return (
                <div
                  key={ask.toolKey}
                  className="rounded-xl ring-1 ring-black/[0.06] p-3 text-xs"
                >
                  <div className="font-semibold text-ink">{meta.name}</div>
                  <ul className="mt-1 space-y-1 text-[11px] text-ink-secondary">
                    {ask.permissions.map((perm) => (
                      <li key={perm.scope}>
                        <span className="font-semibold text-ink">{perm.label}.</span>{" "}
                        {perm.detail}
                      </li>
                    ))}
                  </ul>
                  {ask.provider && (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingProvider(ask.provider);
                        setAccepted(false);
                      }}
                      className="mt-2 inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      <Shield className="h-3 w-3" />
                      Connect with these permissions
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {(card.contributors || []).length > 0 && (
          <p className="text-[11px] text-ink-muted">
            Context added by{" "}
            {(card.contributors || []).map((c) => c.name).join(", ")}.
          </p>
        )}

        <div className="space-y-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What this note answers"
            className="w-full rounded-xl border border-black/[0.08] px-3 py-2 text-xs"
          />
          <textarea
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="The extra context teammates should get from your access"
            className="w-full rounded-xl border border-black/[0.08] px-3 py-2 text-xs"
          />
          {card.toolConnectors.length > 0 && (
            <select
              value={toolKey}
              onChange={(e) => setToolKey(e.target.value as ToolKey)}
              className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs"
            >
              {card.toolConnectors.map((connector) => (
                <option key={connector.id} value={connector.toolKey}>
                  About {connector.name}
                </option>
              ))}
            </select>
          )}
          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
          <button
            type="button"
            disabled={busy || !title.trim() || !content.trim()}
            onClick={submit}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Add context to this card
          </button>
        </div>
      </div>

      {pendingAsk && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <div className="text-sm font-bold text-ink">
              Permissions for {TOOL_CONNECTOR_CATALOG[pendingAsk.toolKey].name}
            </div>
            <ul className="mt-3 space-y-2">
              {pendingAsk.permissions.map((perm) => (
                <li
                  key={perm.scope}
                  className="rounded-xl border border-black/[0.06] px-3 py-2 text-xs"
                >
                  <div className="font-semibold">{perm.label}</div>
                  <p className="mt-0.5 text-ink-secondary">{perm.detail}</p>
                </li>
              ))}
            </ul>
            <label className="mt-4 flex items-start gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="mt-0.5"
              />
              Request only these permissions on my account.
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingProvider(null)}
                className="rounded-full border border-black/[0.08] px-3 py-1.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!accepted || !pendingAsk.provider}
                onClick={() =>
                  pendingAsk.provider &&
                  connect(pendingAsk.provider, pendingAsk.oauthScopes)
                }
                className="rounded-full bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
