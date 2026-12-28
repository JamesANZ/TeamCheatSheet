/**
 * @title Organisation, Teams, Domain Auto-Join & Member Admin Page
 * @notice Full SaaS org management: domain matching (@company.com), invite codes, explicit invites, join approvals, and teams.
 */
"use client";

import { useEffect, useReducer, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Building2,
  Users,
  UserPlus,
  Plus,
  Trash2,
  Copy,
  Check,
  Settings,
  Shield,
  Loader2,
  CheckCircle2,
  XCircle,
  Link2,
  RefreshCw,
  Palette,
} from "lucide-react";
import {
  getDepartmentBadgeClasses,
  TOOL_CONNECTOR_CATALOG,
} from "@/lib/catalog/templates-and-tools";
import {
  DomainJoinPolicy,
  Organization,
  OrgInvitation,
  OrgJoinRequest,
  OrgRole,
  Team,
  ToolKey,
} from "@/lib/types";
import { orgActivityReducer } from "@/lib/state/machines";
import { DomainEmailProof } from "@/components/org/domain-email-proof";
import { OrgBrandingForm } from "@/components/org/org-branding-form";
import { parseCompanyMail } from "@/lib/auth/company-mail";

interface OrgBundleResponse {
  organization: Organization;
  myRole: OrgRole;
  teams: Team[];
  orgInvitations: OrgInvitation[];
  joinRequests: OrgJoinRequest[];
  cardCount: number;
}

