/**
 * @title Work domain email proof
 * @notice Asks for a mailbox on the company domain and checks the 6-digit code sent there.
 */
"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";

export function DomainEmailProof({
  domain,
  currentDomain,
}: {
  domain: string;
  /** Domain already saved on this organisation. Keeping it does not ask for a new code. */
  currentDomain?: string;
}) {
  const cleanDomain = domain.trim().toLowerCase().replace(/^@/, "");
  const savedDomain = (currentDomain || "")
    .trim()
    .toLowerCase()
    .replace(/^@/, "");
  const unchanged = Boolean(cleanDomain) && cleanDomain === savedDomain;

  const [provenEmails, setProvenEmails] = useState<string[]>([]);
  const [email, setEmail] = useState("");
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

  useEffect(() => {
    setPhase("edit");
    setCode("");
    setMessage(null);
    setError(null);
    const match = provenEmails.find((item) => item.endsWith(`@${cleanDomain}`));
    setEmail(match || "");
  }, [cleanDomain, provenEmails]);

  if (!cleanDomain || !cleanDomain.includes(".") || unchanged) return null;

  if (
    [
      "gmail.com",
      "googlemail.com",
      "yahoo.com",
      "hotmail.com",
      "outlook.com",
      "live.com",
      "icloud.com",
      "proton.me",
      "protonmail.com",
    ].includes(cleanDomain)
  ) {
    return (
      <p className="text-[11px] text-amber-800">
        Use your company domain. Personal inboxes such as gmail.com cannot be
        claimed.
      </p>
    );
  }

  const alreadyProven = provenEmails.some((item) =>
    item.endsWith(`@${cleanDomain}`),
  );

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
          email: email.trim(),
          domain: cleanDomain,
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
          email: email.trim(),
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

  if (alreadyProven || phase === "verified") {
    const shown =
      provenEmails.find((item) => item.endsWith(`@${cleanDomain}`)) ||
      email.trim();
    return (
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {shown} can receive mail at @{cleanDomain}.
      </p>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-[11px] leading-relaxed text-slate-500">
        We email a 6-digit code to an address at @{cleanDomain}. That confirms
        you can receive mail there before teammates can join with it.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={`you@${cleanDomain}`}
          className="min-w-[180px] flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        <button
          type="button"
          disabled={busy !== null || !email.trim()}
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
      </div>
      {phase === "sent" && (
        <div className="flex flex-wrap gap-2">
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
        </div>
      )}
      {message && <p className="text-[11px] text-slate-600">{message}</p>}
      {error && <p className="text-[11px] text-rose-700">{error}</p>}
    </div>
  );
}
