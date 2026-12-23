/**
 * @title Skill Card Studio Page
 * @notice Build a shareable Skill Card by picking sources first, then a voice and text interview shaped by those files. A card can also be context only.
 */
"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  Sparkles,
  Wrench,
  Bookmark,
  StickyNote,
  CheckCircle2,
  Plus,
  Trash2,
  Loader2,
  Users,
  AlertTriangle,
  Globe,
  Lock,
  Building2,
} from "lucide-react";
import {
  DEPARTMENT_TEMPLATES,
  getContextGuideForRole,
  resolveTemplateForDepartment,
  TOOL_CONNECTOR_CATALOG,
} from "@/lib/catalog/templates-and-tools";
import {
  ConnectionDrawer,
  ConnectionsBar,
  googleDriveOAuthReturnPending,
} from "@/components/connectors/connection-drawer";
import { GitHubAutoRetriever } from "@/components/connectors/github-auto-retriever";
import { QuestionsAndDocsImporter } from "@/components/connectors/questions-and-docs-importer";
import { filesToAttachedDocuments } from "@/components/connectors/document-attachments";
import {
  CardBookmark,
  CardSkill,
  CardSystemPrompt,
  CardVisibility,
  ConnectionProviderKey,
  Department,
  PublicConnectionStatus,
  Team,
  ToolKey,
  UserToolPreference,
} from "@/lib/types";
import { WorkflowExportPanel } from "@/components/cards/workflow-export-panel";
import { VoiceTextInterviewer } from "@/components/interview/voice-text-interviewer";
import { type PickerRepo } from "@/components/interview/repo-picker";
import {
  SourceStep,
  type ListedSource,
} from "@/components/interview/source-step";
import { interviewChatBusy, studioWorkReducer } from "@/lib/state/machines";

interface DraftConnector {
  toolKey: ToolKey;
  name: string;
  requirement: "required" | "optional";
  resources: string[];
  whyNeeded: string;
  notes?: string;
}

type ScanBrief = {
  summary: string;
  questions: string[];
  rules: Array<{
    title: string;
    instruction: string;
    authoritySource: string;
  }>;
  failures: string[];
  excerpt: string;
};

type PickedResource = {
  provider: "google_drive" | "slack" | "notion";
  id: string;
  label: string;
  target: string;
};