export default function OrgManagementPage() {
  const { data: session, status } = useSession();
  const accountEmail = session?.user?.email || "";
  const router = useRouter();

  const [activity, dispatchActivity] = useReducer(orgActivityReducer, {
    status: "loading",
  });
  const loading = activity.status === "loading";
  const errorMsg = activity.status === "idle" ? activity.error : null;
  const joiningOrg = activity.status === "busy" && activity.task === "joining";
  const creatingOrg =
    activity.status === "busy" && activity.task === "creating-org";
  const creatingTeam =
    activity.status === "busy" && activity.task === "creating-team";
  const inviting = activity.status === "busy" && activity.task === "inviting";
  const savingSettings =
    activity.status === "busy" && activity.task === "saving-settings";
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<OrgBundleResponse | null>(null);
  const [pendingMyInvites, setPendingMyInvites] = useState<OrgInvitation[]>([]);
  const [workDomain, setWorkDomain] = useState<string | null>(null);
  const [domainMatchedOrgs, setDomainMatchedOrgs] = useState<
    Array<{
      id: string;
      name: string;
      matchSource?: "email_domain" | "github_org";
      matchedValue?: string;
      domainJoinPolicy: DomainJoinPolicy;
      memberCount: number;
      hasPendingRequest: boolean;
    }>
  >([]);

  const [tab, setTab] = useState<"members" | "teams" | "branding" | "settings">(
    "members",
  );
  const [noOrgMode, setNoOrgMode] = useState<"join" | "create">("join");
  const [showCreateOrgModal, setShowCreateOrgModal] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Join existing org inputs
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [requestOrgQuery, setRequestOrgQuery] = useState("");

  // Create org form
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgDesc, setNewOrgDesc] = useState("");
  const [newOrgDomain, setNewOrgDomain] = useState("");
  const [newOrgGithubOrg, setNewOrgGithubOrg] = useState("");
  const [newOrgDomainPolicy, setNewOrgDomainPolicy] =
    useState<DomainJoinPolicy>("auto_join");
  const [domainReady, setDomainReady] = useState(true);
  const [editDomainReady, setEditDomainReady] = useState(true);
  const claimedDomain = (raw: string) => {
    const parsed = parseCompanyMail(raw);
    return parsed.ok ? `@${parsed.domain}` : "@company.com";
  };

  // Create team form
  const [teamName, setTeamName] = useState("");
  const [teamDesc, setTeamDesc] = useState("");
  const [teamTools, setTeamTools] = useState<ToolKey[]>([]);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);

  // Invite member form
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<OrgRole>("member");
  const [inviteTeamIds, setInviteTeamIds] = useState<string[]>([]);

  // Settings form
  const [editOrgName, setEditOrgName] = useState("");
  const [editOrgDesc, setEditOrgDesc] = useState("");
  const [editDomain, setEditDomain] = useState("");
  const [editGithubOrg, setEditGithubOrg] = useState("");
  const [editDomainPolicy, setEditDomainPolicy] =
    useState<DomainJoinPolicy>("auto_join");

  const loadAll = async (targetOrgId?: string | null) => {
    dispatchActivity({ type: "reload" });
    try {
      const res = await fetch("/api/orgs");
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        return;
      }

      const orgs: Organization[] = data.organizations || [];
      setOrganizations(orgs);
      setPendingMyInvites(data.pendingInvitations || []);
      setWorkDomain(data.workDomain || null);
      setDomainMatchedOrgs(data.domainMatchedOrgs || []);
      if (data.workDomain && !newOrgDomain) {
        setNewOrgDomain(data.workDomain);
      }

      const resolvedId = targetOrgId ?? data.activeOrgId ?? orgs[0]?.id ?? null;
      setActiveOrgId(resolvedId);

      if (resolvedId) {
        const detailRes = await fetch(`/api/orgs/${resolvedId}`);
        if (detailRes.ok) {
          const detail: OrgBundleResponse = await detailRes.json();
          setBundle(detail);
          setEditOrgName(detail.organization.name);
          setEditOrgDesc(detail.organization.description || "");
          setEditDomain(detail.organization.allowedDomain || "");
          setEditGithubOrg(detail.organization.allowedGithubOrg || "");
          setEditDomainPolicy(
            detail.organization.domainJoinPolicy || "auto_join",
          );
        }
      } else {
        setBundle(null);
      }
    } finally {
      dispatchActivity({ type: "loaded" });
    }
  };

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (status === "authenticated") {
      loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, router]);

  const handleSwitchOrg = async (orgId: string) => {
    await fetch("/api/orgs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "switch", orgId }),
    });
    await loadAll(orgId);
    router.refresh();
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    dispatchActivity({ type: "start", task: "creating-org" });
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newOrgName.trim(),
          description: newOrgDesc.trim(),
          allowedDomain: newOrgDomain.trim() || undefined,
          allowedGithubOrg:
            newOrgGithubOrg.trim().replace(/^@/, "") || undefined,
          domainJoinPolicy:
            newOrgDomain.trim() || newOrgGithubOrg.trim()
              ? newOrgDomainPolicy
              : "invite_only",
          starterTeams: [
            { name: "Engineering" },
            { name: "Operations" },
            { name: "Business Development" },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchActivity({
          type: "fail",
          message: data.error || "Could not create organisation.",
        });
        return;
      }
      setNewOrgName("");
      setNewOrgDesc("");
      setShowCreateOrgModal(false);
      await loadAll(data.organization.id);
      router.refresh();
    } finally {
      dispatchActivity({ type: "settle" });
    }
  };

  const handleJoinDomain = async (orgId: string) => {
    dispatchActivity({ type: "start", task: "joining" });
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join-domain", orgId }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchActivity({
          type: "fail",
          message: data.error || "Could not join organisation.",
        });
        return;
      }
      await loadAll(data.organization.id);
      router.refresh();
    } finally {
      dispatchActivity({ type: "settle" });
    }
  };

  const handleJoinByCode = async () => {
    if (!joinCodeInput.trim()) return;
    dispatchActivity({ type: "start", task: "joining" });
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join-code",
          codeOrUrl: joinCodeInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchActivity({
          type: "fail",
          message: data.error || "Invalid invite code or link.",
        });
        return;
      }
      setJoinCodeInput("");
      await loadAll(data.organization.id);
      router.refresh();
    } finally {
      dispatchActivity({ type: "settle" });
    }
  };

  const handleRequestJoin = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? requestOrgQuery).trim();
    if (!q) return;
    dispatchActivity({ type: "start", task: "joining" });
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request-join", orgQuery: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchActivity({
          type: "fail",
          message: data.error || "Could not send join request.",
        });
        return;
      }
      setRequestOrgQuery("");
      await loadAll();
    } finally {
      dispatchActivity({ type: "settle" });
    }
  };

  const handleAcceptMyInvite = async (token: string) => {
    const res = await fetch(`/api/orgs/invitations/${token}`, {
      method: "POST",
    });
    const data = await res.json();
    if (res.ok) {
      await loadAll(data.organization.id);
      router.refresh();
    }
  };

  const handleReviewJoinRequest = async (
    requestId: string,
    decision: "approve" | "decline",
  ) => {
    if (!bundle) return;
    await fetch(`/api/orgs/${bundle.organization.id}/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "review-join-request",
        requestId,
        decision,
      }),
    });
    await loadAll(bundle.organization.id);
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !teamName.trim()) return;
    dispatchActivity({ type: "start", task: "creating-team" });
    try {
      const res = await fetch(`/api/orgs/${bundle.organization.id}/teams`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: teamName.trim(),
          description: teamDesc.trim(),
          defaultTools: teamTools,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchActivity({
          type: "fail",
          message: data.error || "Could not create team.",
        });
        return;
      }
      setTeamName("");
      setTeamDesc("");
      setTeamTools([]);
      await loadAll(bundle.organization.id);
    } finally {
      dispatchActivity({ type: "settle" });
    }
  };

  const handleToggleTeamMember = async (team: Team, userId: string) => {
    if (!bundle) return;
    const exists = team.memberUserIds.includes(userId);
    const nextMembers = exists
      ? team.memberUserIds.filter((id) => id !== userId)
      : [...team.memberUserIds, userId];

    await fetch(`/api/orgs/${bundle.organization.id}/teams`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teamId: team.id,
        memberUserIds: nextMembers,
      }),
    });
    await loadAll(bundle.organization.id);
  };

  const handleDeleteTeam = async (teamId: string) => {
    if (!bundle) return;
    await fetch(
      `/api/orgs/${bundle.organization.id}/teams?teamId=${encodeURIComponent(teamId)}`,
      { method: "DELETE" },
    );
    await loadAll(bundle.organization.id);
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !inviteEmail.includes("@")) return;
    dispatchActivity({ type: "start", task: "inviting" });
    try {
      const res = await fetch(`/api/orgs/${bundle.organization.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invitedEmail: inviteEmail.trim(),
          invitedName: inviteName.trim() || undefined,
          orgRole: inviteRole,
          teamIds: inviteTeamIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchActivity({
          type: "fail",
          message: data.error || "Could not send invitation.",
        });
        return;
      }
      setInviteEmail("");
      setInviteName("");
      setInviteTeamIds([]);
      await loadAll(bundle.organization.id);
    } finally {
      dispatchActivity({ type: "settle" });
    }
  };

  const handleChangeMemberRole = async (userId: string, newRole: OrgRole) => {
    if (!bundle) return;
    await fetch(`/api/orgs/${bundle.organization.id}/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, orgRole: newRole }),
    });
    await loadAll(bundle.organization.id);
  };

  const handleRemoveMember = async (userId: string) => {
    if (!bundle) return;
    await fetch(
      `/api/orgs/${bundle.organization.id}/members?userId=${encodeURIComponent(userId)}`,
      { method: "DELETE" },
    );
    await loadAll(bundle.organization.id);
  };

  const handleRevokeInvite = async (invitationId: string) => {
    if (!bundle) return;
    await fetch(
      `/api/orgs/${bundle.organization.id}/members?invitationId=${encodeURIComponent(invitationId)}`,
      { method: "DELETE" },
    );
    await loadAll(bundle.organization.id);
  };

  const handleSaveOrgSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    dispatchActivity({ type: "start", task: "saving-settings" });
    try {
      const res = await fetch(`/api/orgs/${bundle.organization.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editOrgName.trim(),
          description: editOrgDesc.trim(),
          allowedDomain: editDomain.trim(),
          allowedGithubOrg: editGithubOrg.trim().replace(/^@/, ""),
          domainJoinPolicy: editDomainPolicy,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        dispatchActivity({
          type: "fail",
          message: data.error || "Could not save organisation settings.",
        });
        return;
      }
      await loadAll(bundle.organization.id);
    } finally {
      dispatchActivity({ type: "settle" });
    }
  };

  const handleRegenerateInviteCode = async () => {
    if (!bundle) return;
    await fetch(`/api/orgs/${bundle.organization.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regenerateInviteCode: true }),
    });
    await loadAll(bundle.organization.id);
  };

  const copyText = (id: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="h-72 animate-pulse rounded-3xl bg-slate-200" />
      </div>
    );
  }

  const isAdmin = bundle?.myRole === "owner" || bundle?.myRole === "admin";
  const shareableOrgUrl =
    bundle?.organization.inviteCode && typeof window !== "undefined"
      ? `${window.location.origin}/invite/org/${bundle.organization.inviteCode}`
      : bundle?.organization.inviteCode
        ? `/invite/org/${bundle.organization.inviteCode}`
        : "";

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {pendingMyInvites.length > 0 && (
        <div className="rounded-2xl border-2 border-brand-200 bg-brand-50 p-4">
          <div className="text-xs font-bold text-brand-900">
            Pending Organisation Invitations ({pendingMyInvites.length})
          </div>
          <div className="mt-2 space-y-2">
            {pendingMyInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 text-xs"
              >
                <div>
                  <strong>{inv.orgName}</strong> • Invited by{" "}
                  {inv.invitedByName}
                </div>
                <button
                  type="button"
                  onClick={() => handleAcceptMyInvite(inv.token)}
                  className="rounded-full bg-brand-600 px-3 py-1.5 font-bold text-white hover:bg-brand-700"
                >
                  Accept &amp; Join
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {!bundle ? (
        <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">
            <button
              type="button"
              onClick={() => setNoOrgMode("join")}
              className={`rounded-xl py-2.5 text-xs font-bold transition ${
                noOrgMode === "join"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Join Existing Organisation
            </button>
            <button
              type="button"
              onClick={() => setNoOrgMode("create")}
              className={`rounded-xl py-2.5 text-xs font-bold transition ${
                noOrgMode === "create"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Create New Organisation
            </button>
          </div>

          {noOrgMode === "join" ? (
            <div className="mt-6 space-y-5">
              {domainMatchedOrgs.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <div className="text-xs font-bold text-emerald-800">
                    {domainMatchedOrgs.some(
                      (o) => o.matchSource === "github_org",
                    )
                      ? "Matched Your GitHub Organisation"
                      : `Matched Your Work Email (@${workDomain})`}
                  </div>
                  {domainMatchedOrgs.map((org) => (
                    <div
                      key={org.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {org.name}
                        </div>
                        <div className="text-slate-500">
                          {org.memberCount} members
                        </div>
                      </div>
                      {org.domainJoinPolicy === "auto_join" ? (
                        <button
                          type="button"
                          disabled={joiningOrg}
                          onClick={() => handleJoinDomain(org.id)}
                          className="rounded-lg bg-emerald-600 px-3.5 py-1.5 font-bold text-white"
                        >
                          Join Now
                        </button>
                      ) : org.hasPendingRequest ? (
                        <span className="text-amber-700 font-semibold">
                          Requested
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={joiningOrg}
                          onClick={() => handleRequestJoin(org.id)}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-bold text-white"
                        >
                          Request Access
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-800">
                  Join with Invite Link or Code
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value)}
                    placeholder="Paste invite link or code (e.g. join_a1b2c3)"
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={joiningOrg || !joinCodeInput.trim()}
                    onClick={handleJoinByCode}
                    className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Join
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800">
                  Or Request Access by Org Name / Domain
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={requestOrgQuery}
                    onChange={(e) => setRequestOrgQuery(e.target.value)}
                    placeholder="e.g. Microsoft or microsoft.com"
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={joiningOrg || !requestOrgQuery.trim()}
                    onClick={() => handleRequestJoin()}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Request
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreateOrg} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Organisation Name
                </label>
                <input
                  type="text"
                  required
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  placeholder="e.g. Northstar Labs"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Work email (optional)
                </label>
                <input
                  type="text"
                  value={newOrgDomain}
                  onChange={(e) => setNewOrgDomain(e.target.value)}
                  placeholder="you@company.com"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Any address on your company domain. We email the code there.
                  Teammates can also connect, sign up, or join with an invite
                  code.
                </p>
                <div className="mt-2">
                  <DomainEmailProof
                    value={newOrgDomain}
                    accountEmail={accountEmail}
                    onReady={setDomainReady}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  GitHub Organisation (Optional)
                </label>
                <input
                  type="text"
                  value={newOrgGithubOrg}
                  onChange={(e) => setNewOrgGithubOrg(e.target.value)}
                  placeholder="e.g. APlusFinance"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Domain Join Rule
                </label>
                <select
                  value={newOrgDomainPolicy}
                  onChange={(e) =>
                    setNewOrgDomainPolicy(e.target.value as DomainJoinPolicy)
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                >
                  <option value="auto_join">
                    Auto-join for matching {claimedDomain(newOrgDomain)} emails
                  </option>
                  <option value="request_approval">
                    Require admin approval
                  </option>
                  <option value="invite_only">Invite-only</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={creatingOrg || !domainReady}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                {creatingOrg && <Loader2 className="h-4 w-4 animate-spin" />}
                Create Organisation
              </button>
            </form>
          )}
        </div>
      ) : (
        <>
          {/* Org Header */}
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-0.5 text-xs font-bold text-brand-700">
                    <Building2 className="h-3.5 w-3.5" />
                    Organisation
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 capitalize">
                    {bundle.myRole}
                  </span>
                  {bundle.organization.allowedDomain && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      @{bundle.organization.allowedDomain} (
                      {(
                        bundle.organization.domainJoinPolicy || "auto_join"
                      ).replace("_", " ")}
                      )
                    </span>
                  )}
                  {bundle.organization.allowedGithubOrg && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      GitHub @{bundle.organization.allowedGithubOrg}
                    </span>
                  )}
                </div>
                <h1 className="mt-2 text-2xl font-extrabold text-slate-900">
                  {bundle.organization.name}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {organizations.length > 1 && (
                  <select
                    value={activeOrgId || ""}
                    onChange={(e) => handleSwitchOrg(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                  >
                    {organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        Switch: {o.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setShowCreateOrgModal((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Org
                </button>
              </div>
            </div>

            {showCreateOrgModal && (
              <form
                onSubmit={handleCreateOrg}
                className="mt-4 grid gap-2.5 rounded-2xl border border-brand-200 bg-brand-50/40 p-4 sm:grid-cols-3"
              >
                <input
                  type="text"
                  required
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  placeholder="New organisation name"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newOrgDomain}
                  onChange={(e) => setNewOrgDomain(e.target.value)}
                  placeholder="Work email (you@company.com)"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <div className="sm:col-span-3">
                  <DomainEmailProof
                    value={newOrgDomain}
                    accountEmail={accountEmail}
                    onReady={setDomainReady}
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingOrg || !domainReady}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white"
                >
                  {creatingOrg ? "Creating..." : "Create & Switch"}
                </button>
              </form>
            )}

            <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setTab("members")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  tab === "members"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Members &amp; Invites ({bundle.organization.members.length})
                {isAdmin && bundle.joinRequests.length > 0 && (
                  <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-slate-900">
                    {bundle.joinRequests.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab("teams")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  tab === "teams"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Teams ({bundle.teams.length})
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setTab("branding")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    tab === "branding"
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  Skill Card branding
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setTab("settings")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    tab === "settings"
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" />
                  Domain &amp; Access Settings
                </button>
              )}
            </div>
          </div>

          {tab === "members" && (
            <div className="grid gap-6 lg:grid-cols-12">
              {isAdmin && (
                <div className="space-y-5 min-w-0 lg:col-span-5">
                  {/* Shareable Invite Link / Code */}
                  {bundle.organization.inviteCode && (
                    <div className="rounded-2xl border border-brand-200 bg-brand-50/40 p-5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          <Link2 className="h-4 w-4 text-brand-600" />
                          Workspace Invite Link &amp; Code
                        </span>
                        <button
                          type="button"
                          onClick={handleRegenerateInviteCode}
                          title="Reset invite code"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Reset
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600">
                        Share this link or code so teammates can join{" "}
                        {bundle.organization.name} during sign-up:
                      </p>
                      <div className="mt-2.5 flex gap-2">
                        <input
                          readOnly
                          value={bundle.organization.inviteCode}
                          className="w-32 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => copyText("orglink", shareableOrgUrl)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                        >
                          {copiedId === "orglink" ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedId === "orglink"
                            ? "Copied Invite Link"
                            : "Copy Invite Link"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Explicit Email Invite */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                    <h2 className="text-sm font-bold text-slate-900">
                      Invite Specific Coworker by Email
                    </h2>
                    <form
                      onSubmit={handleInviteMember}
                      className="mt-3 space-y-3"
                    >
                      <input
                        type="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="colleague@company.com"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={inviteName}
                          onChange={(e) => setInviteName(e.target.value)}
                          placeholder="Name (optional)"
                          className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                        <select
                          value={inviteRole}
                          onChange={(e) =>
                            setInviteRole(e.target.value as OrgRole)
                          }
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                        >
                          <option value="member">Role: Member</option>
                          <option value="admin">Role: Admin</option>
                        </select>
                      </div>

                      {bundle.teams.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-600">
                            Assign Teams:
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {bundle.teams.map((t) => {
                              const checked = inviteTeamIds.includes(t.id);
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() =>
                                    setInviteTeamIds((prev) =>
                                      prev.includes(t.id)
                                        ? prev.filter((id) => id !== t.id)
                                        : [...prev, t.id],
                                    )
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                    checked
                                      ? "border-brand-600 bg-brand-600 text-white"
                                      : "border-slate-200 bg-slate-50 text-slate-700"
                                  }`}
                                >
                                  {t.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={inviting}
                        className="w-full rounded-xl bg-brand-600 py-2.5 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50"
                      >
                        {inviting ? "Sending..." : "Invite to Organisation"}
                      </button>
                    </form>
                  </div>

                  {/* Pending Email Invitations */}
                  {bundle.orgInvitations.filter((i) => i.status === "pending")
                    .length > 0 && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                      <h3 className="text-xs font-bold text-slate-900">
                        Sent Email Invites
                      </h3>
                      <div className="mt-2.5 space-y-2">
                        {bundle.orgInvitations
                          .filter((i) => i.status === "pending")
                          .map((inv) => {
                            const url =
                              typeof window !== "undefined"
                                ? `${window.location.origin}/invite/org/${inv.token}`
                                : `/invite/org/${inv.token}`;
                            return (
                              <div
                                key={inv.id}
                                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs"
                              >
                                <div className="truncate">
                                  <span className="font-bold text-slate-900">
                                    {inv.invitedEmail}
                                  </span>{" "}
                                  <span className="text-slate-500">
                                    ({inv.orgRole})
                                  </span>
                                </div>
                                <div className="flex shrink-0 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => copyText(inv.id, url)}
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700"
                                  >
                                    {copiedId === inv.id ? "Copied" : "Copy"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeInvite(inv.id)}
                                    className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 font-semibold text-rose-700"
                                  >
                                    Revoke
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div
                className={`min-w-0 space-y-5 ${
                  isAdmin ? "lg:col-span-7" : "lg:col-span-12"
                }`}
              >
                {/* Join Requests Waiting for Admin Approval */}
                {isAdmin && bundle.joinRequests.length > 0 && (
                  <div className="rounded-2xl border-2 border-amber-200 bg-amber-50/60 p-5">
                    <h3 className="text-sm font-bold text-amber-950">
                      Pending Join Requests ({bundle.joinRequests.length})
                    </h3>
                    <div className="mt-3 space-y-2.5">
                      {bundle.joinRequests.map((reqItem) => (
                        <div
                          key={reqItem.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white p-3.5 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900">
                              {reqItem.userName} ({reqItem.userEmail})
                            </div>
                            <div className="text-slate-500">
                              {reqItem.userRole} • {reqItem.userDepartment}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleReviewJoinRequest(reqItem.id, "approve")
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleReviewJoinRequest(reqItem.id, "decline")
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Active Organisation Members */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
                  <h2 className="text-base font-bold text-slate-900">
                    Members ({bundle.organization.members.length})
                  </h2>
                  <div className="mt-4 space-y-3">
                    {bundle.organization.members.map((m) => {
                      const memberTeams = bundle.teams.filter((t) =>
                        t.memberUserIds.includes(m.userId),
                      );
                      const isPrimaryOwner =
                        m.userId === bundle.organization.ownerId;
                      return (
                        <div
                          key={m.userId}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {m.name}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getDepartmentBadgeClasses(
                                  m.department,
                                )}`}
                              >
                                {m.department}
                              </span>
                              {isPrimaryOwner && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
                                  <Shield className="h-3 w-3" />
                                  Owner
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500">
                              {m.jobTitle} • {m.email}
                            </div>
                            {memberTeams.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {memberTeams.map((t) => (
                                  <span
                                    key={t.id}
                                    className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                                  >
                                    {t.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {isAdmin && !isPrimaryOwner && (
                            <div className="flex items-center gap-2">
                              <select
                                value={m.orgRole}
                                onChange={(e) =>
                                  handleChangeMemberRole(
                                    m.userId,
                                    e.target.value as OrgRole,
                                  )
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                              >
                                <option value="member">Member</option>
                                <option value="admin">Admin</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(m.userId)}
                                className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "teams" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs min-w-0 lg:col-span-5">
                <h2 className="text-base font-bold text-slate-900">
                  Create a Team
                </h2>
                <form onSubmit={handleCreateTeam} className="mt-4 space-y-3">
                  <input
                    type="text"
                    required
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="Team name (e.g. Core Platform, Legal)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={teamDesc}
                    onChange={(e) => setTeamDesc(e.target.value)}
                    placeholder="Short description"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(TOOL_CONNECTOR_CATALOG) as ToolKey[])
                      .filter((k) => k !== "other")
                      .map((tk) => {
                        const selected = teamTools.includes(tk);
                        return (
                          <button
                            key={tk}
                            type="button"
                            onClick={() =>
                              setTeamTools((prev) =>
                                prev.includes(tk)
                                  ? prev.filter((x) => x !== tk)
                                  : [...prev, tk],
                              )
                            }
                            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                              selected
                                ? "border-brand-600 bg-brand-600 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-700"
                            }`}
                          >
                            {TOOL_CONNECTOR_CATALOG[tk].name}
                          </button>
                        );
                      })}
                  </div>
                  <button
                    type="submit"
                    disabled={creatingTeam}
                    className="w-full rounded-xl bg-brand-600 py-2.5 text-xs font-bold text-white"
                  >
                    {creatingTeam ? "Creating..." : "Create Team"}
                  </button>
                </form>
              </div>

              <div className="space-y-3 min-w-0 lg:col-span-7">
                {bundle.teams.map((team) => {
                  const expanded = editingTeamId === team.id;
                  return (
                    <div
                      key={team.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getDepartmentBadgeClasses(
                              team.name,
                            )}`}
                          >
                            {team.name}
                          </span>
                          <span className="ml-2 text-xs text-slate-500">
                            {team.memberUserIds.length} members
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTeamId(expanded ? null : team.id)
                            }
                            className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700"
                          >
                            {expanded ? "Done" : "Assign Members"}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTeam(team.id)}
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {expanded && (
                        <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2">
                          {bundle.organization.members.map((m) => {
                            const inTeam = team.memberUserIds.includes(
                              m.userId,
                            );
                            return (
                              <button
                                key={m.userId}
                                type="button"
                                onClick={() =>
                                  handleToggleTeamMember(team, m.userId)
                                }
                                className={`flex items-center justify-between rounded-xl border p-2.5 text-left text-xs ${
                                  inTeam
                                    ? "border-brand-600 bg-brand-50/70"
                                    : "border-slate-200 bg-white"
                                }`}
                              >
                                <span className="font-bold text-slate-900">
                                  {m.name}
                                </span>
                                {inTeam && (
                                  <CheckCircle2 className="h-4 w-4 text-brand-600" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "branding" && isAdmin && (
            <OrgBrandingForm
              orgId={bundle.organization.id}
              orgName={bundle.organization.name}
              initialBranding={bundle.organization.branding}
              onSaved={() => loadAll(bundle.organization.id)}
            />
          )}

          {tab === "settings" && isAdmin && (
            <form
              onSubmit={handleSaveOrgSettings}
              className="max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
            >
              <h2 className="text-base font-bold text-slate-900">
                Domain &amp; Access Settings
              </h2>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Organisation Name
                </label>
                <input
                  type="text"
                  required
                  value={editOrgName}
                  onChange={(e) => setEditOrgName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Work email
                </label>
                <input
                  type="text"
                  value={editDomain}
                  onChange={(e) => setEditDomain(e.target.value)}
                  placeholder="you@company.com"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Confirm any mailbox on the company domain. Invite codes still
                  let people join without it.
                </p>
                <div className="mt-2">
                  <DomainEmailProof
                    value={editDomain}
                    savedDomain={bundle.organization.allowedDomain}
                    accountEmail={accountEmail}
                    onReady={setEditDomainReady}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Linked GitHub Organisation (e.g. APlusFinance)
                </label>
                <input
                  type="text"
                  value={editGithubOrg}
                  onChange={(e) => setEditGithubOrg(e.target.value)}
                  placeholder="APlusFinance"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Teammates signing up with personal GitHub accounts who belong
                  to this GitHub org can also match and join under the rule
                  below.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Domain Sign-Up Rule
                </label>
                <select
                  value={editDomainPolicy}
                  onChange={(e) =>
                    setEditDomainPolicy(e.target.value as DomainJoinPolicy)
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                >
                  <option value="auto_join">
                    Auto-join (Anyone signing up with @{editDomain || "domain"}{" "}
                    joins automatically)
                  </option>
                  <option value="request_approval">
                    Admin approval (Can see org &amp; request to join)
                  </option>
                  <option value="invite_only">
                    Invite-only (Explicit admin invites or invite code only)
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editOrgDesc}
                  onChange={(e) => setEditOrgDesc(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingSettings || !editDomainReady}
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-700"
              >
                {savingSettings ? "Saving..." : "Save Settings"}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
