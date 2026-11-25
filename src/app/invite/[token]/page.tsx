/**
 * @title Zero-Setup Card Invitation Page
 * @notice Lets invited teammates accept a Skill Card in one click and immediately access everything configured by the card creator.
 */
"use client";

import { use, useEffect, useReducer, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Lock,
  Plug,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { getDepartmentBadgeClasses } from "@/lib/catalog/templates-and-tools";
import { acceptableResourceReducer } from "@/lib/state/machines";
import {
  CardSkill,
  CardSystemPrompt,
  CardToolConnector,
  Department,
  ExampleQuestion,
} from "@/lib/types";

interface InvitePageData {
  invitation: {
    id: string;
    token: string;
    cardId: string;
    cardTitle: string;
    cardDepartment: Department;
    invitedEmail: string;
    invitedName?: string;
    invitedByName: string;
    status: "pending" | "accepted" | "revoked";
    activated: boolean;
  };
  signedInEmail: string | null;
  emailMatches: boolean;
  personalMcpToken: string | null;
  creatorConnections: Record<
    string,
    { creatorConnected: boolean; accountLabel: string | null }
  >;
  cardPreview: {
    id: string;
    title: string;
    department: Department;
    tagline: string;
    summary: string;
    ownerName: string;
    ownerEmail: string;
    ownerRole: string;
    toolConnectors: CardToolConnector[];
    skillsCount: number;
    systemPromptsCount: number;
    skills: CardSkill[];
    systemPrompts: CardSystemPrompt[];
    exampleQuestions: ExampleQuestion[];
  };
}

export default function ZeroSetupInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const { status: authStatus } = useSession();

  const [inviteView, dispatchInvite] = useReducer(
    acceptableResourceReducer<InvitePageData>,
    { status: "loading" },
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadInvite = async () => {
    dispatchInvite({ type: "load" });
    const res = await fetch(`/api/invitations/${token}`);
    const json = await res.json();
    if (!res.ok) {
      dispatchInvite({
        type: "unavailable",
        message: json.error || "Invitation could not be loaded.",
      });
      return;
    }
    dispatchInvite({ type: "ready", data: json });
  };

  useEffect(() => {
    loadInvite();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, authStatus]);

  const handleAcceptInvite = async () => {
    if (inviteView.status !== "ready" || inviteView.accept === "accepting") {
      return;
    }
    dispatchInvite({ type: "accept" });
    try {
      const res = await fetch(`/api/invitations/${token}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accept: true, activated: true }),
      });
      if (res.ok) {
        await loadInvite();
      } else {
        const errJson = await res.json();
        dispatchInvite({
          type: "accept-failed",
          message: errJson.error || "Failed to accept invitation.",
        });
      }
    } catch {
      dispatchInvite({
        type: "accept-failed",
        message: "Network error while accepting invitation.",
      });
    }
  };

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  if (inviteView.status === "loading") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <div className="h-56 animate-pulse rounded-2xl bg-surface-subtle" />
      </div>
    );
  }

  if (inviteView.status === "unavailable") {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="float-card p-6 text-center">
          <ShieldAlert className="mx-auto h-7 w-7 text-clay-600" />
          <h1 className="mt-3 text-base font-semibold text-ink">
            Invitation Unavailable
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            {inviteView.message}
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex rounded-full bg-ink px-4 py-2 text-xs font-medium text-white"
          >
            Back to Workspace
          </Link>
        </div>
      </div>
    );
  }

  const {
    invitation,
    signedInEmail,
    emailMatches,
    personalMcpToken,
    creatorConnections,
    cardPreview,
  } = inviteView.data;
  const accepting = inviteView.accept === "accepting";
  const acceptError = inviteView.accept === "error" ? inviteView.message : null;

  const isAccepted = invitation.status === "accepted";
  const mcpUrl =
    typeof window !== "undefined" && personalMcpToken
      ? `${window.location.origin}/api/mcp?token=${personalMcpToken}`
      : "";

  const callbackTarget = `/invite/${token}`;

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-10 sm:px-6">
      <div className="float-card overflow-hidden">
        <div className="border-b border-black/[0.04] flex items-center justify-between px-6 py-3">
          <span className="text-xs font-semibold text-ink">
            Skill Card Shared With You
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${getDepartmentBadgeClasses(
              cardPreview.department,
            )}`}
          >
            {cardPreview.department}
          </span>
        </div>

        <div className="space-y-5 p-6 sm:p-8">
          <div>
            <p className="text-xs text-ink-secondary">
              <strong className="font-semibold text-ink">
                {cardPreview.ownerName}
              </strong>{" "}
              ({cardPreview.ownerRole}) shared a ready-to-use Skill Card with{" "}
              <strong className="font-semibold text-ink">
                {invitation.invitedEmail}
              </strong>
              .
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">
              {cardPreview.title}
            </h1>
            <p className="mt-1.5 text-sm text-ink-secondary">
              {cardPreview.summary}
            </p>
          </div>

          {acceptError && (
            <div className="rounded-lg border border-clay-200 bg-clay-50 px-3.5 py-2.5 text-xs font-medium text-clay-700">
              {acceptError}
            </div>
          )}

          {/* Zero-Setup Promise */}
          <div className="rounded-xl border border-sage-200 bg-sage-50/50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-sage-800">
              <CheckCircle2 className="h-4 w-4 text-sage-600" />
              Zero configuration needed on your end
            </div>
            <p className="mt-1 text-xs text-ink-secondary">
              {cardPreview.ownerName} has already configured this card&apos;s
              connected sources
              {cardPreview.skillsCount + cardPreview.systemPromptsCount > 0
                ? `, ${cardPreview.skillsCount} AI Skill(s), and ${cardPreview.systemPromptsCount} System Prompt(s)`
                : ""}
              . Once you accept, everything works immediately.
            </p>
          </div>

          {/* Auth Check vs 1-Click Accept */}
          {!signedInEmail ? (
            <div className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Lock className="h-4 w-4 text-ink-muted" />
                Sign in as {invitation.invitedEmail} to open this card
              </div>
              <p className="mt-1 text-xs text-ink-secondary">
                Sign in or create an account in one click with Google, GitHub,
                or your work email.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Link
                  href={`/login?callbackUrl=${encodeURIComponent(callbackTarget)}&email=${encodeURIComponent(invitation.invitedEmail)}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-medium text-white hover:opacity-90"
                >
                  Sign in to Accept
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href={`/signup?callbackUrl=${encodeURIComponent(callbackTarget)}&email=${encodeURIComponent(invitation.invitedEmail)}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full ring-1 ring-black/[0.12] bg-surface px-4 text-xs font-medium text-ink hover:bg-surface-subtle"
                >
                  Create Account
                </Link>
              </div>
            </div>
          ) : !emailMatches ? (
            <div className="rounded-xl border border-clay-200 bg-clay-50 p-4 text-xs text-clay-800">
              You are signed in as <strong>{signedInEmail}</strong>, while this
              private card invite was sent to{" "}
              <strong>{invitation.invitedEmail}</strong>. Sign in with{" "}
              {invitation.invitedEmail} to unlock it.
            </div>
          ) : !isAccepted ? (
            <div className="space-y-4">
              {cardPreview.toolConnectors.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-ink">
                    Included Connected Sources &amp; Skills
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {cardPreview.toolConnectors.map((conn) => {
                      const creatorConn = creatorConnections[conn.id];
                      return (
                        <div
                          key={conn.id}
                          className="flex items-center justify-between rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/50 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-ink">
                              {conn.name}
                            </div>
                            {conn.resources.length > 0 && (
                              <div className="truncate text-[11px] text-ink-muted">
                                {conn.resources.join(", ")}
                              </div>
                            )}
                          </div>
                          <span className="ml-2 shrink-0 rounded-full bg-sage-100 px-2 py-0.5 text-[10px] font-semibold text-sage-700">
                            {creatorConn?.creatorConnected
                              ? "Live"
                              : "Included"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={accepting}
                onClick={handleAcceptInvite}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
              >
                {accepting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Activating Card...
                  </>
                ) : (
                  <>
                    Accept &amp; Unlock Card
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          ) : (
            /* Accepted State: Immediate Access */
            <div className="space-y-4 border-t border-black/[0.06] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-sage-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Card Active in Your Workspace
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/ask?cardId=${cardPreview.id}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-medium text-white hover:opacity-90"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Ask a Question Now
                  </Link>
                  <Link
                    href={`/cards/${cardPreview.id}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full ring-1 ring-black/[0.12] bg-surface px-4 text-xs font-medium text-ink hover:bg-surface-subtle"
                  >
                    Open Full Card →
                  </Link>
                </div>
              </div>

              {mcpUrl && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle px-4 py-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-semibold text-ink">
                      <Plug className="h-3.5 w-3.5 text-brand-600" />
                      Use inside Claude or ChatGPT (Optional 1-Link Sync)
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-secondary">
                      Paste this single MCP URL into Claude or ChatGPT to query{" "}
                      {cardPreview.ownerName}&apos;s connected tools and skills
                      from your own chat.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText("mcp", mcpUrl)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full ring-1 ring-black/[0.12] bg-surface px-3 py-1.5 font-medium text-ink hover:bg-surface-subtle"
                  >
                    {copiedKey === "mcp" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-sage-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy MCP Link
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
