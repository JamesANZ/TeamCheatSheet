/**
 * @title Attio-Style Connection Hub & Slide-Over Drawer
 * @notice Focused slide-over drawer for connecting Claude, ChatGPT, GitHub, Google Drive, Slack, and Notion once as a card creator.
 */
"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileUp,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  CardSkill,
  CardSystemPrompt,
  ConnectionProviderKey,
  PublicConnectionStatus,
  ToolKey,
} from "@/lib/types";
import type { GitHubOrgAccessGate } from "@/lib/connectors/github";
import { connectionDrawerReducer } from "@/lib/state/machines";

interface SelectableResource {
  id: string;
  label: string;
  target: string;
  hint?: string;
  private?: boolean;
}

interface DiscoveredBundle {
  skills: Array<Omit<CardSkill, "id">>;
  systemPrompts: Array<Omit<CardSystemPrompt, "id">>;
  notes: Array<{
    title: string;
    content: string;
    docType: "policy" | "playbook" | "notes" | "faq" | "repo_summary";
  }>;
  summaryMessage: string;
}

export interface ConnectionDrawerProps {
  openProvider: ConnectionProviderKey | null;
  onClose: () => void;
  returnToPath: string;
  personalMcpToken?: string;
  onStatusUpdated?: (statuses: PublicConnectionStatus[]) => void;
  onImportAIItems?: (items: {
    skills: Array<Omit<CardSkill, "id">>;
    systemPrompts: Array<Omit<CardSystemPrompt, "id">>;
    notes: Array<{
      title: string;
      content: string;
      docType: "policy" | "playbook" | "notes" | "faq" | "repo_summary";
    }>;
  }) => void;
  onSelectScopedResources?: (payload: {
    toolKey: ToolKey;
    providerName: string;
    resources: string[];
  }) => void;
}

const PROVIDER_META: Record<
  ConnectionProviderKey,
  {
    name: string;
    category: "ai" | "work";
    toolKey: ToolKey;
    tagline: string;
    tokenLabel: string;
    tokenPlaceholder: string;
    tokenHint: string;
  }
> = {
  claude: {
    name: "Claude",
    category: "ai",
    toolKey: "claude_ai",
    tagline:
      "Import Custom Agent Skills (SKILL.md), Claude Project instructions, CLAUDE.md, or exported chats.",
    tokenLabel: "Anthropic API Key",
    tokenPlaceholder: "sk-ant-api03-...",
    tokenHint:
      "Lists Custom Skills (/v1/skills) and workspace files from your Anthropic Console.",
  },
  chatgpt: {
    name: "ChatGPT & OpenAI",
    category: "ai",
    toolKey: "chatgpt_ai",
    tagline:
      "Import Custom Instructions, prompt workflows, ChatGPT export ZIPs, or OpenAI knowledge stores.",
    tokenLabel: "OpenAI API Key",
    tokenPlaceholder: "sk-proj-...",
    tokenHint:
      "Lists Vector Stores and uploaded knowledge files from your OpenAI platform workspace.",
  },
  github: {
    name: "GitHub",
    category: "work",
    toolKey: "github",
    tagline:
      "Connect once so card recipients can query your selected repositories live without setting up GitHub.",
    tokenLabel: "Personal Access Token (Read-only)",
    tokenPlaceholder: "ghp_... or github_pat_...",
    tokenHint:
      "Grant Contents: Read-only on the repos you attach. If the org restricts third-party OAuth apps, an org owner must approve TeamCheatSheet under GitHub → Organization settings → Third-party access (or authorize your PAT for that org).",
  },
  google_drive: {
    name: "Google Drive & Docs",
    category: "work",
    toolKey: "google_drive",
    tagline:
      "Link shared folders or docs so recipients get verified answers from your selected Drive files.",
    tokenLabel: "Google Drive Read-Only Access Token",
    tokenPlaceholder: "ya29....",
    tokenHint:
      "Connect with Google above, or paste a short-lived access token if you already have one.",
  },
  slack: {
    name: "Slack",
    category: "work",
    toolKey: "slack",
    tagline:
      "Connect specific team channels (e.g. #ask-legal, #eng-questions) so recipients can query them through your card.",
    tokenLabel: "Slack Bot or User Token",
    tokenPlaceholder: "xoxb-... or xoxp-...",
    tokenHint:
      "Needs channels:read and channels:history on public channels you pick.",
  },
  notion: {
    name: "Notion",
    category: "work",
    toolKey: "notion",
    tagline:
      "Attach Notion wiki pages and specs so recipients automatically get live context from those pages.",
    tokenLabel: "Notion Internal Integration Token",
    tokenPlaceholder: "ntn_... or secret_...",
    tokenHint:
      "Create a read-only integration at notion.so/my-integrations and share target pages with it.",
  },
};

export function googleDriveOAuthReturnPending(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return (
    params.get("google_connected") === "1" ||
    Boolean(params.get("google_error"))
  );
}

