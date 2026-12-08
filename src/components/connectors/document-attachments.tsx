/**
 * @title Document attachment picker
 * @notice Lets creators and chat guests attach text documents that ground answers.
 */
"use client";

import { FileUp, Plus, Trash2 } from "lucide-react";

export type AttachedDocument = {
  title: string;
  content: string;
  docType: "notes" | "policy" | "playbook" | "faq";
};

const ACCEPT =
  ".txt,.md,.markdown,.csv,.json,.html,.htm,.tsv,.xml,.log,.yaml,.yml";

async function readTextFile(file: File): Promise<string> {
  const text = await file.text();
  return text.slice(0, 12000);
}

export function DocumentAttachments({
  docs,
  onChange,
  heading = "Document attachments",
  hint = "Attach one or more text documents this card or chat should answer from.",
  compact = false,
}: {
  docs: AttachedDocument[];
  onChange: (next: AttachedDocument[]) => void;
  heading?: string;
  hint?: string;
  compact?: boolean;
}) {
  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: AttachedDocument[] = [];
    for (const file of Array.from(files)) {
      const content = await readTextFile(file);
      if (!content.trim()) continue;
      next.push({
        title: file.name,
        content,
        docType: "notes",
      });
    }
    if (next.length > 0) onChange([...docs, ...next]);
  };

  return (
    <section
      className={
        compact
          ? "space-y-2"
          : "rounded-xl border border-slate-200 bg-white p-3"
      }
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3
            className={`font-bold text-slate-800 ${compact ? "text-[11px]" : "text-xs"}`}
          >
            {heading}
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
            {hint}
          </p>
        </div>
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[11px] font-semibold text-brand-800 hover:bg-brand-100">
          <FileUp className="h-3.5 w-3.5" />
          Attach
          <input
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={async (event) => {
              await addFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </label>
      </div>

      {docs.length > 0 && (
        <div className="space-y-1.5">
          {docs.map((doc, index) => (
            <div
              key={`${doc.title}-${index}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
            >
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900">
                  {doc.title}
                </div>
                <div className="text-[10px] text-slate-500">
                  {doc.content.length.toLocaleString()} chars
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChange(docs.filter((_, itemIndex) => itemIndex !== index))
                }
                className="rounded p-1 text-rose-600 hover:bg-rose-50"
                aria-label={`Remove ${doc.title}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {!compact && (
        <p className="flex items-center gap-1 text-[10px] text-slate-400">
          <Plus className="h-3 w-3" />
          Supports {ACCEPT.replaceAll(".", "").replaceAll(",", ", ")}
        </p>
      )}
    </section>
  );
}
