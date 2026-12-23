/**
 * @title Skill Card workflow export
 * @notice Lets a card creator preview and download a draft spec-review workflow
 *         built from this card's context.
 */
"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Download, FileCode } from "lucide-react";
import {
  cardToSpecReviewWorkflow,
  cardWorkflowFilename,
  type WorkflowCardSource,
} from "@/lib/cards/export-workflow";

export function WorkflowExportPanel({
  card,
  compact = false,
}: {
  card: WorkflowCardSource;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const yaml = useMemo(() => cardToSpecReviewWorkflow(card), [card]);
  const filename = cardWorkflowFilename(card.title || "");

  const download = () => {
    const blob = new Blob([yaml], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(yaml);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section
      className={compact ? "space-y-3" : "float-card space-y-3 p-5 sm:p-6"}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-ink">Export workflow</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            Download a draft review workflow built from this card. It checks
            whether a spec is clear, to the point, and a fit for this team.
            Review the YAML before you use it.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.12] bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
        >
          <FileCode className="h-3.5 w-3.5" />
          {open ? "Hide preview" : "Export workflow"}
        </button>
      </div>

      {open && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={download}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download {filename}
            </button>
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.12] bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-sage-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Copy YAML"}
            </button>
          </div>
          <pre className="max-h-80 overflow-auto rounded-xl border border-black/[0.08] bg-surface-subtle p-3 text-[11px] leading-relaxed text-ink">
            {yaml}
          </pre>
        </div>
      )}
    </section>
  );
}
