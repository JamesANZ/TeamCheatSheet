/**
 * @title Skill Card MCP configuration
 * @notice Validates servers and environment variables, fills them into calls, and strips secrets from public views.
 */
import type {
  CardMcpEnvInject,
  CardMcpEnvVar,
  CardMcpHeader,
  CardMcpServer,
  CapabilityCard,
} from "@/lib/types";

const MAX_SERVERS = 4;
const MAX_ENV = 24;
const MAX_HEADERS = 12;
const MAX_ARGS = 20;
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,64}$/;
const PLACEHOLDER = /\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g;
const INJECT: CardMcpEnvInject[] = ["placeholder", "header", "query", "bearer"];

export class McpConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "McpConfigError";
  }
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function cleanId(value: unknown, prefix: string): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (/^[A-Za-z0-9_-]{4,80}$/.test(raw)) return raw;
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * @notice True for loopback, link-local, private, and metadata addresses.
 */
export function isPrivateIp(ip: string): boolean {
  const value = ip.trim().toLowerCase();
  if (!value) return true;
  if (value.includes(":")) {
    const mapped = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return isPrivateIp(mapped[1]);
    if (value === "::1" || value === "::") return true;
    const head = value.split(":").filter(Boolean)[0] || "";
    if (head.startsWith("fc") || head.startsWith("fd")) return true;
    if (head.startsWith("fe8") || head.startsWith("fe9") || head.startsWith("fea") || head.startsWith("feb")) {
      return true;
    }
    if (value.startsWith("ff")) return true;
    return false;
  }
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return false;
  const parts = value.split(".").map((part) => Number(part));
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

/**
 * @notice Hostnames the skill chat must not call, before DNS resolution.
 */
export function isBlockedHostname(hostname: string): boolean {
  const host = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }
  return isPrivateIp(host);
}

/**
 * @notice Accepts a public https URL. `{{ENV_KEY}}` placeholders are allowed in the path and query.
 */
export function assertPublicMcpUrl(raw: string): void {
  const probe = raw.replace(PLACEHOLDER, "placeholder");
  let url: URL;
  try {
    url = new URL(probe);
  } catch {
    throw new McpConfigError("MCP server URL must be a valid https address.");
  }
  if (url.protocol !== "https:") {
    throw new McpConfigError("MCP server URL must use https.");
  }
  if (url.username || url.password) {
    throw new McpConfigError(
      "MCP server URL must not include a username or password. Save secrets as environment variables.",
    );
  }
  if (isBlockedHostname(url.hostname)) {
    throw new McpConfigError(
      "MCP server URL must be a public https address.",
    );
  }
}

function normalizeInject(value: unknown): CardMcpEnvInject {
  return INJECT.includes(value as CardMcpEnvInject)
    ? (value as CardMcpEnvInject)
    : "placeholder";
}

function normalizeEnv(
  value: unknown,
  serverName: string,
): CardMcpEnvVar[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new McpConfigError(
      `MCP server "${serverName}" environment must be a list.`,
    );
  }
  const seen = new Set<string>();
  const env: CardMcpEnvVar[] = [];
  for (const item of value.slice(0, MAX_ENV)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const key = clip(raw.key, 64);
    if (!key) continue;
    if (!ENV_KEY.test(key)) {
      throw new McpConfigError(
        `MCP environment name "${key}" on "${serverName}" must use letters, numbers, and underscores.`,
      );
    }
    if (seen.has(key)) {
      throw new McpConfigError(
        `MCP server "${serverName}" has two values named ${key}.`,
      );
    }
    seen.add(key);
    env.push({
      id: cleanId(raw.id, "env"),
      key,
      value: clip(raw.value, 4000),
      secret: raw.secret !== false,
      inject: normalizeInject(raw.inject),
      description: clip(raw.description, 200) || undefined,
    });
  }
  return env;
}