function googleDriveReturnMessage(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("google_connected") === "1") {
    return "Google Drive is connected. Choose the files this card can read.";
  }
  const code = params.get("google_error");
  if (code === "oauth_not_configured") {
    return "Google sign-in is not set up on this server yet, so Drive could not open. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then use Connect Google Drive again.";
  }
  if (code) {
    return "Google Drive did not finish connecting. Use Connect Google Drive to try again.";
  }
  return null;
}

const MEMORY_EXTRACTOR_PROMPT = `Summarize my reusable working setup so I can import it into my Team Skill Card:
1. SYSTEM INSTRUCTIONS: Write a clean, reusable System Prompt capturing my role, communication style, formatting preferences, and strict rules you follow for me.
2. SKILLS & WORKFLOWS: List my top 2-3 recurring workflows as step-by-step instructions (each with a short name, when to use it, and exact steps).
3. DOMAIN FACTS: Bullet out key project names, repos/folders, approval rules, and recurring teammate questions you help me with.`;

export function ConnectionsBar({
  statuses,
  onOpenProvider,
  onDisconnectProvider,
  importedSkillsCount = 0,
  importedPromptsCount = 0,
}: {
  statuses: PublicConnectionStatus[];
  onOpenProvider: (provider: ConnectionProviderKey) => void;
  onDisconnectProvider?: (provider: ConnectionProviderKey) => void;
  importedSkillsCount?: number;
  importedPromptsCount?: number;
}) {
  const statusMap = new Map(statuses.map((s) => [s.provider, s]));
  const ordered: ConnectionProviderKey[] = [
    "claude",
    "chatgpt",
    "github",
    "google_drive",
    "slack",
    "notion",
  ];

  return (
    <div className="rounded-xl ring-1 ring-black/[0.06] bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-ink">
            Connect AI & Workplace Tools
          </span>
          <p className="mt-0.5 text-[11px] text-ink-secondary">
            Configure once as the card creator. Recipients automatically get
            everything you attach without setting anything up.
          </p>
        </div>
        {(importedSkillsCount > 0 || importedPromptsCount > 0) && (
          <span className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-700">
            <Sparkles className="h-3 w-3" />
            {importedSkillsCount} skills · {importedPromptsCount} prompts ready
          </span>
        )}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ordered.map((key) => {
          const meta = PROVIDER_META[key];
          const st = statusMap.get(key);
          const connected = Boolean(st?.connected);

          return (
            <div
              key={key}
              className={`flex min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition ${
                connected
                  ? "border-sage-200 bg-sage-50/40"
                  : "border-black/[0.06] bg-surface"
              }`}
            >
              <button
                type="button"
                onClick={() => onOpenProvider(key)}
                className="min-w-0 flex-1 text-left hover:opacity-90"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="truncate text-xs font-semibold text-ink">
                    {meta.name}
                  </span>
                  {meta.category === "ai" && (
                    <span className="rounded bg-surface-subtle px-1.5 py-0.2 text-[10px] font-medium text-ink-muted">
                      Skills & Prompts
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                  {connected
                    ? st?.summary || st?.accountLabel || "Connected"
                    : meta.category === "ai"
                      ? "Import skills, exports, or API"
                      : "Click to connect & scope"}
                </p>
              </button>

              {connected ? (
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2 py-0.5 text-[10px] font-semibold text-sage-700">
                    <CheckCircle2 className="h-3 w-3" />
                    Active
                  </span>
                  {onDisconnectProvider && (
                    <button
                      type="button"
                      onClick={() => onDisconnectProvider(key)}
                      className="text-[10px] font-semibold text-clay-700 hover:underline"
                    >
                      Deselect
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenProvider(key)}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full ring-1 ring-black/[0.08] bg-surface px-2 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle"
                >
                  <Plus className="h-3 w-3" />
                  Connect
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ConnectionDrawer({
  openProvider,
  onClose,
  returnToPath,
  personalMcpToken,
  onStatusUpdated,
  onImportAIItems,
  onSelectScopedResources,
}: ConnectionDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [statuses, setStatuses] = useState<PublicConnectionStatus[]>([]);
  const [oauthAvailable, setOauthAvailable] = useState<{
    github: boolean;
    google_drive: boolean;
  }>({ github: false, google_drive: false });

  // Tabs for AI tools ("upload" | "api" | "extractor")
  const [aiTab, setAiTab] = useState<"upload" | "api" | "extractor">("upload");

  const [tokenInput, setTokenInput] = useState("");
  const [pasteInput, setPasteInput] = useState("");
  const [githubWorkOrg, setGithubWorkOrg] = useState("");
  const [githubOrgSuggestions, setGithubOrgSuggestions] = useState<string[]>(
    [],
  );
  const [githubUsername, setGithubUsername] = useState<string | null>(null);
  const [githubAccessGate, setGithubAccessGate] =
    useState<GitHubOrgAccessGate | null>(null);
  const [githubHasPrivateRepos, setGithubHasPrivateRepos] = useState(false);
  const [githubOAuthAppUrl, setGithubOAuthAppUrl] = useState<string | null>(
    null,
  );
  const [work, dispatchWork] = useReducer(connectionDrawerReducer, {
    status: "idle",
    error: null,
    notice: null,
  });
  const busy = work.status === "busy";
  const loadingOrgRepos =
    work.status === "busy" && work.task === "listing-repos";
  const loadingResources =
    work.status === "busy" && work.task === "listing-resources";
  const errorMsg = work.status === "idle" ? work.error : null;
  const successMsg = work.status === "idle" ? work.notice : null;
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [googleReturnNotice, setGoogleReturnNotice] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (openProvider !== "google_drive") return;
    const notice = googleDriveReturnMessage();
    if (!notice) return;
    setGoogleReturnNotice(notice);
    const url = new URL(window.location.href);
    url.searchParams.delete("google_connected");
    url.searchParams.delete("google_error");
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, "", next);
  }, [openProvider]);

  const startGithubOAuth = (orgRaw?: string) => {
    const org = (orgRaw || githubWorkOrg)
      .trim()
      .replace(/^@/, "")
      .replace(/\/.*$/, "");
    if (!org) {
      dispatchWork({
        type: "fail",
        message: "Enter a GitHub organization or username before connecting.",
      });
      return;
    }
    const params = new URLSearchParams({
      returnTo: returnToPath,
      githubOrg: org,
      // Account picker only — never revoke the live token before OAuth returns.
      force: "1",
    });
    window.location.assign(`/api/connectors/github/oauth?${params.toString()}`);
  };

  // Work tool selectable resources
  const [resources, setResources] = useState<SelectableResource[]>([]);
  const [checkedTargets, setCheckedTargets] = useState<string[]>([]);

  // AI discovered items
  const [discovered, setDiscovered] = useState<DiscoveredBundle | null>(null);
  const [selectedSkillIdxs, setSelectedSkillIdxs] = useState<number[]>([]);
  const [selectedPromptIdxs, setSelectedPromptIdxs] = useState<number[]>([]);

  const loadGithubOrgRepos = async (orgRaw: string) => {
    const org = orgRaw.trim().replace(/^@/, "").replace(/\/.*$/, "");
    if (!org) {
      dispatchWork({
        type: "fail",
        message: "Enter a GitHub organization or username first.",
      });
      return;
    }
    dispatchWork({ type: "begin", task: "listing-repos" });
    try {
      // Persist preferred work org for later reconnects / live lookups.
      await fetch("/api/connectors/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set-work-org",
          githubOrg: org,
        }),
      }).catch(() => null);

      const params = new URLSearchParams({
        provider: "github",
        listResources: "1",
        githubOrg: org,
      });
      const res = await fetch(`/api/connectors/connections?${params}`);
      const data = await res.json();
      if (Array.isArray(data.resources)) {
        setResources(data.resources);
        setCheckedTargets(
          data.resources.map((x: SelectableResource) => x.target),
        );
      } else {
        setResources([]);
        setCheckedTargets([]);
      }
      setGithubHasPrivateRepos(Boolean(data.githubHasPrivateRepos));
      if (data.githubAccessGate && typeof data.githubAccessGate === "object") {
        setGithubAccessGate(data.githubAccessGate as GitHubOrgAccessGate);
      }
      if (data.githubOAuthAppUrls?.userApplicationSettingsUrl) {
        setGithubOAuthAppUrl(
          String(data.githubOAuthAppUrls.userApplicationSettingsUrl),
        );
      }
      if (data.connections) {
        setStatuses(data.connections);
        onStatusUpdated?.(data.connections);
      }
      if (data.githubResourcesError) {
        dispatchWork({ type: "fail", message: data.githubResourcesError });
      } else if ((data.resources || []).length === 0) {
        dispatchWork({
          type: "fail",
          message: `No repos loaded for ${org}. Click Connect GitHub if the connection dropped, then Load repos again.`,
        });
      } else {
        const privateCount = (data.resources || []).filter(
          (r: SelectableResource) => r.private,
        ).length;
        dispatchWork({
          type: "succeed",
          notice:
            privateCount > 0
              ? `Loaded ${data.resources.length} repositories from ${org} (${privateCount} private).`
              : `Loaded ${data.resources.length} repositories from ${org}.`,
        });
      }
    } catch {
      dispatchWork({
        type: "fail",
        message: "Could not load repositories for that organization.",
      });
    }
  };

  useEffect(() => {
    if (!openProvider) return;
    dispatchWork({ type: "clear" });
    setTokenInput("");
    setGithubWorkOrg("");
    setGithubOrgSuggestions([]);
    setGithubUsername(null);
    setGithubAccessGate(null);
    setGithubHasPrivateRepos(false);
    setGithubOAuthAppUrl(null);
    setDiscovered(null);
    setResources([]);
    setCheckedTargets([]);

    const meta = PROVIDER_META[openProvider];
    if (meta.category === "work") {
      dispatchWork({ type: "begin", task: "listing-resources" });
    }

    const boot = async () => {
      try {
        const urlOrg =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search)
                .get("githubOrg")
                ?.trim()
                .replace(/^@/, "")
                .replace(/\/.*$/, "") || ""
            : "";

        if (openProvider === "github") {
          let personalLogin = "";
          let preferred = "";
          const suggestions: string[] = [];
          try {
            const ghRes = await fetch("/api/connectors/github");
            if (ghRes.ok) {
              const gh = await ghRes.json();
              personalLogin = String(gh.githubUsername || "").trim();
              preferred = String(gh.preferredGithubWorkOrg || "").trim();
              setGithubUsername(personalLogin || null);
              for (const o of [
                urlOrg,
                preferred,
                personalLogin,
                ...(Array.isArray(gh.suggestedWorkOrgs)
                  ? gh.suggestedWorkOrgs
                  : []),
                ...(Array.isArray(gh.orgs) ? gh.orgs : []),
              ]) {
                const clean = String(o || "")
                  .trim()
                  .replace(/^@/, "");
                if (clean) suggestions.push(clean);
              }
              setGithubOrgSuggestions(Array.from(new Set(suggestions)));
            }
          } catch {
            // Non-fatal
          }

          // Prefer an explicit choice (URL / saved), otherwise personal login is fine.
          const chosen = urlOrg || preferred || personalLogin || "";
          setGithubWorkOrg(chosen);

          const params = new URLSearchParams({
            provider: "github",
            listResources: "1",
          });
          if (chosen) params.set("githubOrg", chosen);
          const res = await fetch(`/api/connectors/connections?${params}`);
          const data = await res.json();
          if (data.connections) {
            setStatuses(data.connections);
            onStatusUpdated?.(data.connections);
          }
          if (data.oauthAvailable) setOauthAvailable(data.oauthAvailable);
          if (Array.isArray(data.resources)) {
            setResources(data.resources);
            setCheckedTargets(
              data.resources.map((x: SelectableResource) => x.target),
            );
          }
          setGithubHasPrivateRepos(Boolean(data.githubHasPrivateRepos));
          if (
            data.githubAccessGate &&
            typeof data.githubAccessGate === "object"
          ) {
            setGithubAccessGate(data.githubAccessGate as GitHubOrgAccessGate);
          }
          if (data.githubOAuthAppUrls?.userApplicationSettingsUrl) {
            setGithubOAuthAppUrl(
              String(data.githubOAuthAppUrls.userApplicationSettingsUrl),
            );
          }
          if (data.githubResourcesError) {
            dispatchWork({ type: "fail", message: data.githubResourcesError });
            return;
          }
          dispatchWork({ type: "succeed", notice: null });
        } else {
          const res = await fetch(
            `/api/connectors/connections?provider=${openProvider}&listResources=${meta.category === "work" ? "1" : "0"}`,
          );
          const data = await res.json();
          if (data.connections) {
            setStatuses(data.connections);
            onStatusUpdated?.(data.connections);
          }
          if (data.oauthAvailable) setOauthAvailable(data.oauthAvailable);
          if (Array.isArray(data.resources)) {
            setResources(data.resources);
            setCheckedTargets(
              data.resources
                .slice(0, 3)
                .map((x: SelectableResource) => x.target),
            );
          }
          if (meta.category === "work") {
            dispatchWork({ type: "succeed", notice: null });
          }
        }
      } catch {
        if (meta.category === "work") {
          dispatchWork({ type: "succeed", notice: null });
        }
      }
    };
    void boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openProvider]);

  if (!openProvider) return null;

  const meta = PROVIDER_META[openProvider];
  const currentStatus = statuses.find((s) => s.provider === openProvider);
  const isConnected = Boolean(currentStatus?.connected);

  const copyText = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const refreshStatuses = async () => {
    const res = await fetch("/api/connectors/connections");
    const json = await res.json();
    if (json.connections) {
      setStatuses(json.connections);
      onStatusUpdated?.(json.connections);
    }
  };

  const handleConnectWorkTool = async () => {
    if (!tokenInput.trim()) return;
    dispatchWork({ type: "begin", task: "connecting" });
    try {
      const res = await fetch("/api/connectors/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "connect",
          provider: openProvider,
          token: tokenInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        dispatchWork({
          type: "fail",
          message: json.error || "Connection failed.",
        });
        return;
      }
      setTokenInput("");
      if (json.connections) {
        setStatuses(json.connections);
        onStatusUpdated?.(json.connections);
      }
      if (Array.isArray(json.resources)) {
        setResources(json.resources);
        setCheckedTargets(
          json.resources.slice(0, 3).map((r: SelectableResource) => r.target),
        );
      }
      dispatchWork({
        type: "succeed",
        notice: `${meta.name} connected. Choose which items to include.`,
      });
    } catch {
      dispatchWork({
        type: "fail",
        message: "Network error while connecting.",
      });
    }
  };

  const handleDisconnect = async () => {
    dispatchWork({ type: "begin", task: "disconnecting" });
    try {
      const res = await fetch("/api/connectors/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "disconnect",
          provider: openProvider,
        }),
      });
      const json = await res.json();
      if (json.connections) {
        setStatuses(json.connections);
        onStatusUpdated?.(json.connections);
      }
      setResources([]);
      setCheckedTargets([]);
      dispatchWork({
        type: "succeed",
        notice: `Disconnected ${meta.name}.`,
      });
    } catch {
      dispatchWork({
        type: "fail",
        message: `Could not disconnect ${meta.name}.`,
      });
    }
  };

  const applyDiscoveredBundle = (bundle: DiscoveredBundle) => {
    setDiscovered(bundle);
    setSelectedSkillIdxs(bundle.skills.map((_, idx) => idx));
    setSelectedPromptIdxs(bundle.systemPrompts.map((_, idx) => idx));
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    dispatchWork({ type: "begin", task: "uploading" });

    try {
      const formData = new FormData();
      formData.set(
        "sourceTool",
        openProvider === "chatgpt" ? "chatgpt" : "claude",
      );
      Array.from(files).forEach((f) => formData.append("files", f));

      const res = await fetch("/api/connectors/ai-import", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        dispatchWork({
          type: "fail",
          message: json.error || "Could not parse uploaded files.",
        });
        return;
      }
      applyDiscoveredBundle(json.bundle);
      await refreshStatuses();
      dispatchWork({
        type: "succeed",
        notice: json.bundle.summaryMessage,
      });
    } catch {
      dispatchWork({
        type: "fail",
        message: "Failed to upload and parse files.",
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSyncAIApi = async () => {
    if (!tokenInput.trim()) return;
    dispatchWork({ type: "begin", task: "verifying-key" });

    try {
      const res = await fetch("/api/connectors/ai-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action:
            openProvider === "chatgpt" ? "sync-openai-api" : "sync-claude-api",
          apiKey: tokenInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        dispatchWork({
          type: "fail",
          message: json.error || "API key verification failed.",
        });
        return;
      }
      setTokenInput("");
      applyDiscoveredBundle(json.bundle);
      await refreshStatuses();
      dispatchWork({
        type: "succeed",
        notice: json.bundle.summaryMessage,
      });
    } catch {
      dispatchWork({
        type: "fail",
        message: "Network error verifying API key.",
      });
    }
  };

  const handleExtractPastedText = async () => {
    if (!pasteInput.trim()) return;
    dispatchWork({ type: "begin", task: "extracting" });

    try {
      const res = await fetch("/api/connectors/ai-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "extract-text",
          sourceTool: openProvider === "chatgpt" ? "chatgpt" : "claude",
          text: pasteInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        dispatchWork({
          type: "fail",
          message: json.error || "Extraction failed.",
        });
        return;
      }
      applyDiscoveredBundle(json.bundle);
      await refreshStatuses();
      dispatchWork({
        type: "succeed",
        notice: json.bundle.summaryMessage,
      });
    } catch {
      dispatchWork({
        type: "fail",
        message: "Network error extracting skills and prompts.",
      });
    }
  };

  const handleConfirmAIImport = () => {
    if (!discovered) return;
    const chosenSkills = discovered.skills.filter((_, i) =>
      selectedSkillIdxs.includes(i),
    );
    const chosenPrompts = discovered.systemPrompts.filter((_, i) =>
      selectedPromptIdxs.includes(i),
    );
    onImportAIItems?.({
      skills: chosenSkills,
      systemPrompts: chosenPrompts,
      notes: discovered.notes,
    });
    const labels = [
      ...chosenSkills.map((s) => s.name),
      ...chosenPrompts.map((p) => p.title),
    ];
    if (labels.length > 0) {
      onSelectScopedResources?.({
        toolKey: meta.toolKey,
        providerName: meta.name,
        resources: labels,
      });
    }
    onClose();
  };

  const handleConfirmWorkResources = () => {
    onSelectScopedResources?.({
      toolKey: meta.toolKey,
      providerName: meta.name,
      resources: checkedTargets,
    });
    onClose();
  };

  const mcpUrl =
    typeof window !== "undefined" && personalMcpToken
      ? `${window.location.origin}/mcp?token=${personalMcpToken}`
      : "";

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-black/[0.06] bg-surface shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-black/[0.06] px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">
                Connect {meta.name}
              </h2>
              {isConnected && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2 py-0.5 text-[10px] font-semibold text-sage-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {currentStatus?.accountLabel || "Connected"}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-ink-secondary">{meta.tagline}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {errorMsg && (
            <div className="rounded-lg border border-clay-200 bg-clay-50 px-3.5 py-2.5 text-xs font-medium text-clay-700">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="rounded-lg border border-sage-200 bg-sage-50 px-3.5 py-2.5 text-xs font-medium text-sage-700">
              {successMsg}
            </div>
          )}

          {/* AI TOOL FLOW: Claude & ChatGPT */}
          {meta.category === "ai" ? (
            <>
              <div className="grid grid-cols-1 gap-1 rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle p-1 text-xs sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setAiTab("upload")}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition ${
                    aiTab === "upload"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Drop Files / ZIP
                </button>
                <button
                  type="button"
                  onClick={() => setAiTab("api")}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition ${
                    aiTab === "api"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  API Key Sync
                </button>
                <button
                  type="button"
                  onClick={() => setAiTab("extractor")}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition ${
                    aiTab === "extractor"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Prompt / MCP
                </button>
              </div>

              {aiTab === "upload" && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-dashed border-black/[0.12] bg-surface-subtle/50 p-5 text-center">
                    <FileUp className="mx-auto h-6 w-6 text-ink-muted" />
                    <p className="mt-2 text-xs font-semibold text-ink">
                      {openProvider === "claude"
                        ? "Drop SKILL.md, CLAUDE.md, or a Claude Data Export ZIP"
                        : "Drop a ChatGPT Export ZIP, Custom Instructions, or .md file"}
                    </p>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      {openProvider === "claude"
                        ? "Supports SKILL.md zips, projects-000.zip / projects.json, memories, conversations.json, and .cursor/rules (.mdc)."
                        : "Supports ChatGPT Settings -> Data Controls -> Export ZIP (automatically extracts your Custom Instructions & workflows)."}
                    </p>
                    <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90">
                      {busy ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Parsing files...
                        </>
                      ) : (
                        <>Choose ZIP, JSON, or Markdown</>
                      )}
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept=".zip,.md,.mdc,.json,.txt,.yaml,.yml"
                        className="hidden"
                        onChange={(e) => handleFileUpload(e.target.files)}
                      />
                    </label>
                  </div>
                </div>
              )}

              {aiTab === "api" && (
                <div className="space-y-3 rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/40 p-4">
                  <label className="block text-xs font-semibold text-ink">
                    {meta.tokenLabel}
                  </label>
                  <p className="text-[11px] text-ink-secondary">
                    {meta.tokenHint} Stored server-only and never exposed to
                    card recipients.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder={meta.tokenPlaceholder}
                      className="flex-1 rounded-full ring-1 ring-black/[0.12] bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy || !tokenInput.trim()}
                      onClick={handleSyncAIApi}
                      className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60"
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        "Sync"
                      )}
                    </button>
                  </div>
                  {isConnected && (
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-clay-700 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove saved connection
                    </button>
                  )}
                </div>
              )}

              {aiTab === "extractor" && (
                <div className="space-y-4">
                  <div className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/50 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        Option A: 10-Second Memory & Skill Extractor
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText("extractor", MEMORY_EXTRACTOR_PROMPT)
                        }
                        className="inline-flex items-center gap-1 rounded-full ring-1 ring-black/[0.08] bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle"
                      >
                        {copiedKey === "extractor" ? (
                          <>
                            <Check className="h-3 w-3 text-sage-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy Prompt
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      Paste that prompt into {meta.name} (works even when
                      Enterprise exports are disabled), then paste its reply
                      below:
                    </p>
                    <textarea
                      rows={5}
                      value={pasteInput}
                      onChange={(e) => setPasteInput(e.target.value)}
                      placeholder={`Paste ${meta.name}'s summary, a SKILL.md file, or your custom system prompt here...`}
                      className="mt-2.5 w-full rounded-full ring-1 ring-black/[0.12] bg-surface p-2.5 text-xs text-ink focus:border-brand-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy || !pasteInput.trim()}
                      onClick={handleExtractPastedText}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Extracting Skills & Prompts...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          Extract Skills & System Prompts
                        </>
                      )}
                    </button>
                  </div>

                  {mcpUrl && (
                    <div className="rounded-xl ring-1 ring-black/[0.06] bg-surface p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          Option B: Save Directly from Inside {meta.name} (MCP)
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText("mcp", mcpUrl)}
                          className="inline-flex items-center gap-1 rounded-full ring-1 ring-black/[0.08] bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface"
                        >
                          {copiedKey === "mcp" ? (
                            <>
                              <Check className="h-3 w-3 text-sage-600" />
                              Copied URL
                            </>
                          ) : (
                            <>
                              <Link2 className="h-3 w-3" />
                              Copy MCP URL
                            </>
                          )}
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-ink-secondary">
                        Once your personal MCP URL is added in {meta.name}, just
                        tell your AI:{" "}
                        <span className="font-medium text-ink">
                          &ldquo;Save this skill / system prompt to my Skill
                          Card&rdquo;
                        </span>{" "}
                        and it pushes straight here.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Preview & Checkboxes for Discovered Skills + System Prompts */}
              {discovered &&
                (discovered.skills.length > 0 ||
                  discovered.systemPrompts.length > 0 ||
                  discovered.notes.length > 0) && (
                  <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/30 p-4">
                    <div className="text-xs font-semibold text-ink">
                      Ready to Attach to Your Card
                    </div>

                    {discovered.skills.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                          Skills ({discovered.skills.length})
                        </div>
                        {discovered.skills.map((sk, idx) => {
                          const checked = selectedSkillIdxs.includes(idx);
                          return (
                            <label
                              key={idx}
                              className="flex cursor-pointer items-start gap-2.5 rounded-xl ring-1 ring-black/[0.06] bg-surface p-2.5 text-xs"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedSkillIdxs((prev) =>
                                    checked
                                      ? prev.filter((i) => i !== idx)
                                      : [...prev, idx],
                                  )
                                }
                                className="mt-0.5 rounded border-black/[0.12]"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-ink">
                                  {sk.name}
                                </div>
                                <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-secondary">
                                  {sk.description}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {discovered.systemPrompts.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                          System Prompts ({discovered.systemPrompts.length})
                        </div>
                        {discovered.systemPrompts.map((sp, idx) => {
                          const checked = selectedPromptIdxs.includes(idx);
                          return (
                            <label
                              key={idx}
                              className="flex cursor-pointer items-start gap-2.5 rounded-xl ring-1 ring-black/[0.06] bg-surface p-2.5 text-xs"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedPromptIdxs((prev) =>
                                    checked
                                      ? prev.filter((i) => i !== idx)
                                      : [...prev, idx],
                                  )
                                }
                                className="mt-0.5 rounded border-black/[0.12]"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-ink">
                                  {sp.title}
                                </div>
                                <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-secondary">
                                  {sp.promptText}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
            </>
          ) : (
            /* WORK TOOL FLOW: GitHub, Google Drive, Slack, Notion */
            <>
              {(openProvider === "github" && oauthAvailable.github) ||
              openProvider === "google_drive" ? (
                <div className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/50 p-4">
                  <div className="space-y-3">
                    <div>
                      <div className="text-xs font-semibold text-ink">
                        1-Click OAuth Connection
                      </div>
                      <p className="mt-0.5 text-[11px] text-ink-secondary">
                        {openProvider === "github"
                          ? "Pick any GitHub organization or personal account, then connect. Both work the same."
                          : `Sign in with ${meta.name} to link read-only access for your cards.`}
                      </p>
                    </div>
                    {openProvider === "github" ? (
                      <div className="space-y-2 rounded-lg border border-brand-200 bg-brand-50/50 p-3">
                        <label className="block text-[11px] font-semibold text-ink">
                          {isConnected
                            ? "GitHub organization or username"
                            : "1. Choose a GitHub organization or username"}
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={githubWorkOrg}
                            onChange={(e) => {
                              setGithubWorkOrg(e.target.value);
                              dispatchWork({ type: "clear" });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void loadGithubOrgRepos(githubWorkOrg);
                              }
                            }}
                            placeholder="e.g. APlusFinance or JamesANZ"
                            className="min-w-0 flex-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={loadingOrgRepos || !githubWorkOrg.trim()}
                            onClick={() =>
                              void loadGithubOrgRepos(githubWorkOrg)
                            }
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
                          >
                            {loadingOrgRepos ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : null}
                            Load repos
                          </button>
                        </div>
                        {githubOrgSuggestions.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {githubOrgSuggestions.map((org) => {
                              const active =
                                githubWorkOrg.trim().toLowerCase() ===
                                org.toLowerCase();
                              return (
                                <button
                                  key={org}
                                  type="button"
                                  onClick={() => {
                                    setGithubWorkOrg(org);
                                    dispatchWork({ type: "clear" });
                                    void loadGithubOrgRepos(org);
                                  }}
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ${
                                    active
                                      ? "bg-brand-600 text-white ring-brand-600"
                                      : "bg-surface text-brand-800 ring-black/[0.08]"
                                  }`}
                                >
                                  {org}
                                </button>
                              );
                            })}
                          </div>
                        ) : githubUsername ? (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setGithubWorkOrg(githubUsername);
                                dispatchWork({ type: "clear" });
                                void loadGithubOrgRepos(githubUsername);
                              }}
                              className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium text-brand-800 ring-1 ring-black/[0.08]"
                            >
                              {githubUsername}
                            </button>
                          </div>
                        ) : null}
                        <p className="text-[11px] text-ink-secondary">
                          Company org and personal account are both fine. Type
                          either, then Load repos.
                        </p>
                      </div>
                    ) : null}
                    {openProvider === "github" &&
                    (githubAccessGate?.status === "needs_org_approval" ||
                      githubAccessGate?.status === "needs_sso") ? (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                          <div className="space-y-2">
                            <p className="font-semibold">
                              Private repos for{" "}
                              {githubAccessGate?.org ||
                                githubWorkOrg.trim() ||
                                "this organization"}{" "}
                              need Organization access
                            </p>
                            <p className="leading-relaxed text-amber-900/90">
                              {githubAccessGate?.message ||
                                "This organization still blocks TeamCheatSheet from private repos. Re-authorize and grant (or request) Organization access."}
                            </p>
                            <div className="flex flex-wrap gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => startGithubOAuth()}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                              >
                                Authorize on GitHub
                                <ExternalLink className="h-3 w-3" />
                              </button>
                              {githubOAuthAppUrl ||
                              githubAccessGate?.actionUrl ? (
                                <a
                                  href={
                                    githubAccessGate?.actionUrl ||
                                    githubOAuthAppUrl ||
                                    "#"
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-surface px-3 py-1.5 text-[11px] font-medium text-amber-950 hover:bg-amber-100/60"
                                >
                                  {githubAccessGate?.actionLabel ||
                                    "Open GitHub org access settings"}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}
                    {openProvider === "github" ? (
                      <button
                        type="button"
                        disabled={
                          !githubWorkOrg
                            .trim()
                            .replace(/^@/, "")
                            .replace(/\/.*$/, "")
                        }
                        onClick={() => startGithubOAuth()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {isConnected ? "Reconnect GitHub" : "2. Connect GitHub"}
                      </button>
                    ) : (
                      <div className="space-y-2">
                        {googleReturnNotice ? (
                          <p
                            className={`rounded-lg px-3 py-2 text-[11px] leading-relaxed ${
                              googleReturnNotice.startsWith(
                                "Google Drive is connected",
                              )
                                ? "border border-sage-200 bg-sage-50 text-sage-800"
                                : "border border-amber-300 bg-amber-50 text-amber-950"
                            }`}
                          >
                            {googleReturnNotice}
                          </p>
                        ) : null}
                        <a
                          href={`/api/connectors/google/oauth?returnTo=${encodeURIComponent(returnToPath)}`}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                        >
                          {isConnected
                            ? "Reconnect Google Drive"
                            : "Connect Google Drive"}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              <div className="space-y-2.5 rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/40 p-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-ink">
                    {meta.tokenLabel}
                  </label>
                  {isConnected && (
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-clay-700 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      Disconnect
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-ink-secondary">
                  {meta.tokenHint}
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={
                      isConnected
                        ? "Paste new token to replace..."
                        : meta.tokenPlaceholder
                    }
                    className="flex-1 rounded-full ring-1 ring-black/[0.12] bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || !tokenInput.trim()}
                    onClick={handleConnectWorkTool}
                    className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "Save"
                    )}
                  </button>
                </div>
              </div>

              {/* Scoped Resource Picker */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">
                    Scoped Items Shared With Card Recipients
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    {checkedTargets.length} selected
                  </span>
                </div>
                <p className="text-[11px] text-ink-secondary">
                  Only checked items below can be queried by teammates who
                  receive your card. Nothing else in your account is exposed.
                </p>

                {loadingResources ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-ink-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading accessible items...
                  </div>
                ) : resources.length > 0 ? (
                  <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {resources.map((resItem) => {
                      const checked = checkedTargets.includes(resItem.target);
                      return (
                        <label
                          key={resItem.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition ${
                            checked
                              ? "border-brand-500 bg-brand-50/40"
                              : "border-black/[0.06] bg-surface hover:bg-surface-subtle"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCheckedTargets((prev) =>
                                checked
                                  ? prev.filter((t) => t !== resItem.target)
                                  : [...prev, resItem.target],
                              )
                            }
                            className="mt-0.5 rounded border-black/[0.12]"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-ink">
                              {resItem.label}
                            </div>
                            {resItem.hint && (
                              <div className="truncate text-[11px] text-ink-muted">
                                {resItem.hint}
                              </div>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/50 px-3.5 py-3 text-xs text-ink-muted">
                    {isConnected
                      ? "No items found yet, or enter exact names on your card."
                      : `Connect ${meta.name} above to pick repositories, channels, or docs.`}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="flex items-center justify-between border-t border-black/[0.06] bg-surface-subtle px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full ring-1 ring-black/[0.08] bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle"
          >
            Cancel
          </button>

          {meta.category === "ai" ? (
            <button
              type="button"
              disabled={
                !discovered ||
                (selectedSkillIdxs.length === 0 &&
                  selectedPromptIdxs.length === 0 &&
                  discovered.notes.length === 0)
              }
              onClick={handleConfirmAIImport}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Add to Card
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConfirmWorkResources}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              Apply Scoped Selection
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
