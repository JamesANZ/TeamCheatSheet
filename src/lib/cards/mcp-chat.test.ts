import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CardMcpServer } from "@/lib/types";
import { mcpBehaviorPrompt } from "./mcp-chat.ts";

const server: CardMcpServer = {
  id: "mcp-evm0001",
  name: "EVM",
  transport: "http",
  url: "https://mcp.example.com/mcp",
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

describe("MCP chat prompt", () => {
  it("tells the model to call tools and leaves secrets out", () => {
    const prompt = mcpBehaviorPrompt({
      servers: [server],
      loaded: [
        {
          serverName: "EVM",
          toolName: "get_balance",
          description: "Read an address balance",
        },
      ],
      failures: [],
    });
    assert.match(prompt, /get_balance/);
    assert.match(prompt, /does not provide API keys/i);
    assert.match(prompt, /out-of-scope/i);
    assert.equal(prompt.includes("super-secret-value"), false);
  });

  it("says when the live server could not be reached", () => {
    const prompt = mcpBehaviorPrompt({
      servers: [server],
      loaded: [],
      failures: [{ serverName: "EVM", message: "Could not reach the MCP server." }],
    });
    assert.match(prompt, /could not be reached/);
    assert.match(prompt, /Do not invent the live result/);
  });
});