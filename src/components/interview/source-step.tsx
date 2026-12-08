/**
 * @title Skill card source step
 * @notice Lets the creator pick GitHub repos, Drive files, Slack channels, Notion pages, and document attachments before the interview, or skip when the card is context only.
 */
"use client";

import { Loader2 } from "lucide-react";
import {
  DocumentAttachments,
  type AttachedDocument,
} from "@/components/connectors/document-attachments";
import {
  InterviewRepoPicker,
  type PickerRepo,
} from "@/components/interview/repo-picker";
import { ConnectionProviderKey } from "@/lib/types";

export type ListedSource = {
  id: string;
  label: string;
  target: string;
  hint?: string;
};

type SourceProvider = "google_drive" | "slack" | "notion";

const SECTIONS: Array<{
  provider: SourceProvider;
  title: string;
  empty: string;
  connectLabel: string;
}> = [
  {
    provider: "google_drive",
    title: "Google Drive",
    empty: "No Drive files are listed yet.",
    connectLabel: "Connect Google Drive",
  },
  {
    provider: "slack",
    title: "Slack",
    empty: "No Slack channels are listed yet.",
    connectLabel: "Connect Slack",
  },
  {
    provider: "notion",
    title: "Notion",
    empty: "No Notion pages are listed yet.",
    connectLabel: "Connect Notion",
  },
];

export function SourceStep({
  githubSelected,
  onToggleRepo,
  onClearGithub,
  attachedDocs,
  onAttachedDocsChange,
  resources,
  connected,
  selectedIds,
  onToggleResource,
  onConnect,
  loading,
  scanning,
  selectionCount,
  onScan,
  onSkip,
  failures,
}: {
  githubSelected: string[];
  onToggleRepo: (repo: PickerRepo, checked: boolean) => void;
  onClearGithub?: () => void;
  attachedDocs: AttachedDocument[];
  onAttachedDocsChange: (docs: AttachedDocument[]) => void;
  resources: Record<SourceProvider, ListedSource[]>;
  connected: Record<SourceProvider, boolean>;
  selectedIds: string[];
  onToggleResource: (
    provider: SourceProvider,
    resource: ListedSource,
    checked: boolean,
  ) => void;
  onConnect: (provider: ConnectionProviderKey) => void;
  loading: boolean;
  scanning: boolean;
  selectionCount: number;
  onScan: () => void;
  onSkip: () => void;
  failures: string[];
}) {
  const selected = new Set(selectedIds);
  const canScan = selectionCount > 0 || attachedDocs.length > 0;

  return (
    <div className="max-h-[640px] space-y-4 overflow-y-auto p-5">
      <div>
        <p className="text-sm font-semibold text-slate-900">
          What should this card read first?
        </p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Attach documents, and optionally pick repos, Drive files, channels, or
          pages. GitHub is optional — deselect every repo for a docs-only card.
          You can also skip sources and explain context yourself.
        </p>
        <p className="mt-1 text-[11px] text-slate-400">
          Up to 5 repos, 8 Drive files, 4 Slack channels, and 6 Notion pages are
          read from connectors.
        </p>
      </div>

      <DocumentAttachments
        docs={attachedDocs}
        onChange={onAttachedDocsChange}
        heading="Attach documents"
        hint="Best for outsider-facing PR cards: PDFs converted to text, briefs, FAQs, or policy notes."
      />

      <section className="overflow-hidden rounded-xl border border-slate-200">
        <InterviewRepoPicker
          selected={githubSelected}
          onToggle={onToggleRepo}
          onClearSelection={onClearGithub}
        />
      </section>

      {SECTIONS.map((section) => {
        const items = resources[section.provider];
        const isConnected = connected[section.provider];
        return (
          <section
            key={section.provider}
            className="rounded-xl border border-slate-200 p-3"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800">
                {section.title}
              </h3>
              {!isConnected && (
                <button
                  type="button"
                  onClick={() => onConnect(section.provider)}
                  className="text-[11px] font-semibold text-brand-700 hover:underline"
                >
                  {section.connectLabel}
                </button>
              )}
            </div>
            {!isConnected && (
              <p className="text-[11px] text-slate-500">
                Connect {section.title} to choose what this card should read.
              </p>
            )}
            {isConnected && loading && items.length === 0 && (
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading {section.title}...
              </p>
            )}
            {isConnected && !loading && items.length === 0 && (
              <p className="text-[11px] text-slate-500">{section.empty}</p>
            )}
            {items.length > 0 && (
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {items.map((item) => {
                  const key = `${section.provider}:${item.id}`;
                  return (
                    <label
                      key={key}
                      className="flex cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={(event) =>
                          onToggleResource(
                            section.provider,
                            item,
                            event.target.checked,
                          )
                        }
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium text-slate-800">
                          {item.label}
                        </span>
                        {item.hint && (
                          <span className="block truncate text-[11px] text-slate-400">
                            {item.hint}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {failures.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
          {failures.map((failure) => (
            <p key={failure}>{failure}</p>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onScan}
          disabled={scanning || !canScan}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          {scanning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {scanning
            ? "Reading what you picked..."
            : attachedDocs.length > 0 && selectionCount === 0
              ? `Use attachments and start (${attachedDocs.length})`
              : `Look at these and start the interview${
                  selectionCount + attachedDocs.length > 0
                    ? ` (${selectionCount + attachedDocs.length})`
                    : ""
                }`}
        </button>
        <button
          type="button"
          onClick={onSkip}
          disabled={scanning}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
        >
          This card is just context
        </button>
        {githubSelected.length > 0 && onClearGithub && (
          <button
            type="button"
            onClick={onClearGithub}
            disabled={scanning}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
          >
            Deselect GitHub
          </button>
        )}
      </div>
    </div>
  );
}
