/**
 * @title MCP servers on a Skill Card
 * @notice Owner edits HTTPS servers the chat can call, and the environment visitors use without setup.
 */
"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { cursorMcpInstallConfig } from "@/lib/cards/mcp-config";
import type {
  CardMcpEnvInject,
  CardMcpEnvVar,
  CardMcpHeader,
  CardMcpServer,
} from "@/lib/types";

const fieldClass =
  "w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-sm text-ink";

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

function emptyEnv(): CardMcpEnvVar {
  return {
    id: newId("env"),
    key: "",
    value: "",
    secret: true,
    inject: "placeholder",
  };
}

function emptyHeader(): CardMcpHeader {
  return { id: newId("hdr"), name: "", value: "", secret: false };
}

function emptyServer(): CardMcpServer {
  return {
    id: newId("mcp"),
    name: "",
    transport: "http",
    url: "https://",
    headers: [],
    env: [],
    enabled: true,
  };
}

const INJECT_OPTIONS: Array<{ id: CardMcpEnvInject; label: string }> = [
  { id: "placeholder", label: "Only {{KEY}} in the URL or headers" },
  { id: "header", label: "Send as an HTTP header" },
  { id: "query", label: "Send as a query parameter" },
  { id: "bearer", label: "Send as a bearer token" },
];