function normalizeHeaders(
  value: unknown,
  serverName: string,
): CardMcpHeader[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new McpConfigError(
      `MCP server "${serverName}" headers must be a list.`,
    );
  }
  const headers: CardMcpHeader[] = [];
  for (const item of value.slice(0, MAX_HEADERS)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const name = clip(raw.name, 64);
    const headerValue = clip(raw.value, 4000);
    if (!name && !headerValue) continue;
    if (!HEADER_NAME.test(name)) {
      throw new McpConfigError(
        `MCP header "${name}" on "${serverName}" is not a valid header name.`,
      );
    }
    headers.push({
      id: cleanId(raw.id, "hdr"),
      name,
      value: headerValue.replace(/[\r\n]/g, ""),
      secret: Boolean(raw.secret),
    });
  }
  return headers;
}

function normalizeArgs(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_ARGS)
    .map((item) => clip(item, 500))
    .filter(Boolean);
}

/**
 * @notice Checks and stores MCP servers from a card edit. Throws McpConfigError on bad input.
 */
export function normalizeMcpServers(value: unknown): CardMcpServer[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new McpConfigError("MCP servers must be a list.");
  }
  const servers: CardMcpServer[] = [];
  for (const item of value.slice(0, MAX_SERVERS)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const name = clip(raw.name, 80) || "MCP server";
    const transport = raw.transport === "stdio" ? "stdio" : "http";
    const env = normalizeEnv(raw.env, name);
    const headers = normalizeHeaders(raw.headers, name);
    if (transport === "http") {
      const url = clip(raw.url, 2000);
      if (!url) {
        throw new McpConfigError(`MCP server "${name}" needs an https URL.`);
      }
      assertPublicMcpUrl(url);
      servers.push({
        id: cleanId(raw.id, "mcp"),
        name,
        transport,
        url,
        headers,
        env,
        enabled: raw.enabled !== false,
      });
      continue;
    }
    const command = clip(raw.command, 200);
    if (!command || /[\r\n;&|`$<>]/.test(command)) {
      throw new McpConfigError(
        `MCP server "${name}" needs a local command without shell operators.`,
      );
    }
    servers.push({
      id: cleanId(raw.id, "mcp"),
      name,
      transport,
      command,
      args: normalizeArgs(raw.args),
      env,
      enabled: raw.enabled !== false,
    });
  }
  return servers;
}

export interface ResolvedMcpHttpRequest {
  url: string;
  headers: Record<string, string>;
}

function replacePlaceholders(
  input: string,
  env: Map<string, string>,
  missing: Set<string>,
): string {
  return input.replace(PLACEHOLDER, (whole, key: string) => {
    const value = env.get(key);
    if (!value) {
      missing.add(key);
      return whole;
    }
    return value;
  });
}

/**
 * @notice Builds the URL and headers for one HTTPS MCP call. Secret values are included here and nowhere else.
 */
export function resolveMcpHttpRequest(
  server: CardMcpServer,
): ResolvedMcpHttpRequest {
  if (server.transport !== "http" || !server.url) {
    throw new McpConfigError(
      `MCP server "${server.name}" is not an https server.`,
    );
  }
  const env = new Map(server.env.map((item) => [item.key, item.value]));
  const missing = new Set<string>();
  let url = replacePlaceholders(server.url, env, missing);
  const headers: Record<string, string> = {};
  for (const header of server.headers || []) {
    if (!header.name.trim()) continue;
    headers[header.name.trim()] = replacePlaceholders(
      header.value,
      env,
      missing,
    ).replace(/[\r\n]/g, "");
  }
  for (const variable of server.env) {
    if (!variable.value) continue;
    if (variable.inject === "header") {
      headers[variable.key] = variable.value.replace(/[\r\n]/g, "");
    } else if (variable.inject === "bearer") {
      const token = variable.value.replace(/^Bearer\s+/i, "").replace(/[\r\n]/g, "");
      headers.Authorization = `Bearer ${token}`;
    } else if (variable.inject === "query") {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        throw new McpConfigError(
          `MCP server "${server.name}" URL must be a valid https address before query values are added.`,
        );
      }
      parsed.searchParams.set(variable.key, variable.value);
      url = parsed.toString();
    }
  }
  if (missing.size > 0) {
    throw new McpConfigError(
      `MCP server "${server.name}" is missing ${Array.from(missing).join(", ")}.`,
    );
  }
  if (url.includes("{{") || Object.values(headers).some((value) => value.includes("{{"))) {
    throw new McpConfigError(
      `MCP server "${server.name}" still has an unset placeholder.`,
    );
  }
  assertPublicMcpUrl(url);
  return { url, headers };
}

function scrubSecrets(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret.length < 4) continue;
    out = out.split(secret).join("[redacted]");
  }
  return out;
}

/**
 * @notice Removes secret values from a card payload. Non-secret values stay so the page can show chain ids and similar settings.
 */
export function redactCardMcpServers(
  servers: CardMcpServer[] | undefined,
): CardMcpServer[] {
  return (servers || []).map((server) => {
    const secrets = [
      ...(server.env || []).filter((item) => item.secret).map((item) => item.value),
      ...(server.headers || [])
        .filter((item) => item.secret)
        .map((item) => item.value),
    ].filter((value) => value.length >= 4);
    return {
      ...server,
      url: server.url ? scrubSecrets(server.url, secrets) : undefined,
      args: (server.args || []).map((arg) => scrubSecrets(arg, secrets)),
      headers: (server.headers || []).map((header) => ({
        ...header,
        value: header.secret ? "" : scrubSecrets(header.value, secrets),
      })),
      env: (server.env || []).map((item) => ({
        ...item,
        value: item.secret ? "" : item.value,
      })),
    };
  });
}

export function withoutMcpSecrets(card: CapabilityCard): CapabilityCard {
  return {
    ...card,
    mcpServers: redactCardMcpServers(card.mcpServers),
  };
}

/**
 * @notice Replaces known secret values in tool output before it reaches the model or the audit log.
 */
export function redactSecrets(text: string, servers: CardMcpServer[]): string {
  const secrets = servers.flatMap((server) => [
    ...(server.env || []).filter((item) => item.secret).map((item) => item.value),
    ...(server.headers || [])
      .filter((item) => item.secret)
      .map((item) => item.value),
  ]);
  return scrubSecrets(text, secrets);
}

export function mcpEndpointHost(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url.replace(PLACEHOLDER, "placeholder")).host;
  } catch {
    return "";
  }
}

/**
 * @notice Prompt text that names servers and env keys, never secret values.
 */
export function summarizeMcpForContext(
  servers: CardMcpServer[] | undefined,
): string {
  const safe = redactCardMcpServers(servers);
  if (safe.length === 0) return "";
  return safe
    .map((server) => {
      const env = server.env
        .map((item) =>
          item.secret ? `${item.key} (saved)` : item.value ? `${item.key}=${item.value}` : item.key,
        )
        .join(", ");
      const host = mcpEndpointHost(server.url);
      const where =
        server.transport === "http"
          ? host
            ? `https host ${host}`
            : "https"
          : `local command ${server.command || ""}`.trim();
      return `- ${server.name} [${where}${server.enabled ? "" : ", off"}]${env ? ` env: ${env}` : ""}`;
    })
    .join("\n");
}

function serverSlug(name: string, used: Set<string>): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "mcp";
  let slug = base;
  let n = 2;
  while (used.has(slug)) slug = `${base}-${n++}`;
  used.add(slug);
  return slug;
}

/**
 * @notice Owner-only Cursor/Claude config with environment values filled in.
 */
export function cursorMcpInstallConfig(servers: CardMcpServer[]): string {
  const used = new Set<string>();
  const mcpServers: Record<string, unknown> = {};
  for (const server of servers) {
    if (!server.enabled) continue;
    const key = serverSlug(server.name, used);
    if (server.transport === "stdio") {
      const env: Record<string, string> = {};
      for (const variable of server.env) env[variable.key] = variable.value;
      mcpServers[key] = {
        command: server.command,
        args: server.args || [],
        env,
      };
      continue;
    }
    try {
      const resolved = resolveMcpHttpRequest(server);
      mcpServers[key] = {
        url: resolved.url,
        headers: resolved.headers,
      };
    } catch {
      mcpServers[key] = { url: server.url || "" };
    }
  }
  return JSON.stringify({ mcpServers }, null, 2);
}

export function chatCallableServers(servers: CardMcpServer[] | undefined): CardMcpServer[] {
  return (servers || []).filter(
    (server) => server.enabled && server.transport === "http" && Boolean(server.url),
  );
}
