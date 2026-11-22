/**
 * @title Organisation Invite Acceptance Page
 * @notice Verifies recipient work identity and joins them to the invited Organisation and Teams.
 */
"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Building2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  Loader2,
} from "lucide-react";

interface OrgInvitePageData {
  invitation: {
    id: string;
    token: string;
    orgId: string;
    orgName: string;
    invitedEmail: string;
    invitedName?: string;
    orgRole: string;
    invitedByName: string;
    status: "pending" | "accepted" | "revoked";
  };
  organization: {
    id: string;
    name: string;
    description: string;
    memberCount: number;
  };
  teams: Array<{ id: string; name: string }>;
  signedInEmail: string | null;
  emailMatches: boolean;
}

export default function AcceptOrgInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const { status: authStatus } = useSession();
  const router = useRouter();

  const [data, setData] = useState<OrgInvitePageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/orgs/invitations/${token}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) {
          setError(json.error || "Organisation invitation unavailable.");
        } else {
          setData(json);
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Could not load invitation.");
        setLoading(false);
      });
  }, [token, authStatus]);

  const handleAccept = async () => {
    setAccepting(true);
    try {
      const res = await fetch(`/api/orgs/invitations/${token}`, {
        method: "POST",
      });
      if (res.ok) {
        router.push("/org");
        router.refresh();
      } else {
        const err = await res.json();
        setError(err.error || "Failed to accept invitation.");
        setAccepting(false);
      }
    } catch {
      setError("Network error while joining organisation.");
      setAccepting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <div className="h-56 animate-pulse rounded-3xl bg-slate-200" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">
          Invitation Unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Workspace
        </Link>
      </div>
    );
  }

  const { invitation, organization, teams, emailMatches, signedInEmail } = data;
  const callbackUrl = `/invite/org/${token}`;

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
          <Building2 className="h-3.5 w-3.5" />
          Organisation Invitation
        </div>

        <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
          Join {organization.name}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          <strong>{invitation.invitedByName}</strong> invited{" "}
          <strong>{invitation.invitedEmail}</strong> to join {organization.name}{" "}
          as <span className="capitalize">{invitation.orgRole}</span>.
        </p>

        {teams.length > 0 && (
          <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-xs">
            <div className="font-bold text-slate-800">Teams included:</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {teams.map((t) => (
                <span
                  key={t.id}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-800"
                >
                  {t.name}
                </span>
              ))}
            </div>
          </div>
        )}

        {!emailMatches ? (
          <div className="mt-6 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="space-y-3">
                <p className="text-xs text-amber-950">
                  Sign in or create an account as{" "}
                  <strong>{invitation.invitedEmail}</strong> to join this
                  organisation.{" "}
                  {signedInEmail
                    ? `(Currently signed in as ${signedInEmail}.)`
                    : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/signup?email=${encodeURIComponent(invitation.invitedEmail)}&callbackUrl=${encodeURIComponent(callbackUrl)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    Create Account
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href={`/login?email=${encodeURIComponent(invitation.invitedEmail)}&callbackUrl=${encodeURIComponent(callbackUrl)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    Sign In
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <button
              type="button"
              disabled={accepting}
              onClick={handleAccept}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {accepting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Accept &amp; Join {organization.name}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
