import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CardMcpServer } from "@/lib/types";
import {
  McpConfigError,
  cursorMcpInstallConfig,
  isBlockedHostname,
  isPrivateIp,
  normalizeMcpServers,
  redactCardMcpServers,
  redactSecrets,
  resolveMcpHttpRequest,
  summarizeMcpForContext,
} from "./mcp-config.ts";

function evmServer(overrides: Partial<CardMcpServer> = {}): CardMcpServer {
  return {
    id: "mcp-evm0001",
    name: "EVM",
    transport: "http",
    url: "https://mcp.example.com/mcp?key={{API_KEY}}",
    headers: [],
    env: [
      {
        id: "env-key0001",
        key: "API_KEY",
        value: "super-secret-value",
        secret: true,
        inject: "placeholder",
      },
      {
        id: "env-chain01",
        key: "CHAIN_ID",
        value: "1",
        secret: false,
        inject: "placeholder",
      },
    ],
    enabled: true,
    ...overrides,
  };
}

describe("MCP card configuration", () => {
  it("rejects local and private MCP addresses", () => {
    assert.equal(isPrivateIp("127.0.0.1"), true);
    assert.equal(isPrivateIp("10.1.2.3"), true);
    assert.equal(isPrivateIp("169.254.169.254"), true);
    assert.equal(isPrivateIp("::1"), true);
    assert.equal(isPrivateIp("8.8.8.8"), false);
    assert.equal(isBlockedHostname("localhost"), true);
    assert.equal(isBlockedHostname("metadata.google.internal"), true);
    assert.throws(
      () => normalizeMcpServers([evmServer({ url: "http://mcp.example.com/mcp" })]),
      McpConfigError,
    );
    assert.throws(
      () => normalizeMcpServers([evmServer({ url: "https://127.0.0.1/mcp" })]),
      McpConfigError,
    );
  });

  it("fills placeholders and sends selected env without putting secrets in the public view", () => {
    const servers = normalizeMcpServers([
      evmServer({
        env: [
          ...evmServer().env,
          {
            id: "env-bearer1",
            key: "TOKEN",
            value: "Bearer token-secret-value",
            secret: true,
            inject: "bearer",
          },
        ],
      }),
    ]);
    const resolved = resolveMcpHttpRequest(servers[0]);
    assert.equal(
      resolved.url,
      "https://mcp.example.com/mcp?key=super-secret-value",
    );
    assert.equal(resolved.headers.Authorization, "Bearer token-secret-value");

    const redacted = redactCardMcpServers(servers);
    assert.equal(redacted[0]?.env.find((item) => item.key === "API_KEY")?.value, "");
    assert.equal(redacted[0]?.env.find((item) => item.key === "CHAIN_ID")?.value, "1");
    assert.equal(redacted[0]?.url?.includes("super-secret-value"), false);
    assert.match(summarizeMcpForContext(servers), /API_KEY \(saved\)/);
    assert.equal(summarizeMcpForContext(servers).includes("super-secret-value"), false);
    assert.equal(
      redactSecrets("key super-secret-value ok", servers).includes("super-secret-value"),
      false,
    );
  });

  it("builds an install config that already contains the saved environment", () => {
    const config = cursorMcpInstallConfig([
      evmServer({
        transport: "stdio",
        url: undefined,
        command: "npx",
        args: ["-y", "evm-mcp"],
      }),
    ]);
    assert.match(config, /evm-mcp/);
    assert.match(config, /super-secret-value/);
    assert.match(config, /"CHAIN_ID": "1"/);
  });

  it("rejects duplicate environment names and shell commands", () => {
    assert.throws(
      () =>
        normalizeMcpServers([
          evmServer({
            env: [
              evmServer().env[0],
              { ...evmServer().env[0], id: "env-copy0001" },
            ],
          }),
        ]),
      /two values named API_KEY/,
    );
    assert.throws(
      () =>
        normalizeMcpServers([
          {
            ...evmServer(),
            transport: "stdio",
            command: "npx; rm -rf",
          },
        ]),
      McpConfigError,
    );
  });
});
