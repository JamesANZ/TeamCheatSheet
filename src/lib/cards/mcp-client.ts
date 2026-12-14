/**
 * @title HTTPS MCP client for Skill Card chat
 * @notice Speaks streamable HTTP JSON-RPC to a public MCP server. Refuses private and local addresses.
 */
import { lookup } from "node:dns/promises";
import {
  McpConfigError,
  isPrivateIp,
  resolveMcpHttpRequest,
} from "@/lib/cards/mcp-config";
import type { CardMcpServer } from "@/lib/types";

export interface McpListedTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

interface RpcResponse {
  id?: number | string;
  result?: unknown;
  error?: { message?: string };
}

export interface McpHttpClientOptions {
  server: CardMcpServer;
  fetchImpl?: typeof fetch;
  lookupImpl?: (hostname: string) => Promise<string[]>;
  timeoutMs?: number;
}

const PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"];

async function defaultLookup(hostname: string): Promise<string[]> {
  if (isPrivateIp(hostname)) return [hostname];
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
}

function parseSse(text: string): unknown[] {
  const messages: unknown[] = [];
  for (const block of text.split(/\n\n/)) {
    const data = block
      .split(/\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data || data === "[DONE]") continue;
    try {
      messages.push(JSON.parse(data));
    } catch {
      // Ignore non-JSON event lines.
    }
  }
  return messages;
}

function pickRpc(messages: unknown[], id: number | null): RpcResponse {
  const rpc = messages.filter(
    (item): item is RpcResponse => Boolean(item) && typeof item === "object",
  );
  if (id === null) return rpc[rpc.length - 1] || {};
  return (
    rpc.find((item) => item.id === id) ||
    rpc.find((item) => item.result !== undefined || item.error) ||
    {}
  );
}

/**
 * @notice One MCP session for a single chat turn.
 */
export function createMcpHttpClient(options: McpHttpClientOptions) {
  const fetchImpl = options.fetchImpl || fetch;
  const lookupImpl = options.lookupImpl || defaultLookup;
  const timeoutMs = options.timeoutMs ?? 12000;
  let sessionId = "";
  let nextId = 1;
  let ready: Promise<void> | null = null;

  async function assertResolved(url: string): Promise<void> {
    const hostname = new URL(url).hostname;
    let addresses: string[] = [];
    try {
      addresses = await lookupImpl(hostname);
    } catch {
      throw new McpConfigError("Could not resolve the MCP server address.");
    }
    if (addresses.length === 0 || addresses.some((address) => isPrivateIp(address))) {
      throw new McpConfigError(
        "MCP server URL must be a public https address.",
      );
    }
  }

  async function rpc(
    method: string,
    params: unknown,
    notify = false,
  ): Promise<unknown> {
    const resolved = resolveMcpHttpRequest(options.server);
    await assertResolved(resolved.url);
    const id = notify ? null : nextId++;
    const body = notify
      ? { jsonrpc: "2.0", method, params }
      : { jsonrpc: "2.0", id, method, params };
    const headers: Record<string, string> = {
      ...resolved.headers,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL_VERSIONS[0],
      "user-agent": "TeamCheatSheet-SkillCard/1.0",
    };
    if (sessionId) headers["mcp-session-id"] = sessionId;

    let response: Response;
    try {
      response = await fetchImpl(resolved.url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new McpConfigError("Could not reach the MCP server.");
    }
    if (response.status >= 300 && response.status < 400) {
      throw new McpConfigError("MCP server redirects are not followed.");
    }
    if (!response.ok) {
      throw new McpConfigError(`MCP server returned HTTP ${response.status}.`);
    }
    const returnedSession = response.headers.get("mcp-session-id");
    if (returnedSession) sessionId = returnedSession;
    if (notify || response.status === 202) return null;

    const text = await response.text();
    if (text.length > 1_000_000) {
      throw new McpConfigError("MCP response is too large.");
    }
    let messages: unknown[] = [];
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("text/event-stream") || text.includes("\ndata:")) {
      messages = parseSse(text);
    } else if (text.trim()) {
      try {
        const parsed = JSON.parse(text) as unknown;
        messages = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        throw new McpConfigError("MCP server returned a response that was not JSON.");
      }
    }
    const message = pickRpc(messages, id);
    if (message.error) {
      throw new McpConfigError(
        message.error.message?.slice(0, 180) || "MCP server rejected the request.",
      );
    }
    return message.result ?? null;
  }

  async function ensureSession(): Promise<void> {
    if (!ready) {
      ready = (async () => {
        let lastError: unknown = null;
        for (const protocolVersion of PROTOCOL_VERSIONS) {
          try {
            await rpc("initialize", {
              protocolVersion,
              capabilities: {},
              clientInfo: { name: "teamcheatsheet", version: "0.1.0" },
            });
            lastError = null;
            break;
          } catch (error) {
            lastError = error;
          }
        }
        if (lastError) throw lastError;
        try {
          await rpc("notifications/initialized", {}, true);
        } catch {
          // Some servers accept initialize without the notification.
        }
      })();
    }
    await ready;
  }

  return {
    async listTools(): Promise<McpListedTool[]> {
      await ensureSession();
      const tools: McpListedTool[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 4; page++) {
        const result = (await rpc("tools/list", cursor ? { cursor } : {})) as {
          tools?: Array<{
            name?: string;
            description?: string;
            inputSchema?: Record<string, unknown>;
          }>;
          nextCursor?: string;
        } | null;
        for (const tool of result?.tools || []) {
          const name = (tool.name || "").trim();
          if (!name) continue;
          tools.push({
            name: name.slice(0, 80),
            description: (tool.description || "").slice(0, 500),
            inputSchema:
              tool.inputSchema && typeof tool.inputSchema === "object"
                ? tool.inputSchema
                : { type: "object", additionalProperties: true },
          });
          if (tools.length >= 24) return tools;
        }
        cursor = result?.nextCursor;
        if (!cursor) break;
      }
      return tools;
    },

    async callTool(name: string, args: unknown): Promise<string> {
      await ensureSession();
      const argumentsValue =
        args && typeof args === "object" ? args : {};
      const encoded = JSON.stringify(argumentsValue);
      if (encoded.length > 16000) {
        throw new McpConfigError("That tool input is too large.");
      }
      const result = (await rpc("tools/call", {
        name,
        arguments: argumentsValue,
      })) as {
        content?: Array<{ text?: string }>;
        isError?: boolean;
        structuredContent?: unknown;
      } | null;
      const parts = (result?.content || [])
        .map((item) => item.text || "")
        .filter(Boolean);
      const text =
        parts.join("\n") ||
        (result?.structuredContent
          ? JSON.stringify(result.structuredContent)
          : JSON.stringify(result ?? {}));
      const clipped = text.slice(0, 8000);
      if (result?.isError) return `Tool error: ${clipped}`;
      return clipped;
    },
  };
}
