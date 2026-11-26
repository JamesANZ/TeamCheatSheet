/**
 * @title GitHub Connect & Auto-Retriever Widget
 * @notice Connects GitHub (OAuth or Token) or scans an org/owner to auto-populate repositories, descriptions, and context notes.
 */
"use client";

import { useCallback, useEffect, useReducer, useState } from "react";
import {
  GitBranch,
  Sparkles,
  CheckCircle2,
  Square,
  CheckSquare,
  Loader2,
  Lock,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import type {
  AutoPopulatedGitHubBundle,
  GitHubOrgAccessGate,
} from "@/lib/connectors/github";
import { githubRetrieveReducer } from "@/lib/state/machines";

interface GitHubAutoRetrieverProps {
  returnToPath: string;
  selectedRepos: string[];
  whatLivesHere: string;
  domainContext?: string;
  autoRunOnMount?: boolean;
  reviewOrgAccessOnMount?: boolean;
  onUpdateTool: (nextRepos: string[], nextWhatLivesHere: string) => void;
  onAutoPopulateProfileSections?: (bundle: AutoPopulatedGitHubBundle) => void;
}

export function GitHubAutoRetriever({
  returnToPath,
  selectedRepos,
  whatLivesHere,
  domainContext,
  autoRunOnMount = false,
  reviewOrgAccessOnMount = false,
  onUpdateTool,
  onAutoPopulateProfileSections,
}: GitHubAutoRetrieverProps) {
  const [shouldReviewOrgAccess] = useState(() => {
    if (reviewOrgAccessOnMount) return true;
    if (typeof window === "undefined") return false;
    return (
      new URLSearchParams(window.location.search).get("ghReviewOrgAccess") ===
      "1"
    );
  });
  const [ghConnected, setGhConnected] = useState(false);
  const [ghUsername, setGhUsername] = useState<string | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [userOrgs, setUserOrgs] = useState<string[]>([]);
  const [accessGate, setAccessGate] = useState<GitHubOrgAccessGate | null>(
    null,
  );
  const [oauthAppSettingsUrl, setOauthAppSettingsUrl] = useState(
    "https://github.com/settings/applications",
  );

  const [tokenInput, setTokenInput] = useState("");
  const [showTokenBox, setShowTokenBox] = useState(false);
  const [retrieve, dispatchRetrieve] = useReducer(githubRetrieveReducer, {
    status: "idle",
    error: null,
    notice: null,
  });
  const connectingToken =
    retrieve.status === "busy" && retrieve.task === "connecting";
  const retrieving =
    retrieve.status === "busy" && retrieve.task === "retrieving";
  const githubBusy = retrieve.status === "busy";

  // Pre-seed org/owner input if user typed a bare org name (without "/") into resources
  const bareOrgGuess = selectedRepos.find((r) => r && !r.includes("/")) || "";
  const [orgOrOwnerQuery, setOrgOrOwnerQuery] = useState(bareOrgGuess);

  const autoFilledNotice = retrieve.status === "idle" ? retrieve.notice : null;
  const errorMsg = retrieve.status === "idle" ? retrieve.error : null;

  const [discoveredBookmarks, setDiscoveredBookmarks] = useState<
    Array<{
      fullName: string;
      label: string;
      whatItCovers: string;
      private?: boolean;
      language?: string | null;
    }>
  >([]);

  const applyAccessGate = useCallback((data: Record<string, unknown>) => {
    if (data.oauthAppUrls && typeof data.oauthAppUrls === "object") {
      const urls = data.oauthAppUrls as {
        userApplicationSettingsUrl?: string;
      };
      if (urls.userApplicationSettingsUrl) {
        setOauthAppSettingsUrl(urls.userApplicationSettingsUrl);
      }
    }
    if (data.accessGate && typeof data.accessGate === "object") {
      setAccessGate(data.accessGate as GitHubOrgAccessGate);
    }
  }, []);

  const probeSelectedAccess = useCallback(async () => {
    const targets = [
      ...selectedRepos,
      ...(orgOrOwnerQuery.trim() ? [orgOrOwnerQuery.trim()] : []),
    ].filter(Boolean);
    if (targets.length === 0) return;
    try {
      const params = new URLSearchParams({
        mode: "check-repos",
        repos: targets.join(","),
      });
      const res = await fetch(`/api/connectors/github?${params.toString()}`);
      const data = await res.json();
      if (res.ok) applyAccessGate(data);
    } catch {
      // Non-blocking
    }
  }, [applyAccessGate, orgOrOwnerQuery, selectedRepos]);

  const runAutoRetrieve = useCallback(
    async (queryOverride?: string) => {
      const targetQuery = (queryOverride ?? orgOrOwnerQuery).trim();
      dispatchRetrieve({ type: "begin", task: "retrieving" });

      try {
        const params = new URLSearchParams({
          mode: "discover",
          query: targetQuery,
          context: domainContext || "",
        });
        const res = await fetch(`/api/connectors/github?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          dispatchRetrieve({
            type: "fail",
            message: data.error || "Failed to retrieve GitHub repositories.",
          });
          return;
        }
        applyAccessGate(data);

        if (Array.isArray(data.orgs)) {
          setUserOrgs(data.orgs);
        }

        const reposMeta = new Map<
          string,
          { private: boolean; language: string | null }
        >();
        for (const r of data.repos || []) {
          reposMeta.set(r.fullName, {
            private: Boolean(r.private),
            language: r.language || null,
          });
        }

        const bundle = data.autoPopulated as AutoPopulatedGitHubBundle | null;
        if (!bundle || bundle.repoBookmarks.length === 0) {
          dispatchRetrieve({
            type: "fail",
            message: targetQuery
              ? `No accessible repositories found for "${targetQuery}". Connect your GitHub account if the repos are private.`
              : "Connect GitHub or enter an org/username (e.g. APlusFinance) to retrieve repositories.",
          });
          return;
        }

        setDiscoveredBookmarks(
          bundle.repoBookmarks.map((b) => ({
            ...b,
            private: reposMeta.get(b.fullName)?.private,
            language: reposMeta.get(b.fullName)?.language,
          })),
        );

        const recommendedFullNames = bundle.repoBookmarks
          .filter((b) => b.recommended)
          .map((b) => b.fullName);
        const chosen =
          recommendedFullNames.length > 0
            ? recommendedFullNames
            : bundle.repoBookmarks.map((b) => b.fullName);

        onUpdateTool(chosen, bundle.whatLivesHereSummary);
        onAutoPopulateProfileSections?.(bundle);
        dispatchRetrieve({
          type: "succeed",
          notice: `Auto-filled ${chosen.length} ${chosen.length === 1 ? "repository" : "repositories"}, descriptions, and context notes from GitHub.`,
        });
      } catch {
        dispatchRetrieve({
          type: "fail",
          message: "Network error while reaching GitHub.",
        });
      }
    },
    [
      applyAccessGate,
      domainContext,
      onAutoPopulateProfileSections,
      onUpdateTool,
      orgOrOwnerQuery,
    ],
  );

  useEffect(() => {
    const targets = [
      ...selectedRepos,
      ...(bareOrgGuess ? [bareOrgGuess] : []),
    ].filter(Boolean);
    const statusParams = new URLSearchParams();
    if (targets.length > 0) {
      statusParams.set("orgs", targets.join(","));
    }
    fetch(
      `/api/connectors/github${statusParams.toString() ? `?${statusParams}` : ""}`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(async (d) => {
        if (!d) return;
        const isConn = Boolean(d.githubConnected);
        setGhConnected(isConn);
        setGhUsername(d.githubUsername || null);
        setOauthConfigured(Boolean(d.oauthConfigured));
        setUserOrgs(Array.isArray(d.orgs) ? d.orgs : []);
        applyAccessGate(d);

        if (autoRunOnMount && (isConn || bareOrgGuess)) {
          await runAutoRetrieve(bareOrgGuess);
        } else if (isConn && (shouldReviewOrgAccess || targets.length > 0)) {
          await probeSelectedAccess();
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnectToken = async () => {
    if (!tokenInput.trim()) return;
    dispatchRetrieve({ type: "begin", task: "connecting" });
    try {
      const res = await fetch("/api/connectors/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "connect", token: tokenInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchRetrieve({
          type: "fail",
          message: data.error || "Invalid GitHub token.",
        });
        return;
      }
      setGhConnected(true);
      setGhUsername(data.githubUsername);
      setUserOrgs(data.orgs || []);
      setTokenInput("");
      setShowTokenBox(false);
      await runAutoRetrieve(orgOrOwnerQuery);
      await probeSelectedAccess();
    } catch {
      dispatchRetrieve({
        type: "fail",
        message: "Network error while reaching GitHub.",
      });
    }
  };

  const handleDisconnect = async () => {
    await fetch("/api/connectors/github", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "disconnect" }),
    });
    setGhConnected(false);
    setGhUsername(null);
    setUserOrgs([]);
  };

  const toggleRepoSelection = (fullName: string) => {
    const cleanExisting = selectedRepos.filter((r) => r.includes("/"));
    const next = cleanExisting.includes(fullName)
      ? cleanExisting.filter((r) => r !== fullName)
      : [...cleanExisting, fullName];
    onUpdateTool(next, whatLivesHere);
  };

  return (
    <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3.5">
      {/* Top Connect / Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <GitBranch className="h-4 w-4 text-brand-600" />
          {ghConnected ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-brand-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand-600" />
              Connected as @{ghUsername}
            </span>
          ) : (
            <span className="font-semibold text-ink">
              Connect GitHub or enter an org to auto-fill repos &amp; context
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!ghConnected ? (
            <>
              {oauthConfigured && (
                <a
                  href={`/api/connectors/github/oauth?returnTo=${encodeURIComponent(returnToPath)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  Connect GitHub
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowTokenBox((v) => !v)}
                className="rounded-lg border border-black/[0.12] bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle"
              >
                {oauthConfigured
                  ? "Use Token"
                  : "Connect GitHub Token (Private Repos)"}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleDisconnect}
              className="text-[11px] font-medium text-ink-muted hover:text-clay-600"
            >
              Disconnect
            </button>
          )}
        </div>
      </div>

      {!ghConnected ? (
        <div className="rounded-lg border border-black/[0.08] bg-surface px-3 py-2 text-[11px] leading-relaxed text-ink-secondary">
          On the next GitHub screen, look for{" "}
          <span className="font-semibold text-ink">Organization access</span>.
          Grant your company org, or click{" "}
          <span className="font-semibold text-ink">Request</span> if it says
          access is restricted. User login alone is not enough for private org
          repos.
        </div>
      ) : null}

      {ghConnected &&
      accessGate &&
      (accessGate.status === "needs_org_approval" ||
        accessGate.status === "needs_sso") ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="space-y-2">
              <p className="font-semibold">
                GitHub is connected, but {accessGate.org || "your organization"}{" "}
                still has not approved TeamCheatSheet for private repos.
              </p>
              <p className="leading-relaxed text-amber-900/90">
                {accessGate.message}
              </p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <a
                  href={accessGate.actionUrl || oauthAppSettingsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                >
                  {accessGate.actionLabel || "Request org access on GitHub"}
                  <ExternalLink className="h-3 w-3" />
                </a>
                {accessGate.secondaryActionUrl ? (
                  <a
                    href={accessGate.secondaryActionUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-surface px-3 py-1.5 text-[11px] font-medium text-amber-950 hover:bg-amber-100/60"
                  >
                    {accessGate.secondaryActionLabel ||
                      "Org owner approval page"}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => probeSelectedAccess()}
                  className="rounded-lg border border-amber-300 bg-surface px-3 py-1.5 text-[11px] font-medium text-amber-950 hover:bg-amber-100/60"
                >
                  I approved it — check again
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {ghConnected &&
      shouldReviewOrgAccess &&
      (!accessGate || accessGate.status === "ok") ? (
        <div className="rounded-lg border border-brand-200 bg-brand-50/70 px-3 py-2 text-[11px] leading-relaxed text-brand-900">
          Connected as @{ghUsername}. If private org repos still fail, open{" "}
          <a
            href={oauthAppSettingsUrl}
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline underline-offset-2"
          >
            GitHub organization access
          </a>{" "}
          and grant/request your company org, then click Auto-Retrieve again.
        </div>
      ) : null}

      {showTokenBox && !ghConnected && (
        <div className="flex gap-2">
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste GitHub Personal Access Token (repo + read:org scope)"
            className="flex-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            disabled={githubBusy || !tokenInput.trim()}
            onClick={handleConnectToken}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {connectingToken && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            Connect &amp; Auto-Fill
          </button>
        </div>
      )}

      {/* Quick Org Pills (when connected) */}
      {ghConnected && (userOrgs.length > 0 || ghUsername) && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-ink-muted">
            Quick pull:
          </span>
          <button
            type="button"
            onClick={() => {
              setOrgOrOwnerQuery("");
              runAutoRetrieve("");
            }}
            className="rounded-full ring-1 ring-black/[0.08] bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:border-brand-500"
          >
            All My Repos
          </button>
          {userOrgs.map((orgName) => (
            <button
              key={orgName}
              type="button"
              onClick={() => {
                setOrgOrOwnerQuery(orgName);
                runAutoRetrieve(orgName);
              }}
              className="rounded-full ring-1 ring-black/[0.08] bg-surface px-2 py-0.5 text-[11px] font-medium text-brand-700 hover:border-brand-500"
            >
              {orgName}
            </button>
          ))}
        </div>
      )}

      {/* Org / Owner / Repo Auto-Retrieve Bar */}
      <div className="flex gap-2">
        <input
          type="text"
          value={orgOrOwnerQuery}
          onChange={(e) => setOrgOrOwnerQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              runAutoRetrieve();
            }
          }}
          placeholder={
            ghConnected
              ? "Leave blank for your repos, or enter GitHub org/owner (e.g. APlusFinance)"
              : "Enter GitHub org, username, or URL (e.g. APlusFinance)"
          }
          className="flex-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-xs"
        />
        <button
          type="button"
          disabled={githubBusy || (!ghConnected && !orgOrOwnerQuery.trim())}
          onClick={() => runAutoRetrieve()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700 disabled:opacity-50"
        >
          {retrieving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Retrieving...
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Retrieve Repos &amp; Context
            </>
          )}
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {errorMsg}
        </div>
      )}

      {autoFilledNotice && (
        <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800">
          {autoFilledNotice}
        </div>
      )}

      {/* Discovered Repo Picker */}
      {discoveredBookmarks.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[11px] font-semibold text-ink-secondary">
            Retrieved Repositories (click to toggle):
          </div>
          <div className="grid max-h-52 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {discoveredBookmarks.map((repo) => {
              const checked = selectedRepos.includes(repo.fullName);
              return (
                <button
                  key={repo.fullName}
                  type="button"
                  onClick={() => toggleRepoSelection(repo.fullName)}
                  className={`flex items-start gap-2 rounded-lg border p-2.5 text-left text-xs transition ${
                    checked
                      ? "border-brand-600 bg-surface shadow-2xs"
                      : "border-black/[0.06] bg-surface/60 opacity-75 hover:opacity-100"
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                  ) : (
                    <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold text-ink">
                        {repo.fullName}
                      </span>
                      {repo.private && (
                        <Lock className="h-3 w-3 shrink-0 text-amber-600" />
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-secondary">
                      {repo.whatItCovers}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Editable Manual Repos & Summary */}
      <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] font-medium text-ink-secondary">
            Selected Repositories (owner/repo)
          </label>
          <input
            type="text"
            value={selectedRepos.join(", ")}
            onChange={(e) => {
              const list = e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
              onUpdateTool(list, whatLivesHere);
            }}
            placeholder="e.g. APlusFinance/contracts, APlusFinance/app"
            className="mt-1 w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-ink-secondary">
            What lives here?
          </label>
          <input
            type="text"
            value={whatLivesHere}
            onChange={(e) => onUpdateTool(selectedRepos, e.target.value)}
            placeholder="Auto-filled from GitHub or describe what lives here"
            className="mt-1 w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 text-xs"
          />
        </div>
      </div>
    </div>
  );
}
