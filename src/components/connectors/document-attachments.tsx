/**
 * @title Document attachment picker
 * @notice Lets creators and chat guests attach almost any document via click or drag-and-drop; text is extracted server-side.
 */
"use client";

import { useCallback, useRef, useState } from "react";
import { FileUp, Loader2, Plus, Trash2 } from "lucide-react";

export type AttachedDocument = {
  title: string;
  content: string;
  docType: "notes" | "policy" | "playbook" | "faq";
};

async function extractOneFile(
  file: File,
): Promise<{ doc?: AttachedDocument; error?: string }> {
  const body = new FormData();
  body.append("file", file, file.name);
  try {
    const res = await fetch("/api/attachments/extract", {
      method: "POST",
      body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        error:
          typeof data.error === "string"
            ? data.error
            : `Could not read ${file.name}.`,
      };
    }
    if (!data.content || !String(data.content).trim()) {
      return { error: `${file.name} had no readable content.` };
    }
    return {
      doc: {
        title: String(data.title || file.name),
        content: String(data.content),
        docType: "notes",
      },
    };
  } catch {
    return { error: `Network error while reading ${file.name}.` };
  }
}

export async function filesToAttachedDocuments(
  files: FileList | File[] | null,
): Promise<{ docs: AttachedDocument[]; errors: string[] }> {
  if (!files) return { docs: [], errors: [] };
  const list = Array.from(files);
  const docs: AttachedDocument[] = [];
  const errors: string[] = [];

  for (const file of list) {
    const result = await extractOneFile(file);
    if (result.doc) docs.push(result.doc);
    if (result.error) errors.push(result.error);
  }

  return { docs, errors };
}

export function DocumentAttachments({
  docs,
  onChange,
  heading = "Document attachments",
  hint = "Drop almost any file — PDF, Word, Excel, PowerPoint, images, text, and more.",
  compact = false,
}: {
  docs: AttachedDocument[];
  onChange: (next: AttachedDocument[]) => void;
  heading?: string;
  hint?: string;
  compact?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dragDepth = useRef(0);

  const addFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files || files.length === 0) return;
      setBusy(true);
      setErrorMsg(null);
      try {
        const { docs: next, errors } = await filesToAttachedDocuments(files);
        if (next.length > 0) onChange([...docs, ...next]);
        if (errors.length > 0) setErrorMsg(errors.join(" "));
      } finally {
        setBusy(false);
      }
    },
    [docs, onChange],
  );

  return (
    <section
      onDragEnter={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={async (event) => {
        event.preventDefault();
        event.stopPropagation();
        dragDepth.current = 0;
        setDragging(false);
        await addFiles(event.dataTransfer.files);
      }}
      className={
        compact
          ? `space-y-2 rounded-xl border border-dashed p-2.5 transition ${
              dragging
                ? "border-brand-500 bg-brand-50"
                : "border-slate-200 bg-white"
            }`
          : `rounded-xl border border-dashed p-3 transition ${
              dragging
                ? "border-brand-500 bg-brand-50"
                : "border-slate-200 bg-white"
            }`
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
            {busy
              ? "Extracting text from your files..."
              : dragging
                ? "Drop files to attach them."
                : hint}
          </p>
        </div>
        <label
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[11px] font-semibold text-brand-800 hover:bg-brand-100 ${
            busy ? "pointer-events-none opacity-60" : ""
          }`}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileUp className="h-3.5 w-3.5" />
          )}
          {busy ? "Reading..." : "Attach"}
          <input
            type="file"
            multiple
            accept="*/*"
            disabled={busy}
            className="hidden"
            onChange={async (event) => {
              await addFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </label>
      </div>

      {errorMsg && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-950">
          {errorMsg}
        </p>
      )}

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

      <p className="flex min-w-0 items-start gap-1 text-[10px] leading-relaxed text-slate-400">
        <Plus className="mt-0.5 h-3 w-3 shrink-0" />
        <span className="min-w-0 break-words">
        {dragging
          ? "Release to attach"
          : "PDF, Word, Excel, PowerPoint, images, Markdown, TXT, CSV, JSON… up to 12MB each"}
        </span>
      </p>
    </section>
  );
}