export function McpServerFields({
  servers,
  onChange,
}: {
  servers: CardMcpServer[];
  onChange: (next: CardMcpServer[]) => void;
}) {
  const [copied, setCopied] = useState(false);
  const update = (id: string, patch: Partial<CardMcpServer>) => {
    onChange(servers.map((server) => (server.id === id ? { ...server, ...patch } : server)));
  };

  const copyInstall = async () => {
    const text = cursorMcpInstallConfig(servers);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-xs font-semibold text-ink">MCP servers</h3>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
          Skill chat calls an HTTPS MCP server with the environment saved here,
          so someone opening the card does not add API keys or RPC URLs. A
          local command is included in the install config for Cursor and Claude.
          Mark keys as secret. They stay on the server and are hidden from
          people who only have the share link.
        </p>
      </div>

      {servers.map((server, index) => (
        <div
          key={server.id}
          className="space-y-3 rounded-xl border border-black/[0.08] bg-surface-subtle/40 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-ink-secondary">
              Server {index + 1}
            </span>
            <button
              type="button"
              onClick={() => onChange(servers.filter((item) => item.id !== server.id))}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
            >
              <Trash2 className="h-3 w-3" />
              Remove
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-ink">Name</span>
            <input
              value={server.name}
              onChange={(event) => update(server.id, { name: event.target.value })}
              placeholder="EVM MCP"
              className={fieldClass}
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink">How it runs</span>
              <select
                value={server.transport}
                onChange={(event) =>
                  update(server.id, {
                    transport: event.target.value === "stdio" ? "stdio" : "http",
                  })
                }
                className={fieldClass}
              >
                <option value="http">HTTPS server, called from skill chat</option>
                <option value="stdio">Local command, install config only</option>
              </select>
            </label>
            <label className="flex items-end gap-2 pb-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={server.enabled}
                onChange={(event) => update(server.id, { enabled: event.target.checked })}
              />
              Enabled for people using this card
            </label>
          </div>

          {server.transport === "http" ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink">
                Streamable HTTP URL
              </span>
              <input
                value={server.url || ""}
                onChange={(event) => update(server.id, { url: event.target.value })}
                placeholder="https://mcp.example.com/mcp?key={{API_KEY}}"
                className={fieldClass}
                spellCheck={false}
              />
            </label>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-ink">Command</span>
                <input
                  value={server.command || ""}
                  onChange={(event) => update(server.id, { command: event.target.value })}
                  placeholder="npx"
                  className={fieldClass}
                  spellCheck={false}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-ink">
                  Arguments, one per line
                </span>
                <textarea
                  value={(server.args || []).join("\n")}
                  onChange={(event) =>
                    update(server.id, {
                      args: event.target.value.split("\n"),
                    })
                  }
                  rows={3}
                  placeholder={"-y\nevm-mcp"}
                  className={fieldClass}
                  spellCheck={false}
                />
              </label>
            </>
          )}

          {server.transport === "http" && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-ink">Headers</div>
              {(server.headers || []).map((header) => (
                <div key={header.id} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto_auto]">
                  <input
                    value={header.name}
                    onChange={(event) =>
                      update(server.id, {
                        headers: (server.headers || []).map((item) =>
                          item.id === header.id ? { ...item, name: event.target.value } : item,
                        ),
                      })
                    }
                    placeholder="Authorization"
                    className={fieldClass}
                    aria-label="Header name"
                  />
                  <input
                    value={header.value}
                    onChange={(event) =>
                      update(server.id, {
                        headers: (server.headers || []).map((item) =>
                          item.id === header.id ? { ...item, value: event.target.value } : item,
                        ),
                      })
                    }
                    placeholder="Bearer {{API_KEY}}"
                    className={fieldClass}
                    aria-label="Header value"
                    spellCheck={false}
                  />
                  <label className="flex items-center gap-1 text-[11px] text-ink">
                    <input
                      type="checkbox"
                      checked={header.secret}
                      onChange={(event) =>
                        update(server.id, {
                          headers: (server.headers || []).map((item) =>
                            item.id === header.id
                              ? { ...item, secret: event.target.checked }
                              : item,
                          ),
                        })
                      }
                    />
                    Secret
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      update(server.id, {
                        headers: (server.headers || []).filter((item) => item.id !== header.id),
                      })
                    }
                    className="text-[11px] font-semibold text-rose-700"
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  update(server.id, { headers: [...(server.headers || []), emptyHeader()] })
                }
                className="text-[11px] font-semibold text-brand-700 hover:underline"
              >
                Add header
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-ink">Environment</div>
            {server.env.map((variable) => (
              <div key={variable.id} className="space-y-2 rounded-lg bg-surface p-2 ring-1 ring-black/[0.06]">
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={variable.key}
                    onChange={(event) =>
                      update(server.id, {
                        env: server.env.map((item) =>
                          item.id === variable.id ? { ...item, key: event.target.value } : item,
                        ),
                      })
                    }
                    placeholder="API_KEY"
                    className={fieldClass}
                    aria-label="Environment variable name"
                    spellCheck={false}
                  />
                  <input
                    type={variable.secret ? "password" : "text"}
                    value={variable.value}
                    onChange={(event) =>
                      update(server.id, {
                        env: server.env.map((item) =>
                          item.id === variable.id ? { ...item, value: event.target.value } : item,
                        ),
                      })
                    }
                    placeholder="Value saved for everyone using this card"
                    className={fieldClass}
                    aria-label="Environment variable value"
                    spellCheck={false}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={variable.inject}
                    onChange={(event) =>
                      update(server.id, {
                        env: server.env.map((item) =>
                          item.id === variable.id
                            ? { ...item, inject: event.target.value as CardMcpEnvInject }
                            : item,
                        ),
                      })
                    }
                    className="rounded-lg border border-black/[0.12] bg-surface px-2 py-1 text-[11px] text-ink"
                    aria-label="How this variable is sent"
                  >
                    {INJECT_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1 text-[11px] text-ink">
                    <input
                      type="checkbox"
                      checked={variable.secret}
                      onChange={(event) =>
                        update(server.id, {
                          env: server.env.map((item) =>
                            item.id === variable.id
                              ? { ...item, secret: event.target.checked }
                              : item,
                          ),
                        })
                      }
                    />
                    Secret
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      update(server.id, {
                        env: server.env.filter((item) => item.id !== variable.id),
                      })
                    }
                    className="text-[11px] font-semibold text-rose-700"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => update(server.id, { env: [...server.env, emptyEnv()] })}
              className="text-[11px] font-semibold text-brand-700 hover:underline"
            >
              Add environment variable
            </button>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onChange([...servers, emptyServer()])}
          className="inline-flex items-center gap-1 rounded-full border border-black/[0.12] px-3 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-subtle"
        >
          <Plus className="h-3 w-3" />
          Add MCP server
        </button>
        {servers.length > 0 && (
          <button
            type="button"
            onClick={() => void copyInstall()}
            className="rounded-full border border-black/[0.12] px-3 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-subtle"
          >
            {copied ? "Copied install config" : "Copy Cursor install config"}
          </button>
        )}
      </div>
      {servers.length > 0 && (
        <p className="text-[11px] leading-relaxed text-ink-muted">
          The install config includes secret values. Share that file only with
          people who should hold the keys. Anyone with the card link can ask
          in chat without them.
        </p>
      )}
    </div>
  );
}

export function McpServerSummary({ servers }: { servers: CardMcpServer[] }) {
  if (servers.length === 0) return null;
  return (
    <section className="float-card space-y-3 p-5">
      <div>
        <h2 className="text-xs font-semibold text-ink">Live MCP</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
          Ask this card to run live lookups. The environment is already saved,
          so you do not add API keys or RPC URLs.
        </p>
      </div>
      <ul className="space-y-2">
        {servers.map((server) => {
          let host = "";
          try {
            if (server.url) {
              host = new URL(server.url.replace(/\{\{[^}]+\}\}/g, "placeholder")).host;
            }
          } catch {
            host = "";
          }
          const keys = server.env.map((item) => item.key).filter(Boolean);
          return (
            <li
              key={server.id}
              className="rounded-xl bg-surface-subtle/60 p-3 text-xs ring-1 ring-black/[0.06]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">
                  {server.name || "MCP server"}
                </span>
                <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink-secondary">
                  {server.enabled
                    ? server.transport === "http"
                      ? "Called from chat"
                      : "Install config"
                    : "Off"}
                </span>
              </div>
              <p className="mt-1 text-ink-secondary">
                {server.transport === "http"
                  ? host || "HTTPS server"
                  : server.command || "Local command"}
                {keys.length > 0 ? ` · ${keys.join(", ")}` : ""}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
