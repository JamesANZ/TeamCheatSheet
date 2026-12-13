/**
 * @title Skill Card MCP tools for chat
 * @notice Turns a card's HTTPS MCP servers into model tools and a prompt that tells the model to use them.
 */
import { jsonSchema, tool, type Tool } from "ai";
import { createMcpHttpClient } from "@/lib/cards/mcp-client";
import {
  chatCallableServers,
  redactSecrets,
} from "@/lib/cards/mcp-config";
import type { CardMcpServer, CapabilityCard } from "@/lib/types";

export interface McpToolCallRecord {
  serverName: string;
  toolName: string;
  ok: boolean;
  summary: string;
}

export interface PreparedMcpChat {
  tools: Record<string, Tool>;
  prompt: string;
  calls: McpToolCallRecord[];
}

interface LoadedTool {
  serverName: string;
  toolName: string;
  description: string;
}

function callableName(serverName: string, toolName: string, used: Set<string>): string {
  const slug = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 28);
  const base = `mcp_${slug(serverName) || "server"}_${slug(toolName) || "tool"}`.slice(0, 64);
  let name = base;
  let n = 2;
  while (used.has(name)) {
    name = `${base.slice(0, 58)}_${n++}`;
  }
  used.add(name);
  return name;
}

function schemaFor(input: Record<string, unknown>): Record<string, unknown> {
  if (input.type) return input;
  return { ...input, type: "object", additionalProperties: true };
}

/**
 * @notice Instructions appended when a card has MCP servers. Secret values are not included.
 */
export function mcpBehaviorPrompt(input: {
  servers: CardMcpServer[];
  loaded: LoadedTool[];
  failures: Array<{ serverName: string; message: string }>;
}): string {
  const http = input.servers.filter(
    (server) => server.enabled && server.transport === "http",
  );
  const local = input.servers.filter(
    (server) => server.enabled && server.transport === "stdio",
  );
  if (http.length === 0 && local.length === 0 && input.failures.length === 0) {
    return "";
  }
  const lines = [
    "",
    "=== LIVE MCP SERVERS ON THIS CARD ===",
    "The card owner already saved the environment variables. The person asking does not install the server and does not provide API keys or RPC URLs.",
    "When a tool in this request can answer, call it. Do that even when the card out-of-scope text says live lookups are unavailable. That boundary applies only when no attached tool can answer.",
    "Never print secret values, authorization headers, or URLs that contain credentials.",
    "After a tool result, answer in plain English and name the MCP server under Sources used.",
  ];
  if (input.loaded.length > 0) {
    lines.push("Tools available in this request:");
    for (const item of input.loaded) {
      lines.push(
        `- ${item.serverName} / ${item.toolName}: ${item.description || "Live lookup"}`,
      );
    }
  }
  for (const failure of input.failures) {
    lines.push(
      `Server "${failure.serverName}" could not be reached (${failure.message}). Say that the live lookup failed. Do not invent the live result.`,
    );
  }
  if (local.length > 0) {
    lines.push(
      `Local install servers are not called from this chat: ${local.map((server) => server.name).join(", ")}.`,
    );
  }
  return `\n${lines.join("\n")}`;
}

/**
 * @notice Connects enabled HTTPS MCP servers and returns tools for one chat turn.
 */
export async function prepareMcpChat(
  cards: CapabilityCard[],
): Promise<PreparedMcpChat> {
  const servers = cards.flatMap((card) => card.mcpServers || []).slice(0, 4);
  const calls: McpToolCallRecord[] = [];
  const tools: Record<string, Tool> = {};
  const loaded: LoadedTool[] = [];
  const failures: Array<{ serverName: string; message: string }> = [];
  const usedNames = new Set<string>();

  for (const server of chatCallableServers(servers)) {
    const client = createMcpHttpClient({ server });
    let listed: Awaited<ReturnType<typeof client.listTools>> = [];
    try {
      listed = await client.listTools();
    } catch (error) {
      failures.push({
        serverName: server.name,
        message:
          error instanceof Error
            ? redactSecrets(error.message, [server]).slice(0, 180)
            : "the server did not respond",
      });
      continue;
    }
    for (const listedTool of listed) {
      if (Object.keys(tools).length >= 24) break;
      const exposedName = callableName(server.name, listedTool.name, usedNames);
      const remoteName = listedTool.name;
      loaded.push({
        serverName: server.name,
        toolName: remoteName,
        description: listedTool.description,
      });
      tools[exposedName] = tool({
        description: `[${server.name}] ${listedTool.description || remoteName}`.slice(0, 600),
        inputSchema: jsonSchema(schemaFor(listedTool.inputSchema) as never, {
          validate: (value) => ({ success: true as const, value }),
        }),
        strict: false,
        execute: async (input) => {
          try {
            const raw = await client.callTool(remoteName, input);
            const summary = redactSecrets(raw, [server]).slice(0, 2000);
            calls.push({
              serverName: server.name,
              toolName: remoteName,
              ok: !summary.startsWith("Tool error:"),
              summary,
            });
            return summary;
          } catch (error) {
            const summary = redactSecrets(
              error instanceof Error ? error.message : "The tool failed.",
              [server],
            ).slice(0, 500);
            calls.push({
              serverName: server.name,
              toolName: remoteName,
              ok: false,
              summary,
            });
            return `Tool error: ${summary}`;
          }
        },
      });
    }
  }

  return {
    tools,
    calls,
    prompt: mcpBehaviorPrompt({ servers, loaded, failures }),
  };
}
