/**
 * @title Guided Account, Organisation, Tools & Context Onboarding Page
 * @notice Walks newly registered users through Org/Team setup, role details, tools, and context with optional 1-click Card creation.
 */
"use client";

import { Suspense, useEffect, useMemo, useReducer, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Building2,
  UserCheck,
  Wrench,
  FileText,
  Sparkles,
  CheckCircle2,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Mic,
} from "lucide-react";
import {
  getContextGuideForRole,
  SIGNUP_ROLE_OPTIONS,
  TOOL_CONNECTOR_CATALOG,
} from "@/lib/catalog/templates-and-tools";
import {
  ConnectionDrawer,
  ConnectionsBar,
  googleDriveOAuthReturnPending,
} from "@/components/connectors/connection-drawer";
import { ContextualConnectorAsks } from "@/components/connectors/contextual-connector-asks";
import { onboardingWorkReducer } from "@/lib/state/machines";
import { DomainEmailProof } from "@/components/org/domain-email-proof";
import { QuestionsAndDocsImporter } from "@/components/connectors/questions-and-docs-importer";
import {
  CardSkill,
  CardSystemPrompt,
  ConnectionProviderKey,
  DomainJoinPolicy,
  OrgInvitation,
  OrgJoinRequest,
  PresetRoleCategory,
  PublicConnectionStatus,
  ReferenceDoc,
  Team,
  ToolKey,
  UserToolPreference,
} from "@/lib/types";

const COMMON_STARTER_TEAMS = [
  "Engineering",
  "Product & Design",
  "Business Development",
  "Legal",
  "Operations",
  "Accounting & Finance",
  "Marketing",
];

interface DraftCardPreview {
  title: string;
  tagline: string;
  summary: string;
  outOfScope: string;
  visibility: "private" | "org_stub_requestable" | "public";
  concepts: Array<{
    name: string;
    summary: string;
    details: string;
    relatedConceptNames: string[];
  }>;
  rules: Array<{
    title: string;
    instruction: string;
    authoritySource: string;
    conceptNames: string[];
  }>;
  exampleQuestions: Array<{
    question: string;
    whyItMatters: string;
    investigationHint: string;
    conceptNames: string[];
  }>;
  toolConnectors: Array<{
    toolKey: ToolKey;
    name: string;
    requirement: "required" | "optional";
    resources: string[];
    whyNeeded: string;
  }>;
  bookmarks?: Array<{
    label: string;
    target: string;
    toolKey?: ToolKey;
    note: string;
  }>;
}

