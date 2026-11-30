/**
 * @title Contextual connector asks
 * @notice Asks only for the connectors implied by signup role and free text,
 * confirms the permissions, then reads the source and collects follow-up answers.
 */
"use client";

import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, Shield } from "lucide-react";
import { GitHubAutoRetriever } from "@/components/connectors/github-auto-retriever";
import {
  followUpsAfterSource,
  planConnectorsForSignup,
  RoleConnectorAsk,
} from "@/lib/catalog/role-connectors";
import { TOOL_CONNECTOR_CATALOG } from "@/lib/catalog/templates-and-tools";
import {
  ConnectionProviderKey,
  PublicConnectionStatus,
  ReferenceDoc,
  ToolKey,
  UserToolPreference,
} from "@/lib/types";

interface ContextualConnectorAsksProps {
  department: string;
  jobTitle: string;
  whatYouDo: string;
  connections: PublicConnectionStatus[];
  preferredTools: UserToolPreference[];
  returnToPath: string;
  githubAutoRetrieve?: boolean;
  githubReviewOrgAccess?: boolean;
  onPreferredToolsChange: (next: UserToolPreference[]) => void;
  onOpenProvider: (provider: ConnectionProviderKey) => void;
  onCaptureContext: (doc: Omit<ReferenceDoc, "id" | "addedAt">) => void;
}

function toolPreference(
  toolKey: ToolKey,
  resources: string[],
  notes: string,
): UserToolPreference {
  const meta = TOOL_CONNECTOR_CATALOG[toolKey];
  return {
    id: `tool-${toolKey}`,
    toolKey,
    name: meta.name,
    resources,
    notes,
  };
}

