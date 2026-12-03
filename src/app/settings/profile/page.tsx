/**
 * @title Personal Profile, Role, Tools & Context Settings Page
 * @notice Lets signed-in users update their role, responsibilities, preferred tools, and personal context anytime.
 */
"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  UserCheck,
  Wrench,
  FileText,
  CheckCircle2,
  Plus,
  Trash2,
  Sparkles,
  Loader2,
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
import { GitHubAutoRetriever } from "@/components/connectors/github-auto-retriever";
import { QuestionsAndDocsImporter } from "@/components/connectors/questions-and-docs-importer";
import {
  CardSkill,
  CardSystemPrompt,
  ConnectionProviderKey,
  PresetRoleCategory,
  PublicConnectionStatus,
  ReferenceDoc,
  ToolKey,
  UserToolPreference,
} from "@/lib/types";
import { profilePhaseReducer } from "@/lib/state/machines";

export default function ProfileSettingsPage() {
  const { status } = useSession();
  const router = useRouter();

  const [phase, dispatchPhase] = useReducer(profilePhaseReducer, {
    status: "loading",
  });
  const loading = phase.status === "loading";
  const saving = phase.status === "saving";
  const savedNotice = phase.status === "saved";
  const errorMsg = phase.status === "error" ? phase.message : null;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [roleChoice, setRoleChoice] = useState<PresetRoleCategory | "other">(
    "Engineering",
  );
  const [customRoleText, setCustomRoleText] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [whatIOwn, setWhatIOwn] = useState("");
  const [askMeAbout, setAskMeAbout] = useState<string[]>([]);
  const [customTopic, setCustomTopic] = useState("");

  const [preferredTools, setPreferredTools] = useState<UserToolPreference[]>(
    [],
  );
  const [customToolName, setCustomToolName] = useState("");

  const [contextDocs, setContextDocs] = useState<ReferenceDoc[]>([]);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");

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
    setOpenDrawerProvider("google_drive");
  }, []);

  const resolvedDepartment =
    roleChoice === "other" ? customRoleText.trim() || "Custom" : roleChoice;

  const activePreset = useMemo(
    () =>
      SIGNUP_ROLE_OPTIONS.find((opt) => opt.id === roleChoice) ||
      SIGNUP_ROLE_OPTIONS[SIGNUP_ROLE_OPTIONS.length - 1],
    [roleChoice],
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
          if (u) {
            setName(u.name || "");
            setEmail(u.email || "");
            setWorkEmail(u.workEmail || "");
            setJobTitle(u.role || "");
            setWhatIOwn(u.whatIOwn || "");
            setAskMeAbout(u.askMeAbout || []);
            setPreferredTools(u.preferredTools || []);
            setContextDocs(u.personalContextDocs || []);
            setPersonalSkills(u.personalSkills || []);
            setPersonalSystemPrompts(u.personalSystemPrompts || []);
            setConnectionsStatus(u.connectionsStatus || []);
            setPersonalMcpToken(u.personalMcpToken || "");

            const match = SIGNUP_ROLE_OPTIONS.find(
              (opt) =>
                opt.id !== "other" &&
                opt.id.toLowerCase() ===
                  String(u.department || "").toLowerCase(),
            );
            if (match && match.id !== "other") {
              setRoleChoice(match.id);
            } else if (u.department) {
              setRoleChoice("other");
              setCustomRoleText(u.department);
            }
          }
          dispatchPhase({ type: "loaded" });
        })
        .catch(() => dispatchPhase({ type: "loaded" }));
    }
  }, [status, router]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phase.status === "saving") return;
    dispatchPhase({ type: "save" });

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          workEmail: workEmail.trim(),
          department: resolvedDepartment,
          role: jobTitle.trim() || resolvedDepartment,
          whatIOwn: whatIOwn.trim(),
          askMeAbout,
          preferredTools,
          personalContextDocs: contextDocs,
          personalSkills,
          personalSystemPrompts,
          onboardingCompleted: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchPhase({
          type: "fail",
          message: data.error || "Failed to update profile.",
        });
      } else {
        dispatchPhase({ type: "succeed" });
        setTimeout(() => dispatchPhase({ type: "dismiss" }), 3000);
      }
    } catch {
      dispatchPhase({ type: "fail", message: "Failed to update profile." });
    }
  };

  const toggleTool = (toolKey: ToolKey) => {
    if (toolKey === "other") return;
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

  const addCustomTool = () => {
    if (!customToolName.trim()) return;
    setPreferredTools((prev) => [
      ...prev,
      {
        id: `tool-custom-${Date.now()}`,
        toolKey: "other",
        name: customToolName.trim(),
        resources: [],
        notes: "",
      },
    ]);
    setCustomToolName("");
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-72 animate-pulse rounded-3xl bg-slate-200" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="min-w-0">
          <span className="text-xs font-bold tracking-wider text-brand-600 uppercase">
            My Profile &amp; Context
          </span>
          <h1 className="mt-0.5 text-xl font-extrabold text-balance text-slate-900 sm:text-2xl">
            Role, Tools &amp; Background Context
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Keep your role details, workplace tools, and reference notes up to
            date. Card creation pre-fills from this profile.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            My cards
          </Link>
          <Link
            href="/cards/new?fromProfile=1"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-brand-700"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            New card from this profile
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {savedNotice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          Profile, tools, and context saved.
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-brand-600" />
            <h2 className="text-base font-bold text-slate-900">
              1. Role &amp; Responsibilities
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Sign-In Email
              </label>
              <input
                type="email"
                disabled
                value={email}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Work Contact Email{" "}
                <span className="font-normal text-slate-400">
                  (Optional if signed in via personal GitHub)
                </span>
              </label>
              <input
                type="email"
                value={workEmail}
                onChange={(e) => setWorkEmail(e.target.value)}
                placeholder={email || "name@company.com"}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Role in Organisation
              </label>
              <select
                value={roleChoice}
                onChange={(e) =>
                  setRoleChoice(e.target.value as PresetRoleCategory | "other")
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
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
                placeholder={activePreset.titlePlaceholder}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          {roleChoice === "other" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Custom Role / Function
              </label>
              <input
                type="text"
                required
                value={customRoleText}
                onChange={(e) => setCustomRoleText(e.target.value)}
                placeholder="e.g. Security & Risk, Data Science, Customer Success"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              What You Own &amp; Manage
            </label>
            <textarea
              rows={3}
              value={whatIOwn}
              onChange={(e) => setWhatIOwn(e.target.value)}
              placeholder="Systems, contracts, budgets, or processes you manage..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Topics Coworkers Come to You For
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {Array.from(
                new Set([...activePreset.responsibilityChips, ...askMeAbout]),
              ).map((chip) => {
                const selected = askMeAbout.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setAskMeAbout((prev) =>
                        prev.includes(chip)
                          ? prev.filter((c) => c !== chip)
                          : [...prev, chip],
                      )
                    }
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
            <div className="mt-2.5 flex max-w-md gap-2">
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Add another topic..."
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (
                    customTopic.trim() &&
                    !askMeAbout.includes(customTopic.trim())
                  ) {
                    setAskMeAbout((prev) => [...prev, customTopic.trim()]);
                    setCustomTopic("");
                  }
                }}
                className="shrink-0 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
              >
                + Add
              </button>
            </div>
          </div>
        </section>

        <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-brand-600" />
            <h2 className="text-base font-bold text-slate-900">
              2. Tools &amp; Sources You Use
            </h2>
          </div>

          <ConnectionsBar
            statuses={connectionsStatus}
            onOpenProvider={(prov) => setOpenDrawerProvider(prov)}
            importedSkillsCount={personalSkills.length}
            importedPromptsCount={personalSystemPrompts.length}
          />

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(TOOL_CONNECTOR_CATALOG) as ToolKey[])
              .filter((k) => k !== "other")
              .map((key) => {
                const item = TOOL_CONNECTOR_CATALOG[key];
                const active = preferredTools.some((t) => t.toolKey === key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleTool(key)}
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

          <div className="flex max-w-md flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={customToolName}
              onChange={(e) => setCustomToolName(e.target.value)}
              placeholder="Other custom tool (e.g. Figma, Snowflake)"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={addCustomTool}
              className="shrink-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              + Add custom tool
            </button>
          </div>

          {preferredTools.length > 0 && (
            <div className="space-y-3">
              {preferredTools.map((tool, idx) => {
                const meta = TOOL_CONNECTOR_CATALOG[tool.toolKey];
                return (
                  <div
                    key={tool.id}
                    className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {tool.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {meta.category}
                        </div>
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
                      <GitHubAutoRetriever
                        returnToPath="/settings/profile"
                        selectedRepos={tool.resources}
                        whatLivesHere={tool.notes}
                        domainContext={`${resolvedDepartment} | ${jobTitle} | ${whatIOwn}`}
                        onUpdateTool={(nextRepos, nextNotes) => {
                          setPreferredTools((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    resources: nextRepos,
                                    notes: nextNotes,
                                  }
                                : item,
                            ),
                          );
                        }}
                        onAutoPopulateProfileSections={(bundle) => {
                          setWhatIOwn((prev) =>
                            prev.trim() ? prev : bundle.roleOwnershipSummary,
                          );
                          setContextDocs((prev) => {
                            const filtered = prev.filter(
                              (d) =>
                                !d.title.startsWith("GitHub Repository Map"),
                            );
                            return [
                              {
                                id: `doc-gh-${Date.now()}`,
                                title: bundle.contextNoteTitle,
                                content: bundle.contextNoteMarkdown,
                                docType: "repo_summary",
                                addedAt: new Date().toISOString(),
                              },
                              ...filtered,
                            ];
                          });
                        }}
                      />
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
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
                                i === idx ? { ...item, resources: list } : item,
                              ),
                            );
                          }}
                          placeholder={meta.resourcePlaceholder}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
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
                          placeholder="Notes on what lives here"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-brand-600" />
              <h2 className="text-base font-bold text-slate-900">
                3. Saved Context Notes ({contextDocs.length})
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {getContextGuideForRole(resolvedDepartment).whyItMatters}
            </p>
          </div>

          <QuestionsAndDocsImporter
            onSelectQuestionPrompt={(title, starterContent) => {
              setNoteTitle(title);
              setNoteContent(starterContent);
            }}
          />

          <div className="space-y-2 rounded-2xl border border-slate-200 p-4">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note title"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Paste rules, policies, or reference context..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={!noteTitle.trim() || !noteContent.trim()}
              onClick={() => {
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
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Note
            </button>
          </div>

          {contextDocs.map((doc, i) => (
            <div
              key={doc.id || i}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <div className="truncate font-bold text-slate-900">{doc.title}</div>
                <div className="line-clamp-1 text-slate-500">{doc.content}</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setContextDocs((prev) => prev.filter((_, idx) => idx !== i))
                }
                className="shrink-0 text-rose-600 hover:text-rose-800"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </section>

        <div className="flex sm:justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50 sm:w-auto"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Profile Changes
          </button>
        </div>
      </form>

      <ConnectionDrawer
        openProvider={openDrawerProvider}
        onClose={() => setOpenDrawerProvider(null)}
        returnToPath="/settings/profile"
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
