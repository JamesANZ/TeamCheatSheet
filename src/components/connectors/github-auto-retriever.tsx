/**
 * @title GitHub Connect & Auto-Retriever Widget
 * @notice Requires choosing a GitHub org or username, then connects OAuth/token and auto-fills repos + context.
 */
"use client";

import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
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

export type GitHubRepoUpdateMeta = {
  privateRepos?: string[];
};

interface GitHubAutoRetrieverProps {
  returnToPath: string;
  selectedRepos: string[];
  whatLivesHere: string;
  domainContext?: string;
  autoRunOnMount?: boolean;
  reviewOrgAccessOnMount?: boolean;
  onUpdateTool: (
    nextRepos: string[],
    nextWhatLivesHere: string,
    meta?: GitHubRepoUpdateMeta,
  ) => void;
  onAutoPopulateProfileSections?: (bundle: AutoPopulatedGitHubBundle) => void;
}

function normalizeOrgHandle(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\/.*$/, "")
    .replace(/\.git$/i, "");
}

function readGithubOrgFromUrl(): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  return normalizeOrgHandle(
    params.get("githubOrg") || params.get("ghBlockedOrg") || "",
  );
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

  const bareOrgGuess = useMemo(() => {
    const fromUrl = readGithubOrgFromUrl();
    if (fromUrl) return fromUrl;
    const bare = selectedRepos.find((r) => r && !r.includes("/"));
    if (bare) return normalizeOrgHandle(bare);
    const fromRepo = selectedRepos.find((r) => r.includes("/"));
    return fromRepo ? normalizeOrgHandle(fromRepo.split("/")[0] || "") : "";
  }, [selectedRepos]);

  const [ghUsername, setGhUsername] = useState<string | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [userOrgs, setUserOrgs] = useState<string[]>([]);
  const [suggestedWorkOrgs, setSuggestedWorkOrgs] = useState<string[]>([]);
  const [workOrg, setWorkOrg] = useState(bareOrgGuess);
  const [orgError, setOrgError] = useState<string | null>(null);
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
    connection: "unknown",
    error: null,
    notice: null,
  });
  const ghConnected = retrieve.connection === "connected";
  const connectingToken =
    retrieve.status === "busy" && retrieve.task === "connecting";
  const retrieving =
    retrieve.status === "busy" && retrieve.task === "retrieving";
  const githubBusy = retrieve.status === "busy";

  const autoFilledNotice = retrieve.status === "idle" ? retrieve.notice : null;
  const errorMsg = retrieve.status === "idle" ? retrieve.error : null;
  const selectedWorkOrg = normalizeOrgHandle(workOrg);

  const [discoveredBookmarks, setDiscoveredBookmarks] = useState<
    Array<{
      fullName: string;
      label: string;
      whatItCovers: string;
      private?: boolean;
      language?: string | null;
    }>
  >([]);

  const buildRepoMeta = useCallback(
    (
      repos: string[],
      source: Array<{
        fullName: string;
        private?: boolean;
      }> = discoveredBookmarks,
    ): GitHubRepoUpdateMeta => ({
      privateRepos: repos.filter((fullName) =>
        source.some((b) => b.fullName === fullName && b.private),
      ),
    }),
    [discoveredBookmarks],
  );

  const orgChoices = useMemo(() => {
    const set = new Set<string>();
    for (const org of [...suggestedWorkOrgs, ...userOrgs, bareOrgGuess]) {
      const clean = normalizeOrgHandle(org);
      if (clean) set.add(clean);
    }
    return Array.from(set);
  }, [bareOrgGuess, suggestedWorkOrgs, userOrgs]);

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

  const ensureWorkOrgSelected = useCallback(() => {
    if (!selectedWorkOrg) {
      setOrgError(
        "Choose a GitHub organization or username before continuing.",
      );
      return false;
    }
    setOrgError(null);
    return true;
  }, [selectedWorkOrg]);

  const selectWorkOrg = useCallback((org: string) => {
    const clean = normalizeOrgHandle(org);
    setWorkOrg(clean);
    setOrgError(null);
  }, []);

  const probeSelectedAccess = useCallback(async () => {
    const targets = [selectedWorkOrg, ...selectedRepos].filter(Boolean);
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
  }, [applyAccessGate, selectedRepos, selectedWorkOrg]);

  const runAutoRetrieve = useCallback(
    async (queryOverride?: string) => {
      const targetQuery = normalizeOrgHandle(queryOverride ?? selectedWorkOrg);
      if (!targetQuery) {
        setOrgError("Choose a GitHub organization or username first.");
        return;
      }
      setWorkOrg(targetQuery);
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
        if (Array.isArray(data.suggestedWorkOrgs)) {
          setSuggestedWorkOrgs(data.suggestedWorkOrgs);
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
            message: `No accessible repositories found for "${targetQuery}". If these are private org repos, request Organization access for TeamCheatSheet on GitHub, then try again.`,
          });
          await probeSelectedAccess();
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

        const withPrivate = bundle.repoBookmarks.map((b) => ({
          ...b,
          private: reposMeta.get(b.fullName)?.private,
        }));
        onUpdateTool(chosen, bundle.whatLivesHereSummary, {
          privateRepos: chosen.filter((fullName) =>
            withPrivate.some((b) => b.fullName === fullName && b.private),
          ),
        });
        onAutoPopulateProfileSections?.(bundle);
        dispatchRetrieve({
          type: "succeed",
          notice: `Auto-filled ${chosen.length} ${chosen.length === 1 ? "repository" : "repositories"} from ${targetQuery}.`,
        });
        await probeSelectedAccess();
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
      probeSelectedAccess,
      selectedWorkOrg,
    ],
  );

  const startOAuth = () => {
    // Reconnect can proceed without an org; first connect should choose one.
    if (!ghConnected && !ensureWorkOrgSelected()) return;
    const params = new URLSearchParams({
      returnTo: returnToPath,
      // Account picker only — never revoke the live token before OAuth returns.
      force: "1",
    });
    if (selectedWorkOrg) params.set("githubOrg", selectedWorkOrg);
    window.location.assign(`/api/connectors/github/oauth?${params.toString()}`);
  };

  useEffect(() => {
    const targets = [selectedWorkOrg || bareOrgGuess].filter(Boolean);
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
        dispatchRetrieve({ type: "link", connected: isConn });
        setGhUsername(d.githubUsername || null);
        setOauthConfigured(Boolean(d.oauthConfigured));
        setUserOrgs(Array.isArray(d.orgs) ? d.orgs : []);
        const suggested = Array.isArray(d.suggestedWorkOrgs)
          ? d.suggestedWorkOrgs
          : [];
        if (d.githubUsername && !suggested.includes(d.githubUsername)) {
          suggested.unshift(d.githubUsername);
        }
        setSuggestedWorkOrgs(suggested);
        applyAccessGate(d);

        const preferred = String(d.preferredGithubWorkOrg || "");
        if (
          !workOrg &&
          (bareOrgGuess || preferred || d.githubUsername || suggested[0])
        ) {
          setWorkOrg(
            bareOrgGuess || preferred || d.githubUsername || suggested[0],
          );
        }

        if (autoRunOnMount && isConn && (selectedWorkOrg || bareOrgGuess)) {
          await runAutoRetrieve(selectedWorkOrg || bareOrgGuess);
        } else if (
          isConn &&
          (shouldReviewOrgAccess || selectedWorkOrg || targets.length > 0)
        ) {
          await probeSelectedAccess();
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnectToken = async () => {
    if (!ensureWorkOrgSelected()) return;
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
      dispatchRetrieve({ type: "link", connected: true });
      setGhUsername(data.githubUsername);
      setUserOrgs(data.orgs || []);
      setTokenInput("");
      setShowTokenBox(false);
      await runAutoRetrieve(selectedWorkOrg);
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
    dispatchRetrieve({ type: "disconnect" });
    setGhUsername(null);
    setUserOrgs([]);
    setAccessGate(null);
  };

  const toggleRepoSelection = (fullName: string) => {
    const cleanExisting = selectedRepos.filter((r) => r.includes("/"));
    const next = cleanExisting.includes(fullName)
      ? cleanExisting.filter((r) => r !== fullName)
      : [...cleanExisting, fullName];
    onUpdateTool(next, whatLivesHere, buildRepoMeta(next));
  };

  return (
    <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <GitBranch className="h-4 w-4 text-brand-600" />
          {ghConnected ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-brand-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand-600" />
              Connected as @{ghUsername}
              {selectedWorkOrg ? (
                <span className="font-medium text-brand-700">
                  · {selectedWorkOrg}
                </span>
              ) : null}
            </span>
          ) : (
            <span className="font-semibold text-ink">
              Connect a GitHub organization or personal account
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!ghConnected ? (
            <>
              {oauthConfigured && (
                <button
                  type="button"
                  disabled={!selectedWorkOrg}
                  onClick={startOAuth}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Connect GitHub
                </button>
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
            <div className="flex items-center gap-2">
              {oauthConfigured ? (
                <button
                  type="button"
                  onClick={startOAuth}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  Reconnect
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleDisconnect}
                className="text-[11px] font-medium text-ink-muted hover:text-clay-600"
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-black/[0.08] bg-surface px-3 py-2.5">
        <label className="block text-[11px] font-semibold text-ink">
          1. Which GitHub organization or username should we use?
        </label>
        <input
          type="text"
          value={workOrg}
          onChange={(e) => {
            setWorkOrg(e.target.value);
            setOrgError(null);
          }}
          placeholder="e.g. APlusFinance or JamesANZ"
          className="w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-xs"
        />
        {orgChoices.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-muted">Suggestions:</span>
            {orgChoices.map((orgName) => {
              const active =
                selectedWorkOrg.toLowerCase() === orgName.toLowerCase();
              return (
                <button
                  key={orgName}
                  type="button"
                  onClick={() => selectWorkOrg(orgName)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ${
                    active
                      ? "bg-brand-600 text-white ring-brand-600"
                      : "bg-surface text-brand-800 ring-black/[0.08] hover:ring-brand-400"
                  }`}
                >
                  {orgName}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed text-ink-secondary">
            Company org and personal account both work. Example:{" "}
            <span className="font-semibold text-ink">APlusFinance</span> or{" "}
            <span className="font-semibold text-ink">JamesANZ</span>
          </p>
        )}
        {orgError ? (
          <p className="text-[11px] font-medium text-amber-800">{orgError}</p>
        ) : (
          <p className="text-[11px] leading-relaxed text-ink-secondary">
            Pick whichever account owns the repos you want on this card. For
            private org repos, GitHub may still ask you to grant Organization
            access.
          </p>
        )}
      </div>

      {ghConnected &&
      accessGate &&
      (accessGate.status === "needs_org_approval" ||
        accessGate.status === "needs_sso") ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="space-y-2">
              <p className="font-semibold">
                GitHub is connected, but{" "}
                {accessGate.org || selectedWorkOrg || "your organization"} still
                has not approved TeamCheatSheet for private repos.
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
      selectedWorkOrg &&
      (!accessGate || accessGate.status === "ok") ? (
        <div className="rounded-lg border border-brand-200 bg-brand-50/70 px-3 py-2 text-[11px] leading-relaxed text-brand-900">
          Connected for <span className="font-semibold">{selectedWorkOrg}</span>
          . If private org repos fail, grant Organization access under{" "}
          <a
            href={oauthAppSettingsUrl}
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline underline-offset-2"
          >
            application settings
          </a>
          , then retrieve repos below.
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

      <div className="flex gap-2">
        <button
          type="button"
          disabled={githubBusy || !selectedWorkOrg}
          onClick={() => runAutoRetrieve(selectedWorkOrg)}
          className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700 disabled:opacity-50"
        >
          {retrieving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Retrieving {selectedWorkOrg || "org"}...
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              2. Auto-Retrieve Repos from{" "}
              {selectedWorkOrg || "selected account"}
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
              onUpdateTool(list, whatLivesHere, buildRepoMeta(list));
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
            onChange={(e) =>
              onUpdateTool(
                selectedRepos,
                e.target.value,
                buildRepoMeta(selectedRepos),
              )
            }
            placeholder="Auto-filled from GitHub or describe what lives here"
            className="mt-1 w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 text-xs"
          />
        </div>
      </div>
    </div>
  );
}