export function ContextualConnectorAsks({
  department,
  jobTitle,
  whatYouDo,
  connections,
  preferredTools,
  returnToPath,
  githubAutoRetrieve,
  githubReviewOrgAccess,
  onPreferredToolsChange,
  onOpenProvider,
  onCaptureContext,
}: ContextualConnectorAsksProps) {
  const asks = useMemo(
    () =>
      planConnectorsForSignup({
        department,
        jobTitle,
        whatYouDo,
      }),
    [department, jobTitle, whatYouDo],
  );

  const [permissionAsk, setPermissionAsk] = useState<RoleConnectorAsk | null>(
    null,
  );
  const [permissionAccepted, setPermissionAccepted] = useState(false);
  const [readingKey, setReadingKey] = useState<ToolKey | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [resourcesByTool, setResourcesByTool] = useState<
    Partial<Record<ToolKey, string[]>>
  >({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [manualResource, setManualResource] = useState<
    Partial<Record<ToolKey, string>>
  >({});

  const statusFor = (ask: RoleConnectorAsk) => {
    if (!ask.provider) return null;
    return connections.find((c) => c.provider === ask.provider) || null;
  };

  const rememberTool = (
    toolKey: ToolKey,
    resources: string[],
    notes: string,
  ) => {
    const nextPref = toolPreference(toolKey, resources, notes);
    const without = preferredTools.filter((t) => t.toolKey !== toolKey);
    onPreferredToolsChange([...without, nextPref]);
  };

  const confirmPermissions = (ask: RoleConnectorAsk) => {
    if (!permissionAccepted) return;
    setPermissionAsk(null);
    setPermissionAccepted(false);
    rememberTool(
      ask.toolKey,
      preferredTools.find((t) => t.toolKey === ask.toolKey)?.resources || [],
      ask.why,
    );

    if (ask.provider === "github") {
      const params = new URLSearchParams({
        returnTo: returnToPath,
        scopes: ask.oauthScopes.join(" "),
      });
      window.location.assign(
        `/api/connectors/github/oauth?${params.toString()}`,
      );
      return;
    }
    if (ask.provider === "google_drive") {
      const params = new URLSearchParams({ returnTo: returnToPath });
      window.location.assign(
        `/api/connectors/google/oauth?${params.toString()}`,
      );
      return;
    }
    if (ask.provider) {
      onOpenProvider(ask.provider);
    }
  };

  const readSource = async (ask: RoleConnectorAsk) => {
    if (!ask.provider || ask.provider === "github") return;
    setReadingKey(ask.toolKey);
    setReadError(null);
    try {
      const res = await fetch("/api/connectors/read-source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: ask.provider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReadError(data.error || "Could not read that source.");
        return;
      }
      const labels: string[] = Array.isArray(data.resources)
        ? data.resources
            .map((r: { label?: string }) => r.label || "")
            .filter(Boolean)
        : [];
      setResourcesByTool((prev) => ({ ...prev, [ask.toolKey]: labels }));
      rememberTool(ask.toolKey, labels, ask.why);
      if (data.summary) {
        onCaptureContext({
          title: `${TOOL_CONNECTOR_CATALOG[ask.toolKey].name} read`,
          content: String(data.summary),
          docType: ask.toolKey === "github" ? "repo_summary" : "notes",
        });
      }
    } catch {
      setReadError("Network error while reading the connected source.");
    } finally {
      setReadingKey(null);
    }
  };

  const saveAnswer = (ask: RoleConnectorAsk, question: string) => {
    const answer = (answers[question] || "").trim();
    if (!answer) return;
    onCaptureContext({
      title: question.slice(0, 120),
      content: answer,
      docType: "notes",
    });
    setAnswers((prev) => ({ ...prev, [question]: "" }));
    const existing =
      preferredTools.find((t) => t.toolKey === ask.toolKey)?.resources ||
      resourcesByTool[ask.toolKey] ||
      [];
    rememberTool(ask.toolKey, existing, answer);
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Connect the sources that match what you do
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {department || "Your role"}
          {whatYouDo.trim()
            ? ` — “${whatYouDo.trim().slice(0, 160)}”`
            : ""}{" "}
          decides which accounts we ask for. Each connect step lists the
          permissions before anything is granted. After a source is connected we
          read it and ask a few questions so the card is more than a raw dump.
        </p>
      </div>

      {asks.map((ask) => {
        const meta = TOOL_CONNECTOR_CATALOG[ask.toolKey];
        const status = statusFor(ask);
        const connected = Boolean(status?.connected);
        const resources =
          resourcesByTool[ask.toolKey] ||
          preferredTools.find((t) => t.toolKey === ask.toolKey)?.resources ||
          [];
        const questions =
          connected || resources.length > 0 || !ask.readsLive
            ? followUpsAfterSource({
                department,
                toolKey: ask.toolKey,
                whatYouDo,
                resources,
              })
            : [];

        return (
          <section
            key={ask.toolKey}
            className="space-y-3 rounded-2xl border border-slate-200 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    {meta.name}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      ask.requirement === "required"
                        ? "bg-brand-50 text-brand-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {ask.requirement}
                  </span>
                  {connected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" />
                      Connected
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {ask.why}
                </p>
              </div>

              {ask.readsLive && !connected && (
                <button
                  type="button"
                  onClick={() => {
                    setPermissionAsk(ask);
                    setPermissionAccepted(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Shield className="h-3.5 w-3.5" />
                  Review permissions
                </button>
              )}
              {ask.readsLive && connected && ask.provider !== "github" && (
                <button
                  type="button"
                  disabled={readingKey === ask.toolKey}
                  onClick={() => readSource(ask)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {readingKey === ask.toolKey ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" />
                  )}
                  Read from {meta.name}
                </button>
              )}
            </div>

            <ul className="space-y-1 text-[11px] text-slate-500">
              {ask.permissions.map((perm) => (
                <li key={perm.scope}>
                  <span className="font-semibold text-slate-700">
                    {perm.label}:
                  </span>{" "}
                  {perm.detail}
                </li>
              ))}
            </ul>

            {!ask.readsLive && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualResource[ask.toolKey] || ""}
                  onChange={(e) =>
                    setManualResource((prev) => ({
                      ...prev,
                      [ask.toolKey]: e.target.value,
                    }))
                  }
                  placeholder={meta.resourcePlaceholder}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const value = (manualResource[ask.toolKey] || "").trim();
                    if (!value) return;
                    const next = Array.from(new Set([...resources, value]));
                    setResourcesByTool((prev) => ({
                      ...prev,
                      [ask.toolKey]: next,
                    }));
                    rememberTool(ask.toolKey, next, ask.why);
                    setManualResource((prev) => ({
                      ...prev,
                      [ask.toolKey]: "",
                    }));
                  }}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  Add source
                </button>
              </div>
            )}

            {ask.toolKey === "github" && connected && (
              <GitHubAutoRetriever
                returnToPath={returnToPath}
                selectedRepos={resources}
                whatLivesHere={whatYouDo}
                domainContext={`${department} | ${jobTitle} | ${whatYouDo}`}
                autoRunOnMount={githubAutoRetrieve}
                reviewOrgAccessOnMount={githubReviewOrgAccess}
                onUpdateTool={(nextRepos, nextNotes) => {
                  setResourcesByTool((prev) => ({
                    ...prev,
                    github: nextRepos,
                  }));
                  rememberTool("github", nextRepos, nextNotes || ask.why);
                }}
                onAutoPopulateProfileSections={(bundle) => {
                  onCaptureContext({
                    title: bundle.contextNoteTitle,
                    content: bundle.contextNoteMarkdown,
                    docType: "repo_summary",
                  });
                }}
              />
            )}

            {questions.length > 0 && (connected || resources.length > 0) && (
              <div className="space-y-3 rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  Context from this source
                </div>
                {questions.map((question) => (
                  <div key={question} className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-800">
                      {question}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={answers[question] || ""}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [question]: e.target.value,
                          }))
                        }
                        placeholder="Your answer becomes a note on the card"
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => saveAnswer(ask, question)}
                        className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}

      {readError && (
        <p className="text-xs font-medium text-rose-700">{readError}</p>
      )}

      {permissionAsk && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Shield className="h-4 w-4 text-brand-600" />
              Permissions for{" "}
              {TOOL_CONNECTOR_CATALOG[permissionAsk.toolKey].name}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Nothing is granted until you confirm. The provider consent screen
              will match this list.
            </p>
            <ul className="mt-3 space-y-2">
              {permissionAsk.permissions.map((perm) => (
                <li
                  key={perm.scope}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <div className="font-semibold text-slate-900">
                    {perm.label}
                  </div>
                  <p className="mt-0.5 text-slate-600">{perm.detail}</p>
                </li>
              ))}
            </ul>
            <label className="mt-4 flex items-start gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={permissionAccepted}
                onChange={(e) => setPermissionAccepted(e.target.checked)}
                className="mt-0.5"
              />
              I want TeamCheatSheet to request only these permissions.
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPermissionAsk(null)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!permissionAccepted}
                onClick={() => confirmPermissions(permissionAsk)}
                className="rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                Connect {TOOL_CONNECTOR_CATALOG[permissionAsk.toolKey].name}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
