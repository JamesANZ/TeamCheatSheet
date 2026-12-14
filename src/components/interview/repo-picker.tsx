/**
 * @title Interview repository checklist
 * @notice Shows every repository the connected GitHub account can list, and lets the creator check the ones that belong on this Skill Card.
 */
"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import { fetchResultReducer } from "@/lib/state/machines";
import { AlertTriangle, Loader2, Lock, RefreshCw } from "lucide-react";

export type PickerRepo = {
  fullName: string;
  description: string;
  private: boolean;
};

type OrgGate = {
  status: string;
  org?: string;
  message: string;
  actionUrl?: string;
  actionLabel?: string;
};

type CatalogResponse = {
  githubConnected: boolean;
  repos: PickerRepo[];
  gates: OrgGate[];
  hasRepoScope: boolean;
  oauthAppUrls?: { userApplicationSettingsUrl?: string };
};

export function InterviewRepoPicker({
  selected,
  onToggle,
  onClearSelection,
}: {
  selected: string[];
  onToggle: (repo: PickerRepo, checked: boolean) => void;
  onClearSelection?: () => void;
}) {
  const [catalogState, dispatchCatalog] = useReducer(
    fetchResultReducer<CatalogResponse>,
    { status: "loading" },
  );
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(true);
  const loading = catalogState.status === "loading";
  const catalog =
    catalogState.status === "ready" ? catalogState.data : null;
  const loadError =
    catalogState.status === "failed" ? catalogState.message : null;

  const load = () => {
    dispatchCatalog({ type: "load" });
    fetch("/api/connectors/github?mode=catalog")
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("Could not load repositories from GitHub.");
        }
        return res.json() as Promise<CatalogResponse>;
      })
      .then((data) => {
        dispatchCatalog({ type: "ready", data });
      })
      .catch((err: unknown) => {
        dispatchCatalog({
          type: "fail",
          message:
            err instanceof Error
              ? err.message
              : "Could not load repositories from GitHub.",
        });
      });
  };

  useEffect(() => {
    load();
  }, []);

  const selectedSet = useMemo(
    () => new Set(selected.map((name) => name.toLowerCase())),
    [selected],
  );
  const needle = query.trim().toLowerCase();
  const visible = (catalog?.repos || []).filter((repo) =>
    needle
      ? `${repo.fullName} ${repo.description}`.toLowerCase().includes(needle)
      : true,
  );
  const groups = useMemo(() => {
    const map = new Map<string, PickerRepo[]>();
    for (const repo of visible) {
      const owner = repo.fullName.split("/")[0] || "unknown";
      const list = map.get(owner) || [];
      list.push(repo);
      map.set(owner, list);
    }
    return Array.from(map.entries());
  }, [visible]);

  const checkedCount = (catalog?.repos || []).filter((repo) =>
    selectedSet.has(repo.fullName.toLowerCase()),
  ).length;
  const settingsUrl =
    catalog?.oauthAppUrls?.userApplicationSettingsUrl ||
    "https://github.com/settings/applications";

  return (
    <div className="border-b border-black/[0.06] bg-surface">
      <div className="flex items-center justify-between gap-2 px-4 py-2">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="text-left text-xs font-semibold text-ink"
        >
          GitHub repos for this card ({checkedCount} selected
          {catalog ? ` of ${catalog.repos.length} visible` : ""})
        </button>
        <div className="flex items-center gap-2">
          {checkedCount > 0 && onClearSelection && (
            <button
              type="button"
              onClick={onClearSelection}
              className="text-[11px] font-semibold text-ink-muted hover:text-ink"
            >
              Deselect all
            </button>
          )}
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-ink"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Reload
          </button>
        </div>
      </div>

      {open && (
        <div className="space-y-2 px-4 pb-3">
          <p className="text-[11px] leading-relaxed text-ink-secondary">
            Optional. Leave every repo unchecked if this card should answer from
            documents only. Check only the repositories this Skill Card should
            cover.
          </p>

          {loading && (
            <div className="flex items-center gap-2 text-[11px] text-ink-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading repositories from GitHub...
            </div>
          )}

          {loadError && (
            <p className="text-[11px] font-medium text-amber-800">{loadError}</p>
          )}

          {!loading && catalog && !catalog.githubConnected && (
            <a
              href={`/api/connectors/github/oauth?returnTo=${encodeURIComponent("/cards/new")}`}
              className="inline-flex text-[11px] font-semibold text-brand-700 hover:underline"
            >
              Connect GitHub to choose repositories
            </a>
          )}

          {!loading && catalog?.githubConnected && !catalog.hasRepoScope && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
              This GitHub login can see public repositories only. Reconnect and
              allow private repository access, then reload.
              <a
                href={`/api/connectors/github/oauth?returnTo=${encodeURIComponent("/cards/new")}`}
                className="mt-1 block font-semibold underline"
              >
                Reconnect GitHub
              </a>
            </div>
          )}

          {!loading &&
            (catalog?.gates || []).map((gate) => (
              <div
                key={`${gate.org}-${gate.status}`}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-950"
              >
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div>
                    <p>
                      {gate.org
                        ? `${gate.org} is only showing public repositories. `
                        : ""}
                      GitHub hides that organization&apos;s private repos until
                      you grant TeamCheatSheet access under Organization access.
                      Connecting the account does not do that by itself.
                    </p>
                    <a
                      href={gate.actionUrl || settingsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block font-semibold underline"
                    >
                      {gate.actionLabel ||
                        "Grant organization access on GitHub"}
                    </a>
                  </div>
                </div>
              </div>
            ))}

          {!loading && catalog && catalog.repos.length > 0 && (
            <>
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter by owner or repo name"
                className="w-full rounded-lg border border-black/[0.12] bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
              <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                {groups.map(([owner, repos]) => (
                  <div key={owner}>
                    <div className="mb-1 text-[11px] font-semibold text-ink-muted">
                      {owner} ({repos.length})
                    </div>
                    <div className="space-y-1">
                      {repos.map((repo) => {
                        const checked = selectedSet.has(
                          repo.fullName.toLowerCase(),
                        );
                        const name =
                          repo.fullName.split("/")[1] || repo.fullName;
                        return (
                          <label
                            key={repo.fullName}
                            className="flex cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-surface-subtle"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(event) =>
                                onToggle(repo, event.target.checked)
                              }
                              className="mt-0.5 rounded border-black/[0.12]"
                            />
                            <span className="min-w-0">
                              <span className="flex items-center gap-1 text-xs font-medium text-ink">
                                {name}
                                {repo.private && (
                                  <Lock className="h-3 w-3 text-ink-muted" />
                                )}
                              </span>
                              {repo.description && (
                                <span className="block truncate text-[11px] text-ink-muted">
                                  {repo.description}
                                </span>
                              )}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {groups.length === 0 && (
                  <p className="text-[11px] text-ink-muted">
                    No repositories match that filter.
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