function formatScanBrief(brief: ScanBrief): string {
  return [
    brief.summary ? `Summary: ${brief.summary}` : "",
    brief.questions.length
      ? `Optional question ideas. Skip any the creator already answered, and do not ask file trivia:\n${brief.questions
          .map((question, index) => `${index + 1}. ${question}`)
          .join("\n")}`
      : "",
    brief.rules.length
      ? `Inferred rules (not confirmed):\n${brief.rules
          .map(
            (rule) =>
              `- ${rule.title}: ${rule.instruction} (${rule.authoritySource})`,
          )
          .join("\n")}`
      : "",
    brief.failures.length
      ? `Could not read:\n${brief.failures.map((failure) => `- ${failure}`).join("\n")}`
      : "",
    brief.excerpt ? `Excerpts:\n${brief.excerpt}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

interface DraftBookmark {
  label: string;
  target: string;
  toolKey?: ToolKey;
  note: string;
  isPrivate?: boolean;
}

const VISIBILITY_OPTIONS: Array<{
  value: CardVisibility;
  label: string;
  description: string;
  icon: typeof Lock;
}> = [
  {
    value: "private",
    label: "Private",
    description: "Invite-only. Only people you share with can open it.",
    icon: Lock,
  },
  {
    value: "org_stub_requestable",
    label: "Org discoverable",
    description: "Teammates can find a stub and request access.",
    icon: Building2,
  },
  {
    value: "public",
    label: "Public",
    description: "Anyone with the link can view (no login required).",
    icon: Globe,
  },
];

type OrgChoice = { id: string; name: string };

function cardPlacementPayload(
  placement: string,
  teamsByOrgId: Record<string, Team[]>,
): { personal?: boolean; orgId?: string; teamId?: string } {
  if (placement.startsWith("team:")) {
    const teamId = placement.slice("team:".length);
    const team = Object.values(teamsByOrgId)
      .flat()
      .find((item) => item.id === teamId);
    if (team) return { orgId: team.orgId, teamId: team.id };
  }
  if (placement.startsWith("org:")) {
    const orgId = placement.slice("org:".length);
    if (orgId) return { orgId };
  }
  return { personal: true };
}

function cardPlacementLabel(
  placement: string,
  orgChoices: OrgChoice[],
  teamsByOrgId: Record<string, Team[]>,
): string {
  if (placement.startsWith("team:")) {
    const teamId = placement.slice("team:".length);
    for (const [orgId, teams] of Object.entries(teamsByOrgId)) {
      const team = teams.find((item) => item.id === teamId);
      if (!team) continue;
      const orgName = orgChoices.find((org) => org.id === orgId)?.name;
      return orgName ? `${orgName} · ${team.name}` : team.name;
    }
  }
  if (placement.startsWith("org:")) {
    const orgId = placement.slice("org:".length);
    return orgChoices.find((org) => org.id === orgId)?.name || "Organisation";
  }
  return "Personal";
}

interface DraftCard {
  title: string;
  department: Department;
  tagline: string;
  summary: string;
  outOfScope: string;
  visibility: CardVisibility;
  toolConnectors: DraftConnector[];
  bookmarks: DraftBookmark[];
  rules: Array<{
    title: string;
    instruction: string;
    authoritySource: string;
    conceptNames: string[];
  }>;
  concepts: Array<{
    name: string;
    summary: string;
    details: string;
    relatedConceptNames: string[];
  }>;
  exampleQuestions: Array<{
    question: string;
    whyItMatters: string;
    investigationHint: string;
    conceptNames: string[];
  }>;
}

function CreateCardStudioContent() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromProfile = searchParams.get("fromProfile") === "1";
  const returnedFromGithubOAuth =
    searchParams.get("ghReviewOrgAccess") === "1" ||
    searchParams.get("ghAutoRetrieve") === "1";

  const [department, setDepartment] = useState<Department>("Engineering");
  const [orgChoices, setOrgChoices] = useState<OrgChoice[]>([]);
  const [teamsByOrgId, setTeamsByOrgId] = useState<Record<string, Team[]>>({});
  const [placement, setPlacement] = useState("personal");
  const placementTouched = useRef(false);
  const [profileSummarySeed, setProfileSummarySeed] = useState<string>("");

  const [leftTab, setLeftTab] = useState<
    "sources" | "interview" | "connectors" | "bookmarks" | "notes"
  >("sources");
  const [sourceRepos, setSourceRepos] = useState<PickerRepo[]>([]);
  const [pickedResources, setPickedResources] = useState<PickedResource[]>([]);
  const [listedResources, setListedResources] = useState<
    Record<PickedResource["provider"], ListedSource[]>
  >({
    google_drive: [],
    slack: [],
    notion: [],
  });
  const [contextOnly, setContextOnly] = useState(false);
  const [scanBrief, setScanBrief] = useState<ScanBrief | null>(null);
  const [scanOwnedTargets, setScanOwnedTargets] = useState<string[]>([]);
  const [scanOwnedNoteTitles, setScanOwnedNoteTitles] = useState<string[]>([]);

  const [selectedConnectors, setSelectedConnectors] = useState<
    DraftConnector[]
  >([]);
  const [customToolInput, setCustomToolInput] = useState("");

  const [bookmarks, setBookmarks] = useState<DraftBookmark[]>([]);
  const [privateRepoTargets, setPrivateRepoTargets] = useState<string[]>([]);
  const [bmLabel, setBmLabel] = useState("");
  const [bmTarget, setBmTarget] = useState("");
  const [bmNote, setBmNote] = useState("");
  const [bmToolKey, setBmToolKey] = useState<ToolKey>("github");

  const [docs, setDocs] = useState<
    Array<{
      title: string;
      content: string;
      docType: "notes" | "policy" | "playbook" | "faq" | "repo_summary";
    }>
  >([]);
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newDocContent, setNewDocContent] = useState("");

  const [skills, setSkills] = useState<Array<Omit<CardSkill, "id">>>([]);
  const [systemPrompts, setSystemPrompts] = useState<
    Array<Omit<CardSystemPrompt, "id">>
  >([]);
  const [connectionsStatus, setConnectionsStatus] = useState<
    PublicConnectionStatus[]
  >([]);
  const [personalMcpToken, setPersonalMcpToken] = useState("");
  const [openDrawerProvider, setOpenDrawerProvider] =
    useState<ConnectionProviderKey | null>(null);

  const [draft, setDraft] = useState<DraftCard | null>(null);
  const [studio, dispatchStudio] = useReducer(studioWorkReducer, {
    status: "idle",
    error: null,
  });
  const activityRef = useRef<
    "listing" | "scanning" | "chatting" | "extracting" | "publishing" | null
  >(null);
  const chatStatusRef = useRef("ready");
  const beginActivity = (
    task: "listing" | "scanning" | "chatting" | "extracting" | "publishing",
  ) => {
    if (activityRef.current) return false;
    if (interviewChatBusy(chatStatusRef.current) && task !== "chatting") {
      return false;
    }
    activityRef.current = task;
    dispatchStudio({ type: "start", task });
    return true;
  };
  const finishActivity = (
    task: "listing" | "scanning" | "chatting" | "extracting" | "publishing",
    message?: string,
  ) => {
    if (activityRef.current !== task) return;
    activityRef.current = null;
    if (message) dispatchStudio({ type: "fail", message });
    else dispatchStudio({ type: "done" });
  };
  const extracting = studio.status === "busy" && studio.task === "extracting";
  const publishing = studio.status === "busy" && studio.task === "publishing";
  const resourcesLoading =
    studio.status === "busy" && studio.task === "listing";
  const scanningSources =
    studio.status === "busy" && studio.task === "scanning";
  const errorMsg = studio.status === "idle" ? studio.error : null;
  const sourceError = errorMsg;

  const activeTemplate = useMemo(
    () => resolveTemplateForDepartment(department),
    [department],
  );
  const contextGuide = useMemo(
    () => getContextGuideForRole(department),
    [department],
  );

  useEffect(() => {
    if (!returnedFromGithubOAuth) return;
    setLeftTab("sources");
    setOpenDrawerProvider("github");
  }, [returnedFromGithubOAuth]);

  useEffect(() => {
    if (!googleDriveOAuthReturnPending()) return;
    setLeftTab("sources");
    setOpenDrawerProvider("google_drive");
  }, []);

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
          return r.ok ? r.json() : null;
        })
        .then(async (data) => {
          if (!data?.user) return;
          const u = data.user;
          if (u.department) setDepartment(u.department);
          if (Array.isArray(u.connectionsStatus)) {
            setConnectionsStatus(u.connectionsStatus);
          }
          if (u.personalMcpToken) {
            setPersonalMcpToken(u.personalMcpToken);
          }
          if (Array.isArray(u.personalSkills) && u.personalSkills.length > 0) {
            setSkills(u.personalSkills);
          }
          if (
            Array.isArray(u.personalSystemPrompts) &&
            u.personalSystemPrompts.length > 0
          ) {
            setSystemPrompts(u.personalSystemPrompts);
          }
          if (Array.isArray(u.connectionsStatus)) {
            setConnectionsStatus(u.connectionsStatus);
          }
          if (u.personalMcpToken) {
            setPersonalMcpToken(u.personalMcpToken);
          }
          if (Array.isArray(u.personalSkills) && u.personalSkills.length > 0) {
            setSkills(u.personalSkills);
          }
          if (
            Array.isArray(u.personalSystemPrompts) &&
            u.personalSystemPrompts.length > 0
          ) {
            setSystemPrompts(u.personalSystemPrompts);
          }

          const orgs: OrgChoice[] = Array.isArray(data.organizations)
            ? data.organizations
                .filter(
                  (org: { id?: string; name?: string }) => org?.id && org?.name,
                )
                .map((org: { id: string; name: string }) => ({
                  id: org.id,
                  name: org.name,
                }))
            : [];
          setOrgChoices(orgs);

          const seededTeams: Record<string, Team[]> = {};
          const activeOrgId =
            data.activeOrg?.id &&
            orgs.some((org) => org.id === data.activeOrg.id)
              ? data.activeOrg.id
              : orgs[0]?.id;
          if (activeOrgId && Array.isArray(data.teams)) {
            seededTeams[activeOrgId] = data.teams;
          }
          setTeamsByOrgId(seededTeams);

          const pickPlacement = (orgId: string, teams: Team[]) => {
            const matched = teams.find(
              (team) =>
                team.name.toLowerCase() ===
                String(u.department || "").toLowerCase(),
            );
            return matched ? `team:${matched.id}` : `org:${orgId}`;
          };

          if (!placementTouched.current) {
            setPlacement(
              activeOrgId
                ? pickPlacement(activeOrgId, seededTeams[activeOrgId] || [])
                : "personal",
            );
          }

          if (orgs.length > 0) {
            const details = await Promise.all(
              orgs.map(async (org) => {
                try {
                  const res = await fetch(`/api/orgs/${org.id}`);
                  if (!res.ok) {
                    return [org.id, seededTeams[org.id] || []] as const;
                  }
                  const detail = await res.json();
                  const teams = Array.isArray(detail.teams)
                    ? (detail.teams as Team[])
                    : seededTeams[org.id] || [];
                  return [org.id, teams] as const;
                } catch {
                  return [org.id, seededTeams[org.id] || []] as const;
                }
              }),
            );
            const loaded = Object.fromEntries(details) as Record<
              string,
              Team[]
            >;
            setTeamsByOrgId(loaded);
            if (!placementTouched.current && activeOrgId) {
              setPlacement(
                pickPlacement(activeOrgId, loaded[activeOrgId] || []),
              );
            }
          }

          if (Array.isArray(u.preferredTools) && u.preferredTools.length > 0) {
            setSelectedConnectors(
              u.preferredTools.map((pt: UserToolPreference) => ({
                toolKey: pt.toolKey,
                name: pt.name,
                requirement: "optional" as const,
                resources: pt.resources || [],
                whyNeeded:
                  pt.notes ||
                  `Connect ${pt.name} in Claude, ChatGPT, or Copilot.`,
              })),
            );

            // Seed bookmarks from user's saved tool resources
            const seededBookmarks: DraftBookmark[] = [];
            for (const pt of u.preferredTools as UserToolPreference[]) {
              for (const resItem of pt.resources || []) {
                seededBookmarks.push({
                  label: resItem.split("/").pop() || resItem,
                  target: resItem,
                  toolKey: pt.toolKey,
                  note: pt.notes || `${pt.name} bookmark`,
                });
              }
            }
            if (seededBookmarks.length > 0) {
              setBookmarks(seededBookmarks);
            }
          } else {
            const tmpl = resolveTemplateForDepartment(
              u.department || "Engineering",
            );
            setSelectedConnectors(
              tmpl.suggestedTools.slice(0, 1).map((tk) => ({
                toolKey: tk,
                name: TOOL_CONNECTOR_CATALOG[tk].name,
                requirement: "optional",
                resources: [],
                whyNeeded: `Connect ${TOOL_CONNECTOR_CATALOG[tk].name} in Claude, ChatGPT, or Copilot.`,
              })),
            );
          }

          const seedLines = [
            u.whatIOwn ? `What I own: ${u.whatIOwn}` : "",
            Array.isArray(u.askMeAbout) && u.askMeAbout.length > 0
              ? `Ask me about: ${u.askMeAbout.join(", ")}`
              : "",
          ]
            .filter(Boolean)
            .join("\n");
          setProfileSummarySeed(seedLines);

          if (fromProfile && Array.isArray(u.personalContextDocs)) {
            setDocs(
              u.personalContextDocs.map(
                (d: { title: string; content: string }) => ({
                  title: d.title,
                  content: d.content,
                  docType: "notes" as const,
                }),
              ),
            );
          }
        })
        .catch(() => {});
    }
  }, [status, router, fromProfile]);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    if (!beginActivity("listing")) return;
    Promise.all(
      (["google_drive", "slack", "notion"] as const).map(async (provider) => {
        const res = await fetch(
          `/api/connectors/connections?provider=${provider}&listResources=1`,
        );
        const data = await res.json().catch(() => ({}));
        const resources = Array.isArray(data.resources)
          ? (data.resources as ListedSource[])
          : [];
        return [provider, resources] as const;
      }),
    )
      .then((rows) => {
        if (cancelled) return;
        const next: Record<PickedResource["provider"], ListedSource[]> = {
          google_drive: [],
          slack: [],
          notion: [],
        };
        for (const [provider, resources] of rows) next[provider] = resources;
        setListedResources(next);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) finishActivity("listing");
      });
    return () => {
      cancelled = true;
      finishActivity("listing");
    };
  }, [status, openDrawerProvider]);

  const interviewBodyRef = useRef({
    department,
    selectedConnectors,
    bookmarks,
    docs,
    profileSummarySeed,
    sourceRepos,
    scanBrief,
    contextOnly,
  });
  interviewBodyRef.current = {
    department,
    selectedConnectors,
    bookmarks,
    docs,
    profileSummarySeed,
    sourceRepos,
    scanBrief,
    contextOnly,
  };

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/interview/chat",
        body: () => ({
          department: interviewBodyRef.current.department,
          selectedTools: interviewBodyRef.current.selectedConnectors.map(
            (c) => c.name,
          ),
          bookmarksSummary: interviewBodyRef.current.bookmarks
            .map((b) => `${b.label} (${b.target}): ${b.note}`)
            .join("\n"),
          selectedRepos: Array.from(
            new Set([
              ...interviewBodyRef.current.sourceRepos.map(
                (repo) => repo.fullName,
              ),
              ...interviewBodyRef.current.bookmarks
                .filter(
                  (bookmark) =>
                    (!bookmark.toolKey || bookmark.toolKey === "github") &&
                    bookmark.target.includes("/"),
                )
                .map((bookmark) => bookmark.target),
            ]),
          ),
          contextOnly: interviewBodyRef.current.contextOnly,
          openingQuestion: interviewBodyRef.current.contextOnly
            ? ""
            : interviewBodyRef.current.scanBrief?.questions[0] || "",
          scanBrief:
            interviewBodyRef.current.contextOnly ||
            !interviewBodyRef.current.scanBrief
              ? ""
              : formatScanBrief(interviewBodyRef.current.scanBrief),
          attachedDocsSummary: [
            interviewBodyRef.current.profileSummarySeed,
            ...interviewBodyRef.current.docs.map(
              (d) => `${d.title}: ${d.content.slice(0, 300)}`,
            ),
          ]
            .filter(Boolean)
            .join("\n"),
        }),
      }),
    [],
  );

  const applyGitHubSuggestions = useCallback(
    (
      repos: Array<{
        fullName: string;
        description?: string;
        private?: boolean;
      }>,
    ) => {
      if (!repos.length) return;
      const names = repos.map((r) => r.fullName).filter(Boolean);
      setSelectedConnectors((prev) => {
        const existing = prev.find((c) => c.toolKey === "github");
        if (existing) {
          const merged = Array.from(
            new Set([...(existing.resources || []), ...names]),
          );
          return prev.map((c) =>
            c.toolKey === "github"
              ? {
                  ...c,
                  resources: merged,
                  whyNeeded:
                    c.whyNeeded ||
                    "Live GitHub repos the interviewer pulled for this card.",
                }
              : c,
          );
        }
        return [
          ...prev,
          {
            toolKey: "github" as ToolKey,
            name: "GitHub",
            requirement: "optional" as const,
            resources: names,
            whyNeeded:
              "Live GitHub repos the interviewer pulled for this card.",
          },
        ];
      });
      setBookmarks((prev) => {
        const next = [...prev];
        for (const repo of repos) {
          if (next.some((b) => b.target === repo.fullName)) continue;
          next.push({
            label: repo.fullName.split("/").pop() || repo.fullName,
            target: repo.fullName,
            toolKey: "github",
            note:
              repo.description?.trim() ||
              `Included from connected GitHub${
                repo.private ? " (private)" : ""
              }.`,
            isPrivate: repo.private,
          });
        }
        return next;
      });
    },
    [],
  );

  const handleToggleRepo = useCallback((repo: PickerRepo, checked: boolean) => {
    setSourceRepos((prev) => {
      const without = prev.filter(
        (item) => item.fullName.toLowerCase() !== repo.fullName.toLowerCase(),
      );
      if (!checked) return without;
      return [...without, repo];
    });
  }, []);

  const handleClearGithub = useCallback(() => {
    setSourceRepos([]);
    setSelectedConnectors((prev) =>
      prev.filter((connector) => connector.toolKey !== "github"),
    );
  }, []);

  const handleAttachedDocsChange = useCallback(
    (
      next: Array<{
        title: string;
        content: string;
        docType: "notes" | "policy" | "playbook" | "faq";
      }>,
    ) => {
      setDocs(
        next.map((doc) => ({
          title: doc.title,
          content: doc.content,
          docType: doc.docType,
        })),
      );
    },
    [],
  );

  const handleDisconnectProvider = useCallback(
    async (provider: ConnectionProviderKey) => {
      try {
        const res = await fetch("/api/connectors/connections", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "disconnect", provider }),
        });
        if (!res.ok) return;
        setConnectionsStatus((prev) =>
          prev.map((status) =>
            status.provider === provider
              ? { ...status, connected: false, summary: undefined }
              : status,
          ),
        );
        if (provider === "github") {
          handleClearGithub();
        }
        if (
          provider === "google_drive" ||
          provider === "slack" ||
          provider === "notion"
        ) {
          setPickedResources((prev) =>
            prev.filter((item) => item.provider !== provider),
          );
          setSelectedConnectors((prev) =>
            prev.filter((connector) => connector.toolKey !== provider),
          );
        }
      } catch {
        // Non-blocking: drawer still offers disconnect if this fails.
      }
    },
    [handleClearGithub],
  );

  const handleToggleResource = useCallback(
    (
      provider: PickedResource["provider"],
      resource: ListedSource,
      checked: boolean,
    ) => {
      setPickedResources((prev) => {
        const without = prev.filter(
          (item) => !(item.provider === provider && item.id === resource.id),
        );
        if (!checked) return without;
        return [
          ...without,
          {
            provider,
            id: resource.id,
            label: resource.label,
            target: resource.target,
          },
        ];
      });
    },
    [],
  );

  const {
    messages,
    sendMessage,
    status: chatStatus,
  } = useChat({
    transport,
    onData: (dataPart) => {
      if (dataPart.type !== "data-github-suggestions") return;
      const payload = dataPart.data as {
        repos?: Array<{
          fullName: string;
          description?: string;
          private?: boolean;
        }>;
      };
      if (Array.isArray(payload?.repos) && payload.repos.length > 0) {
        applyGitHubSuggestions(payload.repos);
      }
    },
  });
  const previousChatRef = useRef(chatStatus);
  chatStatusRef.current = chatStatus;

  useEffect(() => {
    const previous = previousChatRef.current;
    previousChatRef.current = chatStatus;
    const wasBusy = interviewChatBusy(previous);
    const busy = interviewChatBusy(chatStatus);
    if (wasBusy && !busy && activityRef.current === "chatting") {
      finishActivity("chatting");
    }
  }, [chatStatus]);

  const transcriptText = useMemo(() => {
    return messages
      .map((m) => {
        const txt = (m.parts || [])
          .filter((p): p is { type: "text"; text: string } => p.type === "text")
          .map((p) => p.text)
          .join(" ");
        return `${m.role === "user" ? "Owner" : "Interviewer"}: ${txt}`;
      })
      .join("\n\n");
  }, [messages]);

  const handleToggleTool = (toolKey: ToolKey) => {
    if (toolKey === "other") return;
    const exists = selectedConnectors.some((c) => c.toolKey === toolKey);
    if (exists) {
      setSelectedConnectors((prev) =>
        prev.filter((c) => c.toolKey !== toolKey),
      );
    } else {
      const meta = TOOL_CONNECTOR_CATALOG[toolKey];
      setSelectedConnectors((prev) => [
        ...prev,
        {
          toolKey,
          name: meta.name,
          requirement: "optional",
          resources: [],
          whyNeeded: `Connect ${meta.name} in Claude, ChatGPT, or Copilot.`,
        },
      ]);
    }
  };

  const handleAddBookmark = () => {
    if (!bmTarget.trim()) return;
    const target = bmTarget.trim();
    const label = bmLabel.trim() || target.split("/").pop() || target;
    setBookmarks((prev) => [
      ...prev,
      {
        label,
        target,
        toolKey: bmToolKey,
        note: bmNote.trim() || `Relevant reference for ${label}`,
      },
    ]);
    setBmLabel("");
    setBmTarget("");
    setBmNote("");
  };

  const handleScanSources = async () => {
    if (!beginActivity("scanning")) return;
    try {
      if (sourceRepos.length === 0 && pickedResources.length === 0) {
        if (docs.length === 0) {
          throw new Error("Attach at least one document, or pick a source.");
        }
        setContextOnly(false);
        setScanBrief({
          summary: `Using ${docs.length} attached document${docs.length === 1 ? "" : "s"} as the source for this card.`,
          questions: [
            "What should outsiders be able to ask from these documents?",
            "What should stay out of scope for this card?",
          ],
          rules: [],
          failures: [],
          excerpt: docs
            .map((doc) => `${doc.title}:\n${doc.content.slice(0, 800)}`)
            .join("\n\n"),
        });
        setLeftTab("interview");
        finishActivity("scanning");
        return;
      }

      const res = await fetch("/api/interview/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          department,
          githubRepos: sourceRepos.map((repo) => repo.fullName),
          driveFiles: pickedResources
            .filter((item) => item.provider === "google_drive")
            .map((item) => ({ id: item.id, name: item.label })),
          slackChannels: pickedResources
            .filter((item) => item.provider === "slack")
            .map((item) => ({ id: item.id, name: item.label })),
          notionPages: pickedResources
            .filter((item) => item.provider === "notion")
            .map((item) => ({ id: item.id, title: item.label })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not read those sources.");
      }

      const nextBookmarks: DraftBookmark[] = (
        Array.isArray(data.bookmarks) ? data.bookmarks : []
      ).map(
        (bookmark: {
          label?: string;
          target?: string;
          toolKey?: ToolKey;
          note?: string;
        }) => {
          const target = String(bookmark.target || "");
          return {
            label: String(bookmark.label || target),
            target,
            toolKey: bookmark.toolKey,
            note: String(bookmark.note || ""),
            isPrivate:
              sourceRepos.some(
                (repo) =>
                  repo.private &&
                  repo.fullName.toLowerCase() === target.toLowerCase(),
              ) || undefined,
          };
        },
      );
      const nextNotes: Array<{
        title: string;
        content: string;
        docType: "notes" | "repo_summary" | "playbook";
      }> = (Array.isArray(data.notes) ? data.notes : []).map(
        (note: { title?: string; content?: string; docType?: string }) => ({
          title: String(note.title || "Source note"),
          content: String(note.content || ""),
          docType:
            note.docType === "repo_summary" || note.docType === "playbook"
              ? note.docType
              : ("notes" as const),
        }),
      );

      setBookmarks((prev) => [
        ...prev.filter(
          (bookmark) => !scanOwnedTargets.includes(bookmark.target),
        ),
        ...nextBookmarks,
      ]);
      setDocs((prev) => [
        ...prev.filter((doc) => !scanOwnedNoteTitles.includes(doc.title)),
        ...nextNotes,
      ]);
      setScanOwnedTargets(nextBookmarks.map((bookmark) => bookmark.target));
      setScanOwnedNoteTitles(nextNotes.map((note) => note.title));
      setPrivateRepoTargets(
        sourceRepos.filter((repo) => repo.private).map((repo) => repo.fullName),
      );

      const groups: Array<{ toolKey: ToolKey; resources: string[] }> = [
        {
          toolKey: "github",
          resources: sourceRepos.map((repo) => repo.fullName),
        },
        {
          toolKey: "google_drive",
          resources: pickedResources
            .filter((item) => item.provider === "google_drive")
            .map((item) => item.label),
        },
        {
          toolKey: "slack",
          resources: pickedResources
            .filter((item) => item.provider === "slack")
            .map((item) => item.label),
        },
        {
          toolKey: "notion",
          resources: pickedResources
            .filter((item) => item.provider === "notion")
            .map((item) => item.label),
        },
      ];
      setSelectedConnectors((prev) => {
        let next = [...prev];
        for (const group of groups) {
          if (group.resources.length === 0) continue;
          const meta = TOOL_CONNECTOR_CATALOG[group.toolKey];
          if (next.some((connector) => connector.toolKey === group.toolKey)) {
            next = next.map((connector) =>
              connector.toolKey === group.toolKey
                ? { ...connector, resources: group.resources }
                : connector,
            );
          } else {
            next = [
              ...next,
              {
                toolKey: group.toolKey,
                name: meta.name,
                requirement: "optional" as const,
                resources: group.resources,
                whyNeeded: `${meta.name} sources selected for this skill card.`,
              },
            ];
          }
        }
        return next;
      });

      setScanBrief({
        summary: String(data.summary || ""),
        questions: Array.isArray(data.questions)
          ? data.questions.map(String)
          : [],
        rules: Array.isArray(data.rules) ? data.rules : [],
        failures: Array.isArray(data.failures) ? data.failures.map(String) : [],
        excerpt: String(data.excerpt || ""),
      });
      setContextOnly(false);
      setLeftTab("interview");
      finishActivity("scanning");
    } catch (err) {
      finishActivity(
        "scanning",
        err instanceof Error ? err.message : "Could not read those sources.",
      );
    }
  };

  const handleContextOnly = () => {
    if (activityRef.current) return;
    setContextOnly(true);
    dispatchStudio({ type: "clear" });
    setLeftTab("interview");
  };

  const handleGeneratePreview = async () => {
    if (!beginActivity("extracting")) return;
    try {
      const combinedTranscript = [profileSummarySeed, transcriptText]
        .filter(Boolean)
        .join("\n\n");

      const res = await fetch("/api/interview/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          department,
          transcript: combinedTranscript,
          bookmarks,
          referenceDocs: docs,
          preselectedConnectors: selectedConnectors,
          scanBrief:
            contextOnly || !scanBrief ? "" : formatScanBrief(scanBrief),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not build Skill Card.");
      }
      setDraft({
        ...data.draft,
        bookmarks: (data.draft.bookmarks || bookmarks).map(
          (b: DraftBookmark) => ({
            ...b,
            isPrivate:
              b.isPrivate || privateRepoTargets.includes(b.target) || undefined,
          }),
        ),
        visibility:
          placement === "personal" &&
          (data.draft.visibility || "org_stub_requestable") ===
            "org_stub_requestable"
            ? "private"
            : data.draft.visibility ||
              (placement === "personal" ? "private" : "org_stub_requestable"),
      });
      finishActivity("extracting");
    } catch (err) {
      finishActivity(
        "extracting",
        err instanceof Error ? err.message : "Failed to build Skill Card.",
      );
    }
  };

  const handlePublishCard = async () => {
    if (!draft) return;
    if (!beginActivity("publishing")) return;
    try {
      const home = cardPlacementPayload(placement, teamsByOrgId);
      const res = await fetch("/api/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          personal: home.personal || undefined,
          orgId: home.orgId,
          teamId: home.teamId,
          bookmarks: draft.bookmarks.map(
            ({ isPrivate: _isPrivate, ...b }) => b,
          ) as Array<Omit<CardBookmark, "id">>,
          skills,
          systemPrompts,
          referenceDocs: docs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save Skill Card.");
      }
      finishActivity("publishing");
      router.push(`/cards/${data.card.id}?selfTest=1`);
    } catch (err) {
      finishActivity(
        "publishing",
        err instanceof Error ? err.message : "Failed to publish.",
      );
    }
  };

  const canBuild =
    messages.length > 0 ||
    bookmarks.length > 0 ||
    docs.length > 0 ||
    skills.length > 0 ||
    systemPrompts.length > 0 ||
    Boolean(profileSummarySeed);

  const starterPrompt = contextOnly
    ? "This card is context you will explain. Tell me what teammates should know, the rules you follow, and when they should still ask you."
    : scanBrief
      ? scanBrief.questions[0] ||
        "What should teammates confirm that these files do not say?"
      : "Pick sources on the Sources tab, or tell me what connectors teammates should turn on, which repos or folders matter, and any notes they should know.";

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-7 sm:px-6">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            New Skill Card
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Pick sources first, or explain the context yourself.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value as Department)}
            className="max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            {DEPARTMENT_TEMPLATES.map((t) => (
              <option key={t.department} value={t.department}>
                {t.label}
              </option>
            ))}
          </select>

          <div className="flex min-w-0 max-w-full items-center gap-1.5">
            <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <select
              aria-label="Where this card lives"
              title="Personal card, or an organisation and team you already belong to"
              value={placement}
              onChange={(e) => {
                placementTouched.current = true;
                const next = e.target.value;
                setPlacement(next);
                if (
                  next === "personal" &&
                  draft?.visibility === "org_stub_requestable"
                ) {
                  setDraft({ ...draft, visibility: "private" });
                }
              }}
              className="w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 sm:max-w-[240px]"
            >
              <option value="personal">Personal</option>
              {orgChoices.map((org) => (
                <optgroup key={org.id} label={org.name}>
                  <option value={`org:${org.id}`}>{org.name}</option>
                  {(teamsByOrgId[org.id] || []).map((team) => (
                    <option key={team.id} value={`team:${team.id}`}>
                      {org.name} · {team.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleGeneratePreview}
            disabled={studio.status === "busy" || !canBuild}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-50"
          >
            {extracting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Building...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Build Skill Card
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      <ConnectionsBar
        statuses={connectionsStatus}
        onOpenProvider={(prov) => setOpenDrawerProvider(prov)}
        onDisconnectProvider={handleDisconnectProvider}
        importedSkillsCount={skills.length}
        importedPromptsCount={systemPrompts.length}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Voice+Text Interview + Manual Connectors / Bookmarks / Notes */}
        <div
          className={`flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xs lg:col-span-7 ${
            leftTab === "interview" ? "h-[min(760px,calc(100dvh-11rem))]" : ""
          }`}
        >
          <div className="flex overflow-x-auto border-b border-slate-200 px-3 pt-2">
            <button
              type="button"
              onClick={() => setLeftTab("sources")}
              className={`border-b-2 px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
                leftTab === "sources"
                  ? "border-brand-600 text-brand-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Sources ({sourceRepos.length + pickedResources.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("interview")}
              className={`border-b-2 px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
                leftTab === "interview"
                  ? "border-brand-600 text-brand-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Voice &amp; Text Interview
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("connectors")}
              className={`border-b-2 px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
                leftTab === "connectors"
                  ? "border-brand-600 text-brand-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Connectors ({selectedConnectors.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("bookmarks")}
              className={`border-b-2 px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
                leftTab === "bookmarks"
                  ? "border-brand-600 text-brand-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Bookmarks ({bookmarks.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("notes")}
              className={`border-b-2 px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
                leftTab === "notes"
                  ? "border-brand-600 text-brand-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Notes ({docs.length})
            </button>
          </div>

          {leftTab === "sources" && (
            <SourceStep
              githubSelected={sourceRepos.map((repo) => repo.fullName)}
              onToggleRepo={handleToggleRepo}
              onClearGithub={handleClearGithub}
              attachedDocs={docs.map((doc) => ({
                title: doc.title,
                content: doc.content,
                docType:
                  doc.docType === "policy" ||
                  doc.docType === "playbook" ||
                  doc.docType === "faq"
                    ? doc.docType
                    : "notes",
              }))}
              onAttachedDocsChange={handleAttachedDocsChange}
              resources={listedResources}
              connected={{
                google_drive: connectionsStatus.some(
                  (item) => item.provider === "google_drive" && item.connected,
                ),
                slack: connectionsStatus.some(
                  (item) => item.provider === "slack" && item.connected,
                ),
                notion: connectionsStatus.some(
                  (item) => item.provider === "notion" && item.connected,
                ),
              }}
              selectedIds={pickedResources.map(
                (item) => `${item.provider}:${item.id}`,
              )}
              onToggleResource={handleToggleResource}
              onConnect={(provider) => setOpenDrawerProvider(provider)}
              loading={resourcesLoading}
              scanning={scanningSources}
              selectionCount={sourceRepos.length + pickedResources.length}
              onScan={handleScanSources}
              onSkip={handleContextOnly}
              failures={[
                ...(sourceError ? [sourceError] : []),
                ...(scanBrief?.failures || []),
              ]}
            />
          )}

          {leftTab === "interview" && (
            <div className="flex min-h-0 flex-1 flex-col">
              {scanBrief && !contextOnly && (
                <div className="space-y-2 border-b border-slate-200 px-4 py-3">
                  <p className="text-xs leading-relaxed text-slate-700">
                    {scanBrief.summary}
                  </p>
                  {scanBrief.rules.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold text-slate-500">
                        Inferred from the files. Confirm or correct these in the
                        interview.
                      </p>
                      {scanBrief.rules.map((rule) => (
                        <p
                          key={`${rule.title}-${rule.authoritySource}`}
                          className="text-[11px] leading-relaxed text-slate-600"
                        >
                          <span className="font-semibold text-slate-800">
                            {rule.title}.
                          </span>{" "}
                          {rule.instruction}{" "}
                          <span className="text-slate-400">
                            ({rule.authoritySource})
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                  {scanBrief.failures.length > 0 && (
                    <p className="text-[11px] text-amber-800">
                      {scanBrief.failures.join(" ")}
                    </p>
                  )}
                </div>
              )}
              <div className="min-h-0 flex-1">
                <VoiceTextInterviewer
                  starterPrompt={starterPrompt}
                  messages={messages}
                  chatStatus={chatStatus}
                  onSendMessage={(text) => {
                    if (
                      activityRef.current &&
                      activityRef.current !== "chatting"
                    ) {
                      return;
                    }
                    if (!activityRef.current && !beginActivity("chatting"))
                      return;
                    void sendMessage({ text });
                  }}
                  attachedDocs={docs.map((doc) => ({
                    title: doc.title,
                    content: doc.content,
                    docType:
                      doc.docType === "policy" ||
                      doc.docType === "playbook" ||
                      doc.docType === "faq"
                        ? doc.docType
                        : "notes",
                  }))}
                  onAttachedDocsChange={handleAttachedDocsChange}
                />
              </div>
            </div>
          )}

          {leftTab === "connectors" && (
            <div className="max-h-[540px] space-y-4 overflow-y-auto p-5">
              <p className="text-xs text-slate-500">
                Which connectors should teammates turn on in Claude, ChatGPT, or
                Copilot?
              </p>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(Object.keys(TOOL_CONNECTOR_CATALOG) as ToolKey[])
                  .filter((k) => k !== "other")
                  .map((key) => {
                    const item = TOOL_CONNECTOR_CATALOG[key];
                    const active = selectedConnectors.some(
                      (c) => c.toolKey === key,
                    );
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleToggleTool(key)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                          active
                            ? "border-brand-600 bg-brand-50 text-brand-800"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="truncate">{item.name}</span>
                        {active && (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                        )}
                      </button>
                    );
                  })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customToolInput}
                  onChange={(e) => setCustomToolInput(e.target.value)}
                  placeholder="Other connector (e.g. Figma, Snowflake)"
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!customToolInput.trim()) return;
                    setSelectedConnectors((prev) => [
                      ...prev,
                      {
                        toolKey: "other",
                        name: customToolInput.trim(),
                        requirement: "optional",
                        resources: [],
                        whyNeeded: `Connect ${customToolInput.trim()}`,
                      },
                    ]);
                    setCustomToolInput("");
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  + Add
                </button>
              </div>

              {selectedConnectors.map((conn, idx) => (
                <div
                  key={`${conn.toolKey}-${idx}`}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <Wrench className="h-3.5 w-3.5 text-brand-600" />
                      {conn.name}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedConnectors((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={conn.whyNeeded}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedConnectors((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, whyNeeded: val } : c,
                        ),
                      );
                    }}
                    placeholder="Setup note for teammates (e.g. Connect enterprise GitHub on Claude)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          {leftTab === "bookmarks" && (
            <div className="max-h-[540px] space-y-4 overflow-y-auto p-5">
              <p className="text-xs text-slate-500">
                Point teammates to exact repos, folders, or links and note what
                each one covers.
              </p>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="grid gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={bmTarget}
                    onChange={(e) => setBmTarget(e.target.value)}
                    placeholder="Repo, folder, or URL (e.g. org/contracts)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                  />
                  <select
                    value={bmToolKey}
                    onChange={(e) => setBmToolKey(e.target.value as ToolKey)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {(Object.keys(TOOL_CONNECTOR_CATALOG) as ToolKey[]).map(
                      (k) => (
                        <option key={k} value={k}>
                          {TOOL_CONNECTOR_CATALOG[k].name}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={bmLabel}
                    onChange={(e) => setBmLabel(e.target.value)}
                    placeholder="Short label (e.g. Smart Contracts)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={bmNote}
                    onChange={(e) => setBmNote(e.target.value)}
                    placeholder="What questions is this relevant for?"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                  />
                </div>
                <button
                  type="button"
                  disabled={!bmTarget.trim()}
                  onClick={handleAddBookmark}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Bookmark
                </button>
              </div>

              {bookmarks.map((bm, i) => (
                <div
                  key={i}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Bookmark className="h-3.5 w-3.5 text-brand-600" />
                      <span className="font-bold text-slate-900">
                        {bm.label}
                      </span>
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-brand-700">
                        {bm.target}
                      </code>
                    </div>
                    <p className="mt-1 text-slate-600">{bm.note}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setBookmarks((prev) => prev.filter((_, idx) => idx !== i))
                    }
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}

              <GitHubAutoRetriever
                returnToPath="/cards/new"
                autoRunOnMount={searchParams.get("ghAutoRetrieve") === "1"}
                reviewOrgAccessOnMount={
                  searchParams.get("ghReviewOrgAccess") === "1"
                }
                selectedRepos={
                  selectedConnectors.find((c) => c.toolKey === "github")
                    ?.resources || []
                }
                whatLivesHere={
                  selectedConnectors.find((c) => c.toolKey === "github")
                    ?.notes || ""
                }
                domainContext={`${department} | ${transcriptText.slice(0, 400)}`}
                onUpdateTool={(nextRepos, nextNotes, meta) => {
                  const privateSet = new Set(meta?.privateRepos || []);
                  setPrivateRepoTargets(Array.from(privateSet));
                  setSelectedConnectors((prev) => {
                    const existing = prev.find((c) => c.toolKey === "github");
                    if (existing) {
                      return prev.map((c) =>
                        c.toolKey === "github"
                          ? {
                              ...c,
                              resources: nextRepos,
                              notes: nextNotes,
                            }
                          : c,
                      );
                    }
                    return [
                      ...prev,
                      {
                        toolKey: "github",
                        name: "GitHub",
                        requirement: "optional",
                        resources: nextRepos,
                        notes: nextNotes,
                        whyNeeded:
                          "Connect your enterprise GitHub so teammates can query live repos through this card.",
                      },
                    ];
                  });
                  setBookmarks((prev) => {
                    const kept = prev.filter((b) => b.toolKey !== "github");
                    return [
                      ...kept,
                      ...nextRepos.map((fullName) => ({
                        label: fullName.split("/").pop() || fullName,
                        target: fullName,
                        toolKey: "github" as ToolKey,
                        note:
                          nextNotes ||
                          `Repository retrieved from work GitHub org for this Skill Card.`,
                        isPrivate: privateSet.has(fullName) || undefined,
                      })),
                    ];
                  });
                }}
              />
            </div>
          )}

          {leftTab === "notes" && (
            <div className="max-h-[540px] space-y-4 overflow-y-auto p-5">
              <p className="text-xs leading-relaxed text-slate-600">
                {contextGuide.whyItMatters}
              </p>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">
                    Example: &ldquo;{contextGuide.exampleTitle}&rdquo;
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newDocTitle.trim()) {
                        setNewDocTitle(contextGuide.exampleTitle);
                      }
                      setNewDocContent(contextGuide.blankOutline);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-brand-700"
                  >
                    Use Outline
                  </button>
                </div>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
                  {contextGuide.exampleBullets.map((b, idx) => (
                    <li key={idx}>• {b}</li>
                  ))}
                </ul>
              </div>

              <QuestionsAndDocsImporter
                onSelectQuestionPrompt={(title, starterContent) => {
                  setNewDocTitle(title);
                  setNewDocContent(starterContent);
                }}
                onImportBookmarks={(imported) => {
                  setBookmarks((prev) => [
                    ...prev,
                    ...imported.map((b) => ({
                      label: b.label,
                      target: b.target,
                      toolKey: "notion" as const,
                      note: b.note,
                    })),
                  ]);
                }}
              />

              <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
                <input
                  type="text"
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder={`Topic title (e.g. ${contextGuide.exampleTitle})`}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                />
                <textarea
                  rows={4}
                  value={newDocContent}
                  onChange={(e) => setNewDocContent(e.target.value)}
                  placeholder={contextGuide.blankOutline}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs leading-relaxed"
                />
                <div className="flex items-center justify-between">
                  <label className="cursor-pointer text-xs font-semibold text-brand-600 hover:underline">
                    Upload any file
                    <input
                      type="file"
                      multiple
                      accept="*/*"
                      onChange={async (e) => {
                        const { docs: next } = await filesToAttachedDocuments(
                          e.target.files,
                        );
                        if (next.length > 0) {
                          setDocs((prev) => [...prev, ...next]);
                        }
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!newDocTitle.trim() || !newDocContent.trim()}
                    onClick={() => {
                      setDocs((prev) => [
                        ...prev,
                        {
                          title: newDocTitle.trim(),
                          content: newDocContent.trim(),
                          docType: "notes",
                        },
                      ]);
                      setNewDocTitle("");
                      setNewDocContent("");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Note
                  </button>
                </div>
              </div>

              {docs.map((d, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                >
                  <span className="font-bold text-slate-900">{d.title}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDocs((prev) => prev.filter((_, idx) => idx !== i))
                    }
                    className="text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Clean Skill Card Preview */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
          {!draft ? (
            <div className="flex h-full min-h-[420px] flex-col items-center justify-center text-center">
              <Sparkles className="h-8 w-8 text-brand-500" />
              <h3 className="mt-3 text-sm font-bold text-slate-900">
                Skill Card Preview
              </h3>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                Talk or type in the interview on the left, then click{" "}
                <strong>Build Skill Card</strong> to review your Connectors,
                Bookmarks, and Notes.
              </p>
            </div>
          ) : (
            <div className="max-h-[580px] space-y-4 overflow-y-auto pr-1">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="text-xs font-bold text-brand-600">
                  Review Skill Card
                </span>
                <button
                  type="button"
                  disabled={studio.status === "busy"}
                  onClick={handlePublishCard}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {publishing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Save &amp; Share Card
                </button>
              </div>

              <p className="text-[11px] font-semibold text-slate-500">
                Saves to{" "}
                {cardPlacementLabel(placement, orgChoices, teamsByOrgId)}
              </p>

              <WorkflowExportPanel
                compact
                card={{
                  title: draft.title,
                  department: draft.department,
                  tagline: draft.tagline,
                  summary: draft.summary,
                  outOfScope: draft.outOfScope,
                  ownerName: session?.user?.name || undefined,
                  ownerEmail: session?.user?.email || undefined,
                  concepts: draft.concepts,
                  rules: draft.rules,
                  exampleQuestions: draft.exampleQuestions,
                  toolConnectors: draft.toolConnectors,
                  bookmarks: draft.bookmarks,
                  skills,
                  systemPrompts,
                  referenceDocs: docs,
                }}
              />

              <div>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) =>
                    setDraft({ ...draft, title: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900"
                />
                <textarea
                  rows={2}
                  value={draft.summary}
                  onChange={(e) =>
                    setDraft({ ...draft, summary: e.target.value })
                  }
                  className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-600"
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-900">
                  Visibility
                </div>
                <div className="grid gap-1.5">
                  {VISIBILITY_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const selected = draft.visibility === opt.value;
                    const needsOrg = opt.value === "org_stub_requestable";
                    const blocked = needsOrg && placement === "personal";
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={blocked}
                        onClick={() =>
                          setDraft({ ...draft, visibility: opt.value })
                        }
                        className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                          blocked
                            ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-60"
                            : selected
                              ? "border-brand-400 bg-brand-50 ring-1 ring-brand-200"
                              : "border-slate-200 bg-slate-50 hover:border-slate-300"
                        }`}
                      >
                        <Icon
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            selected && !blocked
                              ? "text-brand-600"
                              : "text-slate-400"
                          }`}
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            {opt.label}
                          </div>
                          <div className="text-[11px] leading-snug text-slate-500">
                            {blocked
                              ? "Choose an organisation above. Personal cards stay private or public."
                              : opt.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {draft.visibility === "public" &&
                  (draft.bookmarks.some((b) => b.isPrivate) ||
                    draft.bookmarks.some((b) =>
                      privateRepoTargets.includes(b.target),
                    )) && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>
                        This card lists private GitHub repos. Public viewers
                        will see the names/links as metadata only — they will
                        not get live private-repo access. Prefer public repos or
                        URLs for showcase cards.
                      </span>
                    </div>
                  )}
              </div>

              {/* 1. Connectors */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Wrench className="h-3.5 w-3.5 text-brand-600" />
                  Connectors to Add ({draft.toolConnectors.length})
                </div>
                {draft.toolConnectors.map((tc, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="font-bold text-slate-900">{tc.name}</div>
                    <div className="text-[11px] text-slate-600">
                      {tc.whyNeeded}
                    </div>
                  </div>
                ))}
              </div>

              {/* 2. Bookmarks */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Bookmark className="h-3.5 w-3.5 text-brand-600" />
                  Bookmarks ({draft.bookmarks.length})
                </div>
                {draft.bookmarks.map((bm, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs"
                  >
                    <div className="w-full space-y-1">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={bm.label}
                          onChange={(e) => {
                            const next = [...draft.bookmarks];
                            next[idx] = { ...bm, label: e.target.value };
                            setDraft({ ...draft, bookmarks: next });
                          }}
                          className="w-1/2 bg-transparent font-bold text-slate-900 focus:outline-none"
                        />
                        <code className="rounded bg-white px-1.5 py-0.5 text-[11px] text-brand-700">
                          {bm.target}
                        </code>
                      </div>
                      <input
                        type="text"
                        value={bm.note}
                        onChange={(e) => {
                          const next = [...draft.bookmarks];
                          next[idx] = { ...bm, note: e.target.value };
                          setDraft({ ...draft, bookmarks: next });
                        }}
                        className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          bookmarks: draft.bookmarks.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* 3. Owner Notes */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <StickyNote className="h-3.5 w-3.5 text-brand-600" />
                  Owner Notes ({draft.rules.length})
                </div>
                {draft.rules.map((r, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 p-2.5 text-xs"
                  >
                    <textarea
                      rows={2}
                      value={r.instruction}
                      onChange={(e) => {
                        const next = [...draft.rules];
                        next[idx] = { ...r, instruction: e.target.value };
                        setDraft({ ...draft, rules: next });
                      }}
                      className="w-full bg-transparent text-slate-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          rules: draft.rules.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConnectionDrawer
        openProvider={openDrawerProvider}
        onClose={() => setOpenDrawerProvider(null)}
        returnToPath="/cards/new"
        personalMcpToken={personalMcpToken}
        onStatusUpdated={(next) => setConnectionsStatus(next)}
        onImportAIItems={({
          skills: newSkills,
          systemPrompts: newPrompts,
          notes,
        }) => {
          setSkills((prev) => [...prev, ...newSkills]);
          setSystemPrompts((prev) => [...prev, ...newPrompts]);
          if (notes.length > 0) {
            setDocs((prev) => [...prev, ...notes]);
          }
        }}
        onSelectScopedResources={({ toolKey, providerName, resources }) => {
          setSelectedConnectors((prev) => {
            const idx = prev.findIndex((c) => c.toolKey === toolKey);
            if (idx >= 0) {
              return prev.map((c, i) => (i === idx ? { ...c, resources } : c));
            }
            return [
              ...prev,
              {
                toolKey,
                name: providerName,
                requirement: "optional",
                resources,
                whyNeeded: `Live access configured by card creator`,
              },
            ];
          });
          if (resources.length > 0) {
            setBookmarks((prev) => [
              ...prev,
              ...resources
                .filter((r) => !prev.some((b) => b.target === r))
                .map((r) => ({
                  label: r.split("/").pop() || r,
                  target: r,
                  toolKey,
                  note: `${providerName} connected source`,
                })),
            ]);
          }
        }}
      />
    </div>
  );
}

export default function CreateCardPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <CreateCardStudioContent />
    </Suspense>
  );
}