function OnboardingContent() {
  const { status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next") || "/";
  const requestedStep = Number(searchParams.get("step") || "1");
  const ghAutoRetrieve = searchParams.get("ghAutoRetrieve") === "1";
  const ghReviewOrgAccess = searchParams.get("ghReviewOrgAccess") === "1";

  const [step, setStep] = useState<1 | 2 | 3 | 4>(
    requestedStep === 2 || requestedStep === 3 || requestedStep === 4
      ? requestedStep
      : 1,
  );
  const [boot, dispatchBoot] = useReducer(onboardingWorkReducer, {
    status: "loading",
  });
  const loading = boot.status === "loading";
  const saving = boot.status === "busy" && boot.task === "saving";
  const generatingCard = boot.status === "busy" && boot.task === "generating";
  const publishingCard = boot.status === "busy" && boot.task === "publishing";
  const errorMsg = boot.status === "idle" ? boot.error : null;

  // Step 1: Org & Teams (Join Existing vs Create New)
  const [orgMode, setOrgMode] = useState<"join" | "create">("create");
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [activeOrgName, setActiveOrgName] = useState("");
  const [orgTeams, setOrgTeams] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [pendingOrgInvites, setPendingOrgInvites] = useState<OrgInvitation[]>(
    [],
  );
  const [workDomain, setWorkDomain] = useState<string | null>(null);
  const [userGithubOrgs, setUserGithubOrgs] = useState<string[]>([]);
  const [domainMatchedOrgs, setDomainMatchedOrgs] = useState<
    Array<{
      id: string;
      name: string;
      slug: string;
      description: string;
      allowedDomain?: string;
      allowedGithubOrg?: string;
      matchSource?: "email_domain" | "github_org";
      matchedValue?: string;
      domainJoinPolicy: DomainJoinPolicy;
      memberCount: number;
      teams: Array<{ id: string; name: string }>;
      hasPendingRequest: boolean;
    }>
  >([]);
  const [myJoinRequests, setMyJoinRequests] = useState<OrgJoinRequest[]>([]);
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [orgSearchQuery, setOrgSearchQuery] = useState("");

  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgDescription, setNewOrgDescription] = useState("");
  const [newOrgDomain, setNewOrgDomain] = useState("");
  const [newOrgGithubOrg, setNewOrgGithubOrg] = useState("");
  const [newOrgDomainPolicy, setNewOrgDomainPolicy] =
    useState<DomainJoinPolicy>("auto_join");
  const [domainReady, setDomainReady] = useState(true);
  const [starterTeamNames, setStarterTeamNames] = useState<string[]>([]);
  const [customTeamInput, setCustomTeamInput] = useState("");

  // Step 2: Role & Responsibilities
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [roleChoice, setRoleChoice] = useState<PresetRoleCategory | "other">(
    "Engineering",
  );
  const [customRoleText, setCustomRoleText] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [whatIOwn, setWhatIOwn] = useState("");
  const [askMeAbout, setAskMeAbout] = useState<string[]>([]);
  const [customTopicInput, setCustomTopicInput] = useState("");

  // Step 3: Tools
  const [preferredTools, setPreferredTools] = useState<UserToolPreference[]>(
    [],
  );
  const [customToolName, setCustomToolName] = useState("");

  // Step 4: Context & Optional First Card
  const [contextDocs, setContextDocs] = useState<ReferenceDoc[]>([]);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [draftCard, setDraftCard] = useState<DraftCardPreview | null>(null);

  const [personalSkills, setPersonalSkills] = useState<CardSkill[]>([]);
  const [personalSystemPrompts, setPersonalSystemPrompts] = useState<
    CardSystemPrompt[]
  >([]);
  const [connectionsStatus, setConnectionsStatus] = useState<
    PublicConnectionStatus[]
  >([]);
  const [personalMcpToken, setPersonalMcpToken] = useState("");
  const [openDrawerProvider, setOpenDrawerProvider] =
    useState<ConnectionProviderKey | null>(null);

  useEffect(() => {
    if (!googleDriveOAuthReturnPending()) return;
    setStep(3);
    setOpenDrawerProvider("google_drive");
  }, []);

  const resolvedDepartment =
    roleChoice === "other" ? customRoleText.trim() || "Custom" : roleChoice;

  const activeRolePreset = useMemo(
    () =>
      SIGNUP_ROLE_OPTIONS.find((r) => r.id === roleChoice) ||
      SIGNUP_ROLE_OPTIONS[SIGNUP_ROLE_OPTIONS.length - 1],
    [roleChoice],
  );

  const contextGuide = useMemo(
    () => getContextGuideForRole(resolvedDepartment),
    [resolvedDepartment],
  );

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (status === "authenticated") {
      fetch("/api/profile")
        .then(async (r) => {
          if (r.status === 401) {
            router.replace("/login");
            return null;
          }
          return r.json();
        })
        .then((data) => {
          const u = data?.user;
          if (!u) {
            dispatchBoot({ type: "loaded" });
            return;
          }
          setUserName(u.name || "");
          setUserEmail(u.email || "");
          setWorkEmail(u.workEmail || "");
          setJobTitle(u.role || "");
          setWhatIOwn(u.whatIOwn || "");
          setAskMeAbout(u.askMeAbout || []);
          setContextDocs(u.personalContextDocs || []);
          setPersonalSkills(u.personalSkills || []);
          setPersonalSystemPrompts(u.personalSystemPrompts || []);
          setConnectionsStatus(u.connectionsStatus || []);
          setPersonalMcpToken(u.personalMcpToken || "");

          const matchedPreset = SIGNUP_ROLE_OPTIONS.find(
            (opt) =>
              opt.id !== "other" &&
              opt.id.toLowerCase() === String(u.department || "").toLowerCase(),
          );
          if (matchedPreset && matchedPreset.id !== "other") {
            setRoleChoice(matchedPreset.id);
          } else if (u.department) {
            setRoleChoice("other");
            setCustomRoleText(u.department);
          }

          if (u.preferredTools && u.preferredTools.length > 0) {
            setPreferredTools(u.preferredTools);
          } else {
            const preset =
              matchedPreset ||
              SIGNUP_ROLE_OPTIONS[SIGNUP_ROLE_OPTIONS.length - 1];
            setPreferredTools(
              preset.defaultTools.slice(0, 3).map((tk, i) => ({
                id: `init-${i}-${tk}`,
                toolKey: tk,
                name: TOOL_CONNECTOR_CATALOG[tk].name,
                resources: [],
                notes: TOOL_CONNECTOR_CATALOG[tk].shortDescription,
              })),
            );
          }

          const deptLabel = String(u.department || "Engineering").trim();
          const initialTeams = Array.from(
            new Set([deptLabel, "Engineering", "Operations"]),
          );
          setStarterTeamNames(initialTeams);

          if (data.activeOrg) {
            setActiveOrgId(data.activeOrg.id);
            setActiveOrgName(data.activeOrg.name);
            setOrgTeams(data.teams || []);
            const matchingTeam = (data.teams || []).find(
              (t: Team) => t.name.toLowerCase() === deptLabel.toLowerCase(),
            );
            setSelectedTeamId(matchingTeam?.id || data.teams?.[0]?.id || "");
          }

          const invites: OrgInvitation[] = data.pendingOrgInvitations || [];
          const matchedOrgs = data.domainMatchedOrgs || [];
          const detectedDomain: string | null = data.workDomain || null;
          const ghOrgs: string[] = Array.isArray(data.githubOrgs)
            ? data.githubOrgs
            : Array.isArray(u.githubOrgs)
              ? u.githubOrgs
              : [];

          setPendingOrgInvites(invites);
          setWorkDomain(detectedDomain);
          setUserGithubOrgs(ghOrgs);
          setDomainMatchedOrgs(matchedOrgs);
          setMyJoinRequests(data.myPendingJoinRequests || []);

          if (detectedDomain) {
            setNewOrgDomain(detectedDomain);
          }
          if (ghOrgs.length === 1) {
            setNewOrgGithubOrg(ghOrgs[0]);
          }
          if (detectedDomain || ghOrgs.length === 1) {
            setNewOrgDomainPolicy("auto_join");
          } else {
            setNewOrgDomainPolicy("invite_only");
          }

          if (invites.length > 0 || matchedOrgs.length > 0) {
            setOrgMode("join");
          }

          dispatchBoot({ type: "loaded" });
        })
        .catch(() => dispatchBoot({ type: "loaded" }));
    }
  }, [status, router]);

  const hydrateJoinedOrg = async (orgId: string, orgName: string) => {
    setActiveOrgId(orgId);
    setActiveOrgName(orgName);
    const orgRes = await fetch(`/api/orgs/${orgId}`);
    if (orgRes.ok) {
      const orgBundle = await orgRes.json();
      setOrgTeams(orgBundle.teams || []);
      const matchingTeam = (orgBundle.teams || []).find(
        (t: Team) => t.name.toLowerCase() === resolvedDepartment.toLowerCase(),
      );
      setSelectedTeamId(matchingTeam?.id || orgBundle.teams?.[0]?.id || "");
    }
  };

  const handleAcceptOrgInvite = async (token: string) => {
    dispatchBoot({ type: "start", task: "saving" });
    try {
      const res = await fetch(`/api/orgs/invitations/${token}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchBoot({
          type: "fail",
          message: data.error || "Could not accept organisation invitation.",
        });
        return;
      }
      await hydrateJoinedOrg(data.organization.id, data.organization.name);
      setPendingOrgInvites((prev) => prev.filter((i) => i.token !== token));
      setStep(2);
    } finally {
      dispatchBoot({ type: "done" });
    }
  };

  const handleJoinDomainOrg = async (orgId: string, teamId?: string) => {
    dispatchBoot({ type: "start", task: "saving" });
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join-domain",
          orgId,
          teamId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchBoot({
          type: "fail",
          message: data.error || "Could not join organisation.",
        });
        return;
      }
      await hydrateJoinedOrg(data.organization.id, data.organization.name);
      setStep(2);
    } finally {
      dispatchBoot({ type: "done" });
    }
  };

  const handleJoinWithCodeOrLink = async () => {
    if (!inviteCodeInput.trim()) return;
    dispatchBoot({ type: "start", task: "saving" });
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join-code",
          codeOrUrl: inviteCodeInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchBoot({
          type: "fail",
          message: data.error || "Invalid invite code or link.",
        });
        return;
      }
      setInviteCodeInput("");
      await hydrateJoinedOrg(data.organization.id, data.organization.name);
      setStep(2);
    } finally {
      dispatchBoot({ type: "done" });
    }
  };

  const handleRequestOrgJoin = async (queryOverride?: string) => {
    const query = (queryOverride ?? orgSearchQuery).trim();
    if (!query) return;
    dispatchBoot({ type: "start", task: "saving" });
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request-join",
          orgQuery: query,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchBoot({
          type: "fail",
          message: data.error || "Could not submit join request.",
        });
        return;
      }
      setMyJoinRequests((prev) => [
        data.joinRequest,
        ...prev.filter((r) => r.id !== data.joinRequest.id),
      ]);
      setDomainMatchedOrgs((prev) =>
        prev.map((o) =>
          o.id === data.joinRequest.orgId
            ? { ...o, hasPendingRequest: true }
            : o,
        ),
      );
      setOrgSearchQuery("");
    } finally {
      dispatchBoot({ type: "done" });
    }
  };

  const handleCreateOrgAndContinue = async () => {
    if (activeOrgId) {
      setStep(2);
      return;
    }
    if (!newOrgName.trim()) {
      dispatchBoot({
        type: "reject",
        message: "Enter your organisation or company name to continue.",
      });
      return;
    }
    dispatchBoot({ type: "start", task: "saving" });
    try {
      const hasAutoMatchTarget = Boolean(
        newOrgDomain.trim() || newOrgGithubOrg.trim(),
      );
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newOrgName.trim(),
          description: newOrgDescription.trim(),
          allowedDomain: newOrgDomain.trim() || undefined,
          allowedGithubOrg:
            newOrgGithubOrg.trim().replace(/^@/, "") || undefined,
          domainJoinPolicy: hasAutoMatchTarget
            ? newOrgDomainPolicy
            : "invite_only",
          starterTeams: starterTeamNames.map((tName) => ({
            name: tName,
            includeOwner:
              tName.toLowerCase() === resolvedDepartment.toLowerCase(),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchBoot({
          type: "fail",
          message: data.error || "Failed to create organisation.",
        });
        return;
      }
      setActiveOrgId(data.organization.id);
      setActiveOrgName(data.organization.name);
      setOrgTeams(data.teams || []);
      const matchingTeam = (data.teams || []).find(
        (t: Team) => t.name.toLowerCase() === resolvedDepartment.toLowerCase(),
      );
      setSelectedTeamId(matchingTeam?.id || data.teams?.[0]?.id || "");
      setStep(2);
    } finally {
      dispatchBoot({ type: "done" });
    }
  };

  const toggleStarterTeam = (teamName: string) => {
    setStarterTeamNames((prev) =>
      prev.includes(teamName)
        ? prev.filter((t) => t !== teamName)
        : [...prev, teamName],
    );
  };

  const addCustomStarterTeam = () => {
    const clean = customTeamInput.trim();
    if (!clean) return;
    if (
      !starterTeamNames.some((t) => t.toLowerCase() === clean.toLowerCase())
    ) {
      setStarterTeamNames((prev) => [...prev, clean]);
    }
    setCustomTeamInput("");
  };

  const toggleAskChip = (chip: string) => {
    setAskMeAbout((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip],
    );
  };

  const addCustomAskChip = () => {
    const clean = customTopicInput.trim();
    if (!clean) return;
    if (!askMeAbout.includes(clean)) {
      setAskMeAbout((prev) => [...prev, clean]);
    }
    setCustomTopicInput("");
  };

  const toggleToolPreference = (toolKey: ToolKey) => {
    if (toolKey === "other") {
      return;
    }
    const exists = preferredTools.some((t) => t.toolKey === toolKey);
    if (exists) {
      setPreferredTools((prev) => prev.filter((t) => t.toolKey !== toolKey));
    } else {
      const meta = TOOL_CONNECTOR_CATALOG[toolKey];
      setPreferredTools((prev) => [
        ...prev,
        {
          id: `tool-${Date.now()}-${toolKey}`,
          toolKey,
          name: meta.name,
          resources: [],
          notes: meta.shortDescription,
        },
      ]);
    }
  };

  const addCustomToolPreference = () => {
    const clean = customToolName.trim();
    if (!clean) return;
    setPreferredTools((prev) => [
      ...prev,
      {
        id: `tool-custom-${Date.now()}`,
        toolKey: "other",
        name: clean,
        resources: [],
        notes: `Used for ${clean} workflows and references.`,
      },
    ]);
    setCustomToolName("");
  };

  const handleAddContextNote = () => {
    if (!noteTitle.trim() || !noteContent.trim()) return;
    setContextDocs((prev) => [
      ...prev,
      {
        id: `doc-${Date.now()}`,
        title: noteTitle.trim(),
        content: noteContent.trim(),
        docType: "notes",
        addedAt: new Date().toISOString(),
      },
    ]);
    setNoteTitle("");
    setNoteContent("");
  };

  const handleUploadContextFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setContextDocs((prev) => [
      ...prev,
      {
        id: `doc-${Date.now()}`,
        title: file.name,
        content: text.slice(0, 12000),
        docType: "policy",
        addedAt: new Date().toISOString(),
      },
    ]);
    e.target.value = "";
  };

  const collectEffectiveContextDocs = (): ReferenceDoc[] => {
    if (!noteContent.trim()) return contextDocs;
    const pendingDoc: ReferenceDoc = {
      id: `doc-${Date.now()}`,
      title: noteTitle.trim() || `${resolvedDepartment} Context Notes`,
      content: noteContent.trim(),
      docType: "notes",
      addedAt: new Date().toISOString(),
    };
    const next = [...contextDocs, pendingDoc];
    setContextDocs(next);
    setNoteTitle("");
    setNoteContent("");
    return next;
  };

  const saveProfileToServer = async (docsOverride?: ReferenceDoc[]) => {
    const docsToSave = docsOverride ?? collectEffectiveContextDocs();
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: userName.trim(),
        workEmail: workEmail.trim() || undefined,
        department: resolvedDepartment,
        role: jobTitle.trim() || resolvedDepartment,
        whatIOwn: whatIOwn.trim(),
        askMeAbout,
        preferredTools,
        personalContextDocs: docsToSave,
        personalSkills,
        personalSystemPrompts,
        onboardingCompleted: true,
        activeOrgId: activeOrgId || undefined,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Could not save profile.");
    }
    return docsToSave;
  };

  const handleFinishAndSkipCard = async () => {
    dispatchBoot({ type: "start", task: "saving" });
    try {
      await saveProfileToServer();
      router.push(nextUrl);
      router.refresh();
    } catch (err) {
      dispatchBoot({
        type: "fail",
        message: err instanceof Error ? err.message : "Failed to save setup.",
      });
    }
  };

  const handleGenerateFirstCard = async () => {
    dispatchBoot({ type: "start", task: "generating" });
    try {
      const docsForCard = await saveProfileToServer();

      const synthesizedTranscript = [
        `Creator: ${userName} (${jobTitle || resolvedDepartment}, ${resolvedDepartment})`,
        whatIOwn ? `What I own and manage: ${whatIOwn}` : "",
        askMeAbout.length > 0
          ? `Topics coworkers come to me for: ${askMeAbout.join(", ")}`
          : "",
        preferredTools.length > 0
          ? `Tools and sources I use:\n${preferredTools
              .map(
                (t) =>
                  `- ${t.name}: ${t.resources.join(", ") || "general workspace"} (${t.notes})`,
              )
              .join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const res = await fetch("/api/interview/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          department: resolvedDepartment,
          transcript: synthesizedTranscript,
          referenceDocs: docsForCard,
          preselectedConnectors: preferredTools.map((t) => ({
            toolKey: t.toolKey,
            name: t.name,
            requirement: "optional" as const,
            resources: t.resources,
            whyNeeded: t.notes || `Check ${t.name} for live references.`,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not generate card preview.");
      }

      setDraftCard({
        ...data.draft,
        visibility: "org_stub_requestable",
      });
    } catch (err) {
      dispatchBoot({
        type: "fail",
        message:
          err instanceof Error ? err.message : "Could not generate card draft.",
      });
    } finally {
      dispatchBoot({ type: "done" });
    }
  };

  const handlePublishFirstCard = async () => {
    if (!draftCard) return;
    dispatchBoot({ type: "start", task: "publishing" });
    try {
      const res = await fetch("/api/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draftCard,
          orgId: activeOrgId || undefined,
          teamId: selectedTeamId || undefined,
          department: resolvedDepartment,
          skills: personalSkills,
          systemPrompts: personalSystemPrompts,
          referenceDocs: contextDocs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish card.");
      }
      router.push(`/cards/${data.card.id}`);
    } catch (err) {
      dispatchBoot({
        type: "fail",
        message: err instanceof Error ? err.message : "Could not publish card.",
      });
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14">
        <div className="h-72 animate-pulse rounded-3xl bg-slate-200" />
      </div>
    );
  }

  const stepMeta = [
    { num: 1, label: "Organisation & Teams", icon: Building2 },
    { num: 2, label: "Role & Details", icon: UserCheck },
    { num: 3, label: "Tools & Sources", icon: Wrench },
    { num: 4, label: "Context & First Card", icon: FileText },
  ] as const;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold tracking-wider text-brand-600 uppercase">
              Workspace Setup
            </span>
            <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900">
              Set up your role, tools, and organisation
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              The slower interview — department, voice or typed questions, and
              a knowledge card — is the{" "}
              <Link
                href="/onboarding/guided"
                className="font-semibold text-brand-700 hover:underline"
              >
                guided intake
              </Link>
              .
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500">
            Step {step} of 4
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stepMeta.map((s) => {
            const Icon = s.icon;
            const active = step === s.num;
            const done = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  if (s.num === 1 || activeOrgId) setStep(s.num);
                }}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                  active
                    ? "border-brand-600 bg-brand-50 text-brand-700"
                    : done
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {/* 1. Pending Direct Invitations */}
          {pendingOrgInvites.length > 0 && (
            <div className="rounded-2xl border-2 border-brand-200 bg-brand-50/70 p-5">
              <div className="text-xs font-bold tracking-wider text-brand-700 uppercase">
                Invitations Sent to Your Email
              </div>
              <div className="mt-3 space-y-2.5">
                {pendingOrgInvites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-white p-3.5"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {inv.orgName}
                      </div>
                      <div className="text-xs text-slate-500">
                        Invited by {inv.invitedByName} ({inv.orgRole})
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleAcceptOrgInvite(inv.token)}
                      className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700"
                    >
                      Accept &amp; Join {inv.orgName}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. Auto-Discovered @domain.com or GitHub Org Organisations */}
          {!activeOrgId && domainMatchedOrgs.length > 0 && (
            <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/60 p-5">
              <div className="text-xs font-bold tracking-wider text-emerald-800 uppercase">
                {domainMatchedOrgs.some((o) => o.matchSource === "github_org")
                  ? "Matched Your GitHub Organisation"
                  : `Matched Your Work Email (@${workDomain})`}
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Found your company&apos;s existing organisation via{" "}
                {domainMatchedOrgs
                  .map((o) =>
                    o.matchSource === "github_org"
                      ? `GitHub org @${o.matchedValue}`
                      : o.matchedValue || `@${workDomain}`,
                  )
                  .filter((v, idx, arr) => arr.indexOf(v) === idx)
                  .join(", ")}
                .
              </p>
              <div className="mt-3 space-y-2.5">
                {domainMatchedOrgs.map((org) => (
                  <div
                    key={org.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {org.name}
                        </span>
                        {org.matchedValue && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            {org.matchSource === "github_org"
                              ? `GitHub @${org.matchedValue}`
                              : org.matchedValue}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {org.memberCount}{" "}
                        {org.memberCount === 1 ? "member" : "members"}
                        {org.teams.length > 0 &&
                          ` • Teams: ${org.teams.map((t) => t.name).join(", ")}`}
                      </div>
                    </div>

                    {org.domainJoinPolicy === "auto_join" ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleJoinDomainOrg(org.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        Join {org.name}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : org.hasPendingRequest ? (
                      <span className="rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800">
                        Approval Requested
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleRequestOrgJoin(org.id)}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        Request to Join
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeOrgId ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Connected to {activeOrgName}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Choose your primary team inside {activeOrgName}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveOrgId(null);
                    setActiveOrgName("");
                  }}
                  className="text-xs font-semibold text-brand-600 hover:underline"
                >
                  Join or create a different org
                </button>
              </div>

              {orgTeams.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Your Primary Team
                  </label>
                  <select
                    value={selectedTeamId}
                    onChange={(e) => setSelectedTeamId(e.target.value)}
                    className="mt-1.5 w-full max-w-md rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                  >
                    {orgTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end border-t border-slate-100 pt-5">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Continue to Role Details
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Mode Switcher: Join Existing vs Create New */}
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">
                <button
                  type="button"
                  onClick={() => setOrgMode("join")}
                  className={`rounded-xl py-2.5 text-xs font-bold transition ${
                    orgMode === "join"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Join Existing Organisation
                </button>
                <button
                  type="button"
                  onClick={() => setOrgMode("create")}
                  className={`rounded-xl py-2.5 text-xs font-bold transition ${
                    orgMode === "create"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Create New Organisation
                </button>
              </div>

              {orgMode === "join" ? (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Connect to an existing organisation
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Paste an invite link or code from your org admin, or
                      search by company name or domain (e.g.{" "}
                      <code>{workDomain || "microsoft.com"}</code>) to request
                      access.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <label className="block text-xs font-bold text-slate-800">
                      Join with Invite Link or Code
                    </label>
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={inviteCodeInput}
                        onChange={(e) => setInviteCodeInput(e.target.value)}
                        placeholder="Paste invite URL or code (e.g. join_a1b2c3d4)"
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={saving || !inviteCodeInput.trim()}
                        onClick={handleJoinWithCodeOrLink}
                        className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50"
                      >
                        Join Org
                      </button>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 p-4">
                    <label className="block text-xs font-bold text-slate-800">
                      Request to Join by Organisation Name or Domain
                    </label>
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={orgSearchQuery}
                        onChange={(e) => setOrgSearchQuery(e.target.value)}
                        placeholder="e.g. Microsoft or microsoft.com"
                        className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={saving || !orgSearchQuery.trim()}
                        onClick={() => handleRequestOrgJoin()}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        Request Access
                      </button>
                    </div>

                    {myJoinRequests.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        {myJoinRequests.map((reqItem) => (
                          <div
                            key={reqItem.id}
                            className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900"
                          >
                            <span>
                              Requested to join{" "}
                              <strong>{reqItem.orgName}</strong>
                            </span>
                            <span className="font-semibold">
                              Pending Admin Approval
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="text-xs text-slate-500">
                      Waiting on an admin invite? Finish your profile first and
                      join anytime.
                    </span>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Skip for Now
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Create your organisation &amp; starter teams
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      You will control this organisation, invite coworkers, and
                      choose whether teammates with your company email domain
                      can auto-join.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Organisation Name
                      </label>
                      <input
                        type="text"
                        value={newOrgName}
                        onChange={(e) => setNewOrgName(e.target.value)}
                        placeholder="e.g. Northstar Labs"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Short Description{" "}
                        <span className="font-normal text-slate-400">
                          (Optional)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={newOrgDescription}
                        onChange={(e) => setNewOrgDescription(e.target.value)}
                        placeholder="What your company or group builds"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Work email{" "}
                          <span className="font-normal text-slate-400">
                            (you@company.com)
                          </span>
                        </label>
                        <input
                          type="text"
                          value={newOrgDomain}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNewOrgDomain(val);
                            if (
                              val.trim() &&
                              newOrgDomainPolicy === "invite_only"
                            ) {
                              setNewOrgDomainPolicy("auto_join");
                            }
                          }}
                          placeholder="you@company.com"
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          GitHub Organisation{" "}
                          <span className="font-normal text-slate-400">
                            (Optional)
                          </span>
                        </label>
                        <input
                          type="text"
                          value={newOrgGithubOrg}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNewOrgGithubOrg(val);
                            if (
                              val.trim() &&
                              newOrgDomainPolicy === "invite_only"
                            ) {
                              setNewOrgDomainPolicy("auto_join");
                            }
                          }}
                          placeholder="e.g. APlusFinance"
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Teammate Sign-Up Rule
                        </label>
                        <select
                          value={newOrgDomainPolicy}
                          onChange={(e) =>
                            setNewOrgDomainPolicy(
                              e.target.value as DomainJoinPolicy,
                            )
                          }
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                        >
                          <option value="auto_join">
                            Allow auto-join (Domain or GitHub org)
                          </option>
                          <option value="request_approval">
                            Show org &amp; require admin approval
                          </option>
                          <option value="invite_only">
                            Invite-only (Invite link or code only)
                          </option>
                        </select>
                      </div>
                    </div>

                    <DomainEmailProof
                      value={newOrgDomain}
                      accountEmail={userEmail}
                      onReady={setDomainReady}
                    />

                    {userGithubOrgs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-slate-500">
                          Your GitHub orgs:
                        </span>
                        {userGithubOrgs.map((ghOrg) => {
                          const selected =
                            newOrgGithubOrg.trim().toLowerCase() ===
                            ghOrg.toLowerCase();
                          return (
                            <button
                              key={ghOrg}
                              type="button"
                              onClick={() => {
                                setNewOrgGithubOrg(ghOrg);
                                if (newOrgDomainPolicy === "invite_only") {
                                  setNewOrgDomainPolicy("auto_join");
                                }
                              }}
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                                selected
                                  ? "border-brand-600 bg-brand-600 text-white"
                                  : "border-slate-300 bg-white text-slate-700 hover:border-brand-500"
                              }`}
                            >
                              @{ghOrg}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Starter Teams to Create
                    </label>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Your sign-up role (<strong>{resolvedDepartment}</strong>)
                      is already included. Toggle any others or add custom
                      teams.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {Array.from(
                        new Set([resolvedDepartment, ...COMMON_STARTER_TEAMS]),
                      ).map((tName) => {
                        const checked = starterTeamNames.includes(tName);
                        return (
                          <button
                            key={tName}
                            type="button"
                            onClick={() => toggleStarterTeam(tName)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                              checked
                                ? "border-brand-600 bg-brand-600 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {checked && (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            {tName}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 flex max-w-md gap-2">
                      <input
                        type="text"
                        value={customTeamInput}
                        onChange={(e) => setCustomTeamInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addCustomStarterTeam();
                          }
                        }}
                        placeholder="Add another custom team (e.g. Platform, Compliance)"
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={addCustomStarterTeam}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        + Add Team
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-end border-t border-slate-100 pt-5">
                    <button
                      type="button"
                      disabled={saving || !domainReady}
                      onClick={handleCreateOrgAndContinue}
                      className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          Create Org &amp; Continue
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Your role &amp; what coworkers ask you about
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Helps teammates and AI know what you own and when to check your
              cards.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Role / Function in Organisation
              </label>
              <select
                value={roleChoice}
                onChange={(e) =>
                  setRoleChoice(e.target.value as PresetRoleCategory | "other")
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
              >
                {SIGNUP_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Job Title
              </label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder={activeRolePreset.titlePlaceholder}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>

            {!workDomain && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Work Contact Email{" "}
                  <span className="font-normal text-slate-400">
                    (Optional — signed in via {userEmail || "GitHub"})
                  </span>
                </label>
                <input
                  type="email"
                  value={workEmail}
                  onChange={(e) => setWorkEmail(e.target.value)}
                  placeholder="e.g. james@company.com"
                  className="mt-1.5 w-full max-w-md rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
            )}
          </div>

          {roleChoice === "other" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Custom Role / Function Name
              </label>
              <input
                type="text"
                value={customRoleText}
                onChange={(e) => setCustomRoleText(e.target.value)}
                placeholder="e.g. Security & Risk, Data Science, Customer Success"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              What do coworkers usually come to you for?
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Select any that apply, or add your own topics under Other.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {Array.from(
                new Set([
                  ...activeRolePreset.responsibilityChips,
                  ...askMeAbout,
                ]),
              ).map((chip) => {
                const selected = askMeAbout.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => toggleAskChip(chip)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? "border-brand-600 bg-brand-600 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex max-w-md gap-2">
              <input
                type="text"
                value={customTopicInput}
                onChange={(e) => setCustomTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomAskChip();
                  }
                }}
                placeholder="Other topic people ask you about..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={addCustomAskChip}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                + Add
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Short Summary of What You Own
            </label>
            <textarea
              rows={3}
              value={whatIOwn}
              onChange={(e) => setWhatIOwn(e.target.value)}
              placeholder="Briefly describe the systems, agreements, processes, or decisions you manage..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Continue to Tools
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <ContextualConnectorAsks
            department={resolvedDepartment}
            jobTitle={jobTitle}
            whatYouDo={whatIOwn}
            connections={connectionsStatus}
            preferredTools={preferredTools}
            returnToPath="/onboarding?step=3&ghAutoRetrieve=1"
            githubAutoRetrieve={ghAutoRetrieve}
            githubReviewOrgAccess={ghReviewOrgAccess}
            onPreferredToolsChange={setPreferredTools}
            onOpenProvider={setOpenDrawerProvider}
            onCaptureContext={(doc) => {
              setContextDocs((prev) => [
                {
                  id: `doc-${Date.now()}`,
                  title: doc.title,
                  content: doc.content,
                  docType: doc.docType,
                  addedAt: new Date().toISOString(),
                },
                ...prev.filter((d) => d.title !== doc.title),
              ]);
            }}
          />

          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Anything else you want on the card?
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              The list above is based on your signup. Add another workplace tool
              only if teammates should check it too.
            </p>
          </div>

          <ConnectionsBar
            statuses={connectionsStatus}
            onOpenProvider={(prov) => setOpenDrawerProvider(prov)}
            importedSkillsCount={personalSkills.length}
            importedPromptsCount={personalSystemPrompts.length}
          />

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {(Object.keys(TOOL_CONNECTOR_CATALOG) as ToolKey[])
              .filter((k) => k !== "other")
              .map((key) => {
                const item = TOOL_CONNECTOR_CATALOG[key];
                const selected = preferredTools.some((t) => t.toolKey === key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleToolPreference(key)}
                    className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                      selected
                        ? "border-brand-600 bg-brand-50/70"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        {item.name}
                      </span>
                      {selected && (
                        <CheckCircle2 className="h-4 w-4 text-brand-600" />
                      )}
                    </div>
                    <span className="mt-0.5 text-[11px] text-slate-500">
                      {item.category}
                    </span>
                  </button>
                );
              })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <label className="block text-xs font-bold text-slate-800">
              Other Tool (Add any custom workplace tool)
            </label>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={customToolName}
                onChange={(e) => setCustomToolName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomToolPreference();
                  }
                }}
                placeholder="e.g. Figma, Snowflake, Datadog, PagerDuty"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={addCustomToolPreference}
                className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                + Add Custom Tool
              </button>
            </div>
          </div>

          {preferredTools.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Selected Tools &amp; Key Sources ({preferredTools.length})
              </div>
              {preferredTools.map((tool, idx) => {
                const meta = TOOL_CONNECTOR_CATALOG[tool.toolKey];
                return (
                  <div
                    key={tool.id}
                    className="space-y-2.5 rounded-2xl border border-slate-200 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Wrench className="h-4 w-4 text-brand-600" />
                        <span className="text-sm font-bold text-slate-900">
                          {tool.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPreferredTools((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {tool.toolKey === "github" ? (
                      <p className="text-[11px] text-slate-500">
                        GitHub permissions, org repos, and follow-up questions
                        are in the connect step above.
                      </p>
                    ) : (
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            {meta.resourceLabel} (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={tool.resources.join(", ")}
                            onChange={(e) => {
                              const list = e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean);
                              setPreferredTools((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, resources: list }
                                    : item,
                                ),
                              );
                            }}
                            placeholder={meta.resourcePlaceholder}
                            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            What lives here?
                          </label>
                          <input
                            type="text"
                            value={tool.notes}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPreferredTools((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, notes: val } : item,
                                ),
                              );
                            }}
                            placeholder="Why teammates should check this source"
                            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Continue to Context
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Add context for the questions teammates typically ask you
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {contextGuide.whyItMatters}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                Example for {resolvedDepartment}: &ldquo;
                {contextGuide.exampleTitle}&rdquo;
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!noteTitle.trim()) {
                    setNoteTitle(contextGuide.exampleTitle);
                  }
                  setNoteContent((prev) =>
                    prev.trim()
                      ? `${prev}\n${contextGuide.blankOutline}`
                      : contextGuide.blankOutline,
                  );
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-brand-700 hover:bg-brand-50"
              >
                Use 3-Point Outline
              </button>
            </div>
            <ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-600">
              {contextGuide.exampleBullets.map((b, i) => (
                <li key={i}>• {b}</li>
              ))}
            </ul>
          </div>

          <QuestionsAndDocsImporter
            onSelectQuestionPrompt={(title, starterContent) => {
              setNoteTitle(title);
              setNoteContent(starterContent);
            }}
          />

          <div className="space-y-2.5 rounded-2xl border border-slate-200 p-4">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder={`Topic title (e.g. ${contextGuide.exampleTitle})`}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <textarea
              rows={4}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder={contextGuide.blankOutline}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="cursor-pointer text-xs font-semibold text-brand-600 hover:underline">
                Or upload .md / .txt / .json note
                <input
                  type="file"
                  accept=".txt,.md,.csv,.json"
                  onChange={handleUploadContextFile}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={handleAddContextNote}
                disabled={!noteTitle.trim() || !noteContent.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Context Note
              </button>
            </div>
          </div>

          {contextDocs.length > 0 && (
            <div className="space-y-2">
              {contextDocs.map((d, idx) => (
                <div
                  key={d.id || idx}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">{d.title}</span>{" "}
                    <span className="text-slate-500">
                      ({d.content.length} chars)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setContextDocs((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-rose-600 hover:text-rose-800"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {draftCard && (
            <div className="space-y-4 rounded-2xl border-2 border-brand-200 bg-brand-50/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold tracking-wider text-brand-700 uppercase">
                    Ready to Publish
                  </span>
                  <h3 className="text-base font-bold text-slate-900">
                    Your First Capability Card Preview
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={publishingCard}
                  onClick={handlePublishFirstCard}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  {publishingCard ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Publish First Card
                </button>
              </div>

              <div className="space-y-2.5">
                <input
                  type="text"
                  value={draftCard.title}
                  onChange={(e) =>
                    setDraftCard({ ...draftCard, title: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                />
                <textarea
                  rows={2}
                  value={draftCard.summary}
                  onChange={(e) =>
                    setDraftCard({ ...draftCard, summary: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <div className="text-xs text-slate-600">
                  <strong>{draftCard.concepts.length}</strong> topics •{" "}
                  <strong>{draftCard.rules.length}</strong> rules •{" "}
                  <strong>{draftCard.toolConnectors.length}</strong> tool
                  connectors
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving || generatingCard}
                onClick={handleFinishAndSkipCard}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Skip for Now"}
              </button>

              {!draftCard && (
                <>
                  <button
                    type="button"
                    disabled={saving || generatingCard}
                    onClick={async () => {
                      dispatchBoot({ type: "start", task: "saving" });
                      try {
                        await saveProfileToServer();
                        router.push("/cards/new?fromProfile=1");
                      } catch (err) {
                        dispatchBoot({
                          type: "fail",
                          message:
                            err instanceof Error
                              ? err.message
                              : "Could not save profile.",
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-xs font-bold text-brand-700 hover:bg-brand-100 disabled:opacity-50"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    Voice / Text Interview
                  </button>

                  <button
                    type="button"
                    disabled={generatingCard || saving}
                    onClick={handleGenerateFirstCard}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
                  >
                    {generatingCard ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Building...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Build Skill Card Now
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ConnectionDrawer
        openProvider={openDrawerProvider}
        onClose={() => setOpenDrawerProvider(null)}
        returnToPath="/onboarding?step=3"
        personalMcpToken={personalMcpToken}
        onStatusUpdated={(next) => setConnectionsStatus(next)}
        onImportAIItems={({ skills, systemPrompts, notes }) => {
          const now = new Date().toISOString();
          setPersonalSkills((prev) => [
            ...prev,
            ...skills.map((s, idx) => ({
              id: `skill-${Date.now()}-${idx}`,
              ...s,
              addedAt: now,
            })),
          ]);
          setPersonalSystemPrompts((prev) => [
            ...prev,
            ...systemPrompts.map((p, idx) => ({
              id: `sp-${Date.now()}-${idx}`,
              ...p,
              addedAt: now,
            })),
          ]);
          if (notes.length > 0) {
            setContextDocs((prev) => [
              ...prev,
              ...notes.map((n, idx) => ({
                id: `doc-${Date.now()}-${idx}`,
                title: n.title,
                content: n.content,
                docType: n.docType,
                addedAt: now,
              })),
            ]);
          }
        }}
        onSelectScopedResources={({ toolKey, providerName, resources }) => {
          setPreferredTools((prev) => {
            const idx = prev.findIndex((t) => t.toolKey === toolKey);
            if (idx >= 0) {
              return prev.map((t, i) => (i === idx ? { ...t, resources } : t));
            }
            return [
              ...prev,
              {
                id: `tool-${Date.now()}-${toolKey}`,
                toolKey,
                name: providerName,
                resources,
                notes: `${providerName} connected source`,
              },
            ];
          });
        }}
      />
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-500">
          Loading setup...
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
