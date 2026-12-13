import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CardMcpServer } from "@/lib/types";
import { createMcpHttpClient } from "./mcp-client.ts";

const server: CardMcpServer = {
  id: "mcp-evm0001",
  name: "EVM",
  transport: "http",
  url: "https://mcp.example.com/mcp",
  headers: [],
  env: [
    {
      id: "env-key0001",
      key: "API_KEY",
      value: "super-secret-value",
      secret: true,
      inject: "header",
    },
  ],
  enabled: true,
};

function jsonResponse(body: unknown, status = 200, sessionId?: string): Response {
  const headers = new Headers({ "content-type": "application/json" });
  if (sessionId) headers.set("mcp-session-id", sessionId);
  return new Response(JSON.stringify(body), { status, headers });
}

describe("MCP HTTP client", () => {
  it("lists and calls tools on a public server and sends the saved environment", async () => {
    const calls: Array<{ url: string; headers: Headers; body: string }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        headers,
        body: String(init?.body || ""),
      });
      const payload = JSON.parse(String(init?.body || "{}")) as { method?: string; id?: number };
      if (payload.method === "initialize") {
        return jsonResponse(
          { jsonrpc: "2.0", id: payload.id, result: { protocolVersion: "2025-03-26" } },
          200,
          "session-1",
        );
      }
      if (payload.method === "notifications/initialized") {
        return new Response(null, { status: 202 });
      }
      if (payload.method === "tools/list") {
        return jsonResponse({
          jsonrpc: "2.0",
          id: payload.id,
          result: {
            tools: [
              {
                name: "get_balance",
                description: "Read an address balance",
                inputSchema: {
                  type: "object",
                  properties: { address: { type: "string" } },
                },
              },
            ],
          },
        });
      }
      return jsonResponse({
        jsonrpc: "2.0",
        id: payload.id,
        result: {
          content: [{ type: "text", text: "balance 1.5 ETH" }],
        },
      });
    };

    const client = createMcpHttpClient({
      server,
      fetchImpl,
      lookupImpl: async () => ["1.1.1.1"],
    });
    const tools = await client.listTools();
    assert.equal(tools[0]?.name, "get_balance");
    const result = await client.callTool("get_balance", { address: "0xabc" });
    assert.match(result, /1\.5 ETH/);
    assert.equal(calls[0]?.headers.get("api_key") || calls[0]?.headers.get("API_KEY"), "super-secret-value");
    assert.match(calls.at(-1)?.body || "", /0xabc/);
    assert.equal(calls.at(-1)?.headers.get("mcp-session-id"), "session-1");
  });

  it("does not call a server that resolves to a private address", async () => {
    let fetched = false;
    const client = createMcpHttpClient({
      server,
      fetchImpl: async () => {
        fetched = true;
        return jsonResponse({});
      },
      lookupImpl: async () => ["169.254.169.254"],
    });
    await assert.rejects(() => client.listTools(), /public https address/);
    assert.equal(fetched, false);
  });

  it("reads a tool result from an event stream", async () => {
    const fetchImpl: typeof fetch = async (_input, init) => {
      const payload = JSON.parse(String(init?.body || "{}")) as { method?: string; id?: number };
      if (payload.method === "initialize") {
        return jsonResponse({ jsonrpc: "2.0", id: payload.id, result: {} });
      }
      if (payload.method === "notifications/initialized") {
        return new Response(null, { status: 202 });
      }
      if (payload.method === "tools/list") {
        return jsonResponse({
          jsonrpc: "2.0",
          id: payload.id,
          result: { tools: [{ name: "lookup", description: "Lookup", inputSchema: { type: "object" } }] },
        });
      }
      return new Response(
        `event: message\ndata: ${JSON.stringify({
          jsonrpc: "2.0",
          id: payload.id,
          result: { content: [{ type: "text", text: "address ok" }] },
        })}\n\n`,
        { status: 200, headers: { "content-type": "text/event-stream" } },
      );
    };
    const client = createMcpHttpClient({
      server,
      fetchImpl,
      lookupImpl: async () => ["8.8.8.8"],
    });
    await client.listTools();
    assert.equal(await client.callTool("lookup", {}), "address ok");
  });
});
