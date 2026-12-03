/**
 * @title Work email proof
 * @notice Confirms a company address by emailing a 6-digit code to that mailbox.
 * The organisation domain is the part after @. A connected account on that domain is already proven.
 */
"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import {
  emailDomain,
  parseCompanyMail,
  proofDestination,
} from "@/lib/auth/company-mail";

export function DomainEmailProof({
  value,
  savedDomain,
  accountEmail,
  onReady,
}: {
  /** Work email (you@company.com) or company domain (company.com). */
  value: string;
  /** Domain already saved on this organisation. Keeping it does not ask for a new code. */
  savedDomain?: string;
  /** Signed-in address. Used when the field is only a domain and this address is on it. */
  accountEmail?: string;
  /** False while a company address still needs its code. */
  onReady?: (ready: boolean) => void;
}) {
  const parsed = parseCompanyMail(value);
  const saved = (savedDomain || "").trim().toLowerCase().replace(/^@/, "");
  const unchanged = parsed.ok && parsed.domain === saved;

  const [provenEmails, setProvenEmails] = useState<string[]>([]);
  const [mailbox, setMailbox] = useState("");
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<"edit" | "sent" | "verified">("edit");
  const [busy, setBusy] = useState<"send" | "confirm" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/orgs/domain-verification")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.provenEmails)) return;
        setProvenEmails(data.provenEmails);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const knownDestination = parsed.ok
    ? proofDestination(parsed, accountEmail)
    : null;

  useEffect(() => {
    setPhase("edit");
    setCode("");
    setMessage(null);
    setError(null);
    setMailbox(knownDestination || "");
  }, [value, knownDestination]);

  const destination = knownDestination || mailbox.trim().toLowerCase();
  const destinationDomain = destination ? emailDomain(destination) : null;
  const alreadyProven =
    parsed.ok &&
    provenEmails.some((item) => emailDomain(item) === parsed.domain);
  const ready =
    !value.trim() ||
    unchanged ||
    (parsed.ok && (alreadyProven || phase === "verified"));

  useEffect(() => {
    onReady?.(ready);
  }, [onReady, ready]);

  if (!value.trim() || unchanged) return null;

  if (!parsed.ok) {
    if (parsed.reason === "invalid" && !value.includes(".")) return null;
    return (
      <p className="text-[11px] text-amber-800">
        {parsed.reason === "personal"
          ? "Personal inboxes such as gmail.com cannot be an organisation domain. Use a company address like you@company.com, or join with an invite code."
          : "Enter a company email such as you@company.com. The code is sent to that address."}
      </p>
    );
  }

  if (alreadyProven || phase === "verified") {
    const shown =
      provenEmails.find((item) => emailDomain(item) === parsed.domain) ||
      destination;
    return (
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {shown} confirms @{parsed.domain}. Teammates can connect, sign up with
        that domain, or join with an invite code.
      </p>
    );
  }

  const sendCode = async () => {
    setBusy("send");
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/orgs/domain-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          email: destination,
          domain: parsed.domain,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send the code.");
      if (data.alreadyVerified) {
        setProvenEmails((prev) =>
          prev.includes(data.email) ? prev : [...prev, data.email],
        );
        setPhase("verified");
        return;
      }
      setPhase("sent");
      setMessage(`Code sent to ${data.email}. It expires in 15 minutes.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code.");
    } finally {
      setBusy(null);
    }
  };

  const confirmCode = async () => {
    setBusy("confirm");
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/orgs/domain-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          email: destination,
          code,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "That code was not accepted.");
      setProvenEmails((prev) =>
        prev.includes(data.email) ? prev : [...prev, data.email],
      );
      setPhase("verified");
      setMessage(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "That code was not accepted.",
      );
    } finally {
      setBusy(null);
    }
  };

  const needsMailbox =
    !knownDestination || !destination || destinationDomain !== parsed.domain;

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-[11px] leading-relaxed text-slate-500">
        We email a 6-digit code to any address at @{parsed.domain}. That is how
        the domain is confirmed. Coworkers can also join with an invite code.
      </p>
      {needsMailbox ? (
        <input
          type="email"
          value={mailbox}
          onChange={(e) => setMailbox(e.target.value)}
          placeholder={`you@${parsed.domain}`}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
      ) : (
        <p className="text-[11px] font-semibold text-slate-700">
          Code goes to {destination}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={
            busy !== null || !destination || destinationDomain !== parsed.domain
          }
          onClick={sendCode}
          className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          {busy === "send" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : phase === "sent" ? (
            "Send again"
          ) : (
            "Email code"
          )}
        </button>
        {phase === "sent" && (
          <>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="6-digit code"
              className="w-32 rounded-xl border border-slate-300 px-3 py-2 text-xs tracking-[0.2em]"
            />
            <button
              type="button"
              disabled={busy !== null || code.length !== 6}
              onClick={confirmCode}
              className="rounded-xl bg-brand-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {busy === "confirm" ? "Checking..." : "Confirm code"}
            </button>
          </>
        )}
      </div>
      {message && <p className="text-[11px] text-slate-600">{message}</p>}
      {error && <p className="text-[11px] text-rose-700">{error}</p>}
    </div>
  );
}
