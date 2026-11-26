/**
 * @title Zero-Friction AI Connect Widget (ChatGPT, Claude, Cursor, & Project .md)
 * @notice Gives users 1-click Cursor install, clean OAuth `/mcp` URLs for ChatGPT/Claude, `claude mcp add`, and a 3-second `.md` file fallback.
 */
"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Plug,
  Terminal,
} from "lucide-react";

export interface McpQuickConnectProps {
  cleanMcpUrl: string;
  mcpEndpointUrl: string;
  cursorDeepLinkUrl?: string;
  claudeCodeCommand?: string;
  portableInstructionsPack?: string;
  downloadFileName?: string;
  compact?: boolean;
}

type ClientTab = "chatgpt" | "claude" | "cursor" | "markdown";

export function McpQuickConnect({
  cleanMcpUrl,
  mcpEndpointUrl,
  cursorDeepLinkUrl,
  claudeCodeCommand,
  portableInstructionsPack,
  downloadFileName = "teamcheatsheet-skill-cards.md",
  compact = false,
}: McpQuickConnectProps) {
  const [tab, setTab] = useState<ClientTab>("chatgpt");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const computedCursorLink =
    cursorDeepLinkUrl ||
    (mcpEndpointUrl
      ? `cursor://anysphere.cursor-deeplink/mcp/install?name=TeamCheatSheet&config=${encodeURIComponent(
          btoa(JSON.stringify({ url: mcpEndpointUrl })),
        )}`
      : "");

  const computedClaudeCmd =
    claudeCodeCommand ||
    (mcpEndpointUrl
      ? `claude mcp add --transport http teamcheatsheet "${mcpEndpointUrl}"`
      : "");

  const copyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleDownloadMarkdown = () => {
    if (!portableInstructionsPack) return;
    const blob = new Blob([portableInstructionsPack], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = downloadFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={`rounded-xl border border-brand-200 bg-brand-50/40 ${
        compact ? "p-3.5" : "p-4"
      } text-xs`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-ink">
          <Plug className="h-3.5 w-3.5 text-brand-600" />
          <span>Add to your AI in one step</span>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg bg-surface/80 p-1 ring-1 ring-black/[0.06]">
          {(
            [
              { id: "chatgpt", label: "ChatGPT" },
              { id: "claude", label: "Claude" },
              { id: "cursor", label: "Cursor (1-Click)" },
              ...(portableInstructionsPack
                ? [{ id: "markdown", label: ".md File" }]
                : []),
            ] as Array<{ id: ClientTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                tab === item.id
                  ? "bg-ink text-white shadow-2xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "chatgpt" && (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <input
              readOnly
              value={cleanMcpUrl}
              className="min-w-0 flex-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 font-mono text-xs text-ink"
            />
            <button
              type="button"
              onClick={() => copyValue("chatgpt-oauth", cleanMcpUrl)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 font-semibold text-white hover:bg-brand-700"
            >
              {copiedKey === "chatgpt-oauth" ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "chatgpt-oauth" ? "Copied" : "Copy Clean URL"}
            </button>
          </div>

          <ol className="list-inside list-decimal space-y-1 text-[11px] leading-relaxed text-ink-secondary">
            <li>
              In ChatGPT: <strong>Settings → Connectors → Create</strong>, name
              it <strong>TeamCheatSheet</strong>, paste the URL above, and sign
              in (admins can add this once for the whole workspace).
            </li>
            <li>
              In your chat or Project, click <strong>+ / Sources</strong> and
              enable <strong>TeamCheatSheet</strong>.
            </li>
          </ol>

          <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => copyValue("chatgpt-direct", mcpEndpointUrl)}
              className="font-medium text-brand-700 hover:underline"
            >
              {copiedKey === "chatgpt-direct"
                ? "Copied No-Auth Token URL!"
                : "Using Auth: None? Copy direct token URL instead"}
            </button>

            {portableInstructionsPack && (
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-ink"
              >
                <Download className="h-3 w-3" />
                Or download .md for ChatGPT Project Sources
              </button>
            )}
          </div>
        </div>
      )}

      {tab === "claude" && (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <input
              readOnly
              value={cleanMcpUrl}
              className="min-w-0 flex-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 font-mono text-xs text-ink"
            />
            <button
              type="button"
              onClick={() => copyValue("claude-oauth", cleanMcpUrl)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 font-semibold text-white hover:bg-brand-700"
            >
              {copiedKey === "claude-oauth" ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "claude-oauth" ? "Copied" : "Copy Clean URL"}
            </button>
          </div>

          <p className="text-[11px] text-ink-secondary">
            <strong>Claude Web / Desktop:</strong>{" "}
            <strong>Settings → Integrations → Add custom integration</strong>,
            paste the URL above, and click Connect.
          </p>

          {computedClaudeCmd && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/[0.08] bg-surface px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <Terminal className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <code className="truncate font-mono text-[11px] text-ink">
                  {computedClaudeCmd}
                </code>
              </div>
              <button
                type="button"
                onClick={() => copyValue("claude-cli", computedClaudeCmd)}
                className="shrink-0 rounded-md bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-black/[0.06]"
              >
                {copiedKey === "claude-cli" ? "Copied!" : "Copy CLI"}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "cursor" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-black/[0.08] bg-surface p-3">
          <div className="space-y-0.5">
            <div className="font-semibold text-ink">
              One-Click Install in Cursor
            </div>
            <p className="text-[11px] text-ink-secondary">
              Opens Cursor and installs TeamCheatSheet directly with zero JSON
              editing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {computedCursorLink && (
              <a
                href={computedCursorLink}
                className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 font-semibold text-white hover:opacity-90"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Add to Cursor
              </a>
            )}
            <button
              type="button"
              onClick={() => copyValue("cursor-url", mcpEndpointUrl)}
              className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 font-medium text-ink hover:bg-surface-subtle"
            >
              {copiedKey === "cursor-url" ? (
                <Check className="h-3.5 w-3.5 text-brand-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "cursor-url" ? "Copied" : "Copy URL"}
            </button>
          </div>
        </div>
      )}

      {tab === "markdown" && portableInstructionsPack && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-black/[0.08] bg-surface p-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 font-semibold text-ink">
              <FileText className="h-3.5 w-3.5 text-brand-600" />
              Skip MCP completely — Drop into any Project
            </div>
            <p className="text-[11px] text-ink-secondary">
              Download a single <code>.md</code> file and drag it into{" "}
              <strong>ChatGPT Project → Sources</strong> or{" "}
              <strong>Claude Project Knowledge</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 font-semibold text-white hover:bg-brand-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download .md File
            </button>
            <button
              type="button"
              onClick={() => copyValue("md-pack", portableInstructionsPack)}
              className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 font-medium text-ink hover:bg-surface-subtle"
            >
              {copiedKey === "md-pack" ? (
                <Check className="h-3.5 w-3.5 text-brand-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "md-pack" ? "Copied" : "Copy Text"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
