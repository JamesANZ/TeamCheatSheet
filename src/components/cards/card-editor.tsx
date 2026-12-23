/**
 * @title Skill Card editor
 * @notice Owner edits the text, attachments, rules, and concepts the card uses when someone asks it.
 */
"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { McpServerFields } from "@/components/cards/mcp-server-fields";
import { WorkflowExportPanel } from "@/components/cards/workflow-export-panel";
import {
  DocumentAttachments,
  type AttachedDocument,
} from "@/components/connectors/document-attachments";
import {
  snapshotFromCard,
  snapshotsEqual,
  versionChangeLines,
} from "@/lib/cards/version-snapshot";
import type {
  CapabilityCard,
  CardConcept,
  CardMcpServer,
  CardRule,
  ReferenceDoc,
} from "@/lib/types";

const fieldClass =
  "w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-sm text-ink";

function newId(prefix: string): string {
  const bytes = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  return `${prefix}-${bytes}`;
}

export function CardEditor({
  card,
  onCancel,
  onSaved,
}: {
  card: CapabilityCard;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(card.title);
  const [tagline, setTagline] = useState(card.tagline || "");
  const [summary, setSummary] = useState(card.summary || "");
  const [outOfScope, setOutOfScope] = useState(card.outOfScope || "");
  const [docs, setDocs] = useState<ReferenceDoc[]>(card.referenceDocs || []);
  const [mcpServers, setMcpServers] = useState<CardMcpServer[]>(
    (card.mcpServers || []).map((server) => ({
      ...server,
      headers: (server.headers || []).map((header) => ({ ...header })),
      env: (server.env || []).map((item) => ({ ...item })),
      args: [...(server.args || [])],
    })),
  );
  const [newDocs, setNewDocs] = useState<AttachedDocument[]>([]);
  const [rules, setRules] = useState<CardRule[]>(
    (card.rules || []).map((rule) => ({ ...rule })),
  );
  const [concepts, setConcepts] = useState<CardConcept[]>(
    (card.concepts || []).map((concept) => ({
      id: concept.id,
      name: concept.name,
      summary: concept.summary,
      details: concept.details,
      relatedConceptNames: concept.relatedConceptNames || [],
    })),
  );
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draftCard = (): CapabilityCard => {
    const referenceDocs: ReferenceDoc[] = [
      ...docs,
      ...newDocs.map((doc) => ({
        id: newId("doc"),
        title: doc.title,
        content: doc.content,
        docType: doc.docType,
        addedAt: new Date().toISOString(),
      })),
    ];
    return {
      ...card,
      title: title.trim(),
      tagline: tagline.trim(),
      summary: summary.trim(),
      outOfScope: outOfScope.trim(),
      rules: rules
        .filter((rule) => rule.title.trim() || rule.instruction.trim())
        .map((rule) => ({
          ...rule,
          title: rule.title.trim(),
          instruction: rule.instruction.trim(),
          conceptNames: rule.conceptNames || [],
        })),
      concepts: concepts
        .filter(
          (concept) =>
            concept.name.trim() ||
            concept.summary.trim() ||
            concept.details.trim(),
        )
        .map((concept) => ({
          id: concept.id,
          name: concept.name.trim(),
          summary: concept.summary.trim(),
          details: concept.details.trim(),
          relatedConceptNames: concept.relatedConceptNames || [],
        })),
      referenceDocs,
      mcpServers,
    };
  };

  const save = async () => {
    setError(null);
    const draft = draftCard();
    const before = snapshotFromCard(card);
    const after = snapshotFromCard(draft);
    if (snapshotsEqual(before, after)) {
      setError("Nothing changed, so this was not saved.");
      return;
    }
    const lines = versionChangeLines(after, before);
    const changeSummary =
      note.trim() || lines.join("; ").slice(0, 400) || "Edited the card.";

    setSaving(true);
    try {
      const res = await fetch(`/api/cards/${card.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          changeSummary,
          patch: {
            title: after.title,
            tagline: after.tagline,
            summary: after.summary,
            outOfScope: after.outOfScope,
            concepts: after.concepts,
            rules: after.rules,
            referenceDocs: after.referenceDocs,
            mcpServers: after.mcpServers || [],
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          typeof data.error === "string"
            ? data.error
            : "Could not save the card.",
        );
        return;
      }
      await onSaved();
    } catch {
      setError("Could not save the card.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="card-editor" className="float-card space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="text-sm font-bold text-ink">Edit card</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
          Changes here are what people get when they ask this card, including
          attached reference documents, rules, and concepts.
        </p>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-semibold text-ink">Title</span>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={fieldClass}
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-semibold text-ink">Tagline</span>
        <input
          value={tagline}
          onChange={(event) => setTagline(event.target.value)}
          className={fieldClass}
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-semibold text-ink">Summary</span>
        <textarea
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          rows={4}
          className={fieldClass}
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-semibold text-ink">Out of scope</span>
        <textarea
          value={outOfScope}
          onChange={(event) => setOutOfScope(event.target.value)}
          rows={3}
          className={fieldClass}
        />
      </label>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-ink">Attachments</h3>
        <p className="text-[11px] leading-relaxed text-ink-muted">
          These documents are included when someone asks the card.
        </p>
        {docs.length === 0 ? (
          <p className="text-xs text-ink-muted">No attachments yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {docs.map((doc) => (
              <li
                key={doc.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-black/[0.06] bg-surface-subtle px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-ink">
                    {doc.title}
                  </div>
                  <div className="text-[10px] text-ink-muted">
                    {doc.docType} ·{" "}
                    {(doc.content || "").length.toLocaleString()} characters
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDocs((current) =>
                      current.filter((item) => item.id !== doc.id),
                    )
                  }
                  className="rounded p-1 text-rose-600 hover:bg-rose-50"
                  aria-label={`Remove ${doc.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <DocumentAttachments
          docs={newDocs}
          onChange={setNewDocs}
          heading="Add attachments"
          hint="Drop a file to add it. Existing attachments stay until you remove them."
          compact
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink">Rules</h3>
          <button
            type="button"
            onClick={() =>
              setRules((current) => [
                ...current,
                {
                  id: newId("rule"),
                  title: "",
                  instruction: "",
                  conceptNames: [],
                },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-subtle"
          >
            <Plus className="h-3 w-3" />
            Add rule
          </button>
        </div>
        {rules.length === 0 && (
          <p className="text-xs text-ink-muted">No rules yet.</p>
        )}
        {rules.map((rule, index) => (
          <div
            key={rule.id || `rule-${index}`}
            className="space-y-2 rounded-xl border border-black/[0.06] p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <label className="block min-w-0 flex-1 space-y-1">
                <span className="text-[11px] font-semibold text-ink">
                  Title
                </span>
                <input
                  value={rule.title}
                  onChange={(event) =>
                    setRules((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, title: event.target.value }
                          : item,
                      ),
                    )
                  }
                  className={fieldClass}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setRules((current) =>
                    current.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
                className="mt-5 rounded p-1 text-rose-600 hover:bg-rose-50"
                aria-label={`Remove rule ${rule.title || index + 1}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink">
                Instruction
              </span>
              <textarea
                value={rule.instruction}
                onChange={(event) =>
                  setRules((current) =>
                    current.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, instruction: event.target.value }
                        : item,
                    ),
                  )
                }
                rows={3}
                className={fieldClass}
              />
            </label>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink">Concepts</h3>
          <button
            type="button"
            onClick={() =>
              setConcepts((current) => [
                ...current,
                {
                  id: newId("concept"),
                  name: "",
                  summary: "",
                  details: "",
                  relatedConceptNames: [],
                },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-subtle"
          >
            <Plus className="h-3 w-3" />
            Add concept
          </button>
        </div>
        {concepts.length === 0 && (
          <p className="text-xs text-ink-muted">No concepts yet.</p>
        )}
        {concepts.map((concept, index) => (
          <div
            key={concept.id || `concept-${index}`}
            className="space-y-2 rounded-xl border border-black/[0.06] p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <label className="block min-w-0 flex-1 space-y-1">
                <span className="text-[11px] font-semibold text-ink">Name</span>
                <input
                  value={concept.name}
                  onChange={(event) =>
                    setConcepts((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, name: event.target.value }
                          : item,
                      ),
                    )
                  }
                  className={fieldClass}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setConcepts((current) =>
                    current.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
                className="mt-5 rounded p-1 text-rose-600 hover:bg-rose-50"
                aria-label={`Remove concept ${concept.name || index + 1}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink">
                Summary
              </span>
              <textarea
                value={concept.summary}
                onChange={(event) =>
                  setConcepts((current) =>
                    current.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, summary: event.target.value }
                        : item,
                    ),
                  )
                }
                rows={2}
                className={fieldClass}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink">
                Details
              </span>
              <textarea
                value={concept.details}
                onChange={(event) =>
                  setConcepts((current) =>
                    current.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, details: event.target.value }
                        : item,
                    ),
                  )
                }
                rows={3}
                className={fieldClass}
              />
            </label>
            {(concept.relatedConceptNames || []).length > 0 && (
              <p className="text-[11px] text-ink-muted">
                Linked concepts: {concept.relatedConceptNames.join(", ")}
              </p>
            )}
          </div>
        ))}
      </div>

      <McpServerFields servers={mcpServers} onChange={setMcpServers} />

      <WorkflowExportPanel
        compact
        card={{
          ...card,
          title,
          tagline,
          summary,
          outOfScope,
          rules,
          concepts,
          referenceDocs: [
            ...docs,
            ...newDocs.map((doc) => ({
              id: doc.title,
              title: doc.title,
              content: doc.content,
              docType: doc.docType,
              addedAt: "",
            })),
          ],
          mcpServers,
        }}
      />

      <label className="block space-y-1">
        <span className="text-xs font-semibold text-ink">
          What changed (optional)
        </span>
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Short note for the history"
          className={fieldClass}
        />
      </label>

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save card"}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="rounded-full border border-black/[0.12] bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
