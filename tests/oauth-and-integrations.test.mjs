import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import zlib from "node:zlib";

/**
 * Builds a valid multi-file ZIP buffer (deflated method 8) using pure Node.js
 * so we test `extractTextFilesFromZip` and `/api/connectors/ai-import` end-to-end.
 */
function buildTestZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const rawBuf = Buffer.from(file.content, "utf8");
    const compressed = zlib.deflateRawSync(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed
    localHeader.writeUInt16LE(0x0008, 6); // Bit 3 set (streaming style)
    localHeader.writeUInt16LE(8, 8); // Deflate compression
    localHeader.writeUInt32LE(0, 14); // CRC placeholder (0 when bit 3 set)
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0008, 8);
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42); // Local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

async function waitForServer(baseUrl, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/auth/providers`);
      if (res.ok) return;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${baseUrl} did not become ready in time.`);
}

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }

  capture(res) {
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : [];
    for (const raw of setCookies) {
      const pair = raw.split(";")[0];
      const eq = pair.indexOf("=");
      if (eq > 0) {
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (v) this.cookies.set(k, v);
        else this.cookies.delete(k);
      }
    }
  }

  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
}

async function signInWithCredentials(baseUrl, email, password) {
  const jar = new CookieJar();
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
  jar.capture(csrfRes);
  const { csrfToken } = await csrfRes.json();

  const callbackRes = await fetch(`${baseUrl}/api/auth/callback/credentials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: jar.header(),
    },
    body: new URLSearchParams({
      csrfToken,
      email,
      password,
      json: "true",
    }),
    redirect: "manual",
  });
  jar.capture(callbackRes);
  return jar;
}

test("E2E: Google & GitHub NextAuth providers, AI ZIP skill/prompt import, and zero-setup recipient MCP access", async (t) => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tcs-e2e-"));
  const port = 3456;
  const baseUrl = `http://127.0.0.1:${port}`;

  const serverProc = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(port)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        TCS_DATA_DIR: tmpDataDir,
        NEXTAUTH_URL: baseUrl,
        NEXTAUTH_SECRET: "test-secret-for-nextauth-e2e-1234567890",
        GOOGLE_CLIENT_ID: "test-google-client-id",
        GOOGLE_CLIENT_SECRET: "test-google-client-secret",
        GITHUB_ID: "test-github-client-id",
        GITHUB_SECRET: "test-github-client-secret",
      },
      stdio: "pipe",
    },
  );

  t.after(() => {
    serverProc.kill("SIGTERM");
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  });

  await waitForServer(baseUrl);

  // 1. Verify NextAuth exposes Google, GitHub, and Credentials providers
  const providersRes = await fetch(`${baseUrl}/api/auth/providers`);
  assert.equal(providersRes.status, 200);
  const providers = await providersRes.json();
  assert.ok(providers.google, "Google OAuth provider should be registered");
  assert.ok(providers.github, "GitHub OAuth provider should be registered");
  assert.ok(providers.credentials, "Credentials provider should be registered");

  // 2. Verify /login and /signup bundles contain Google & GitHub OAuth buttons
  const loginHtml = await (await fetch(`${baseUrl}/login`)).text();
  const loginChunkUrls = Array.from(
    loginHtml.matchAll(/src="(\/_next\/static\/chunks\/[^"]+\.js)"/g),
  ).map((m) => m[1]);
  const loginBundles = (
    await Promise.all(
      loginChunkUrls.map((u) => fetch(`${baseUrl}${u}`).then((r) => r.text())),
    )
  ).join("\n");
  assert.match(loginBundles, /Continue with Google/);
  assert.match(loginBundles, /Continue with GitHub/);

  const signupHtml = await (await fetch(`${baseUrl}/signup`)).text();
  const signupChunkUrls = Array.from(
    signupHtml.matchAll(/src="(\/_next\/static\/chunks\/[^"]+\.js)"/g),
  ).map((m) => m[1]);
  const signupBundles = (
    await Promise.all(
      signupChunkUrls.map((u) => fetch(`${baseUrl}${u}`).then((r) => r.text())),
    )
  ).join("\n");
  assert.match(signupBundles, /Sign up with Google/);
  assert.match(signupBundles, /Sign up with GitHub/);

  // 3. Register Card Creator & Sign In
  const regCreator = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Alex Creator",
      email: "alex@acme.test",
      password: "password123",
      department: "Engineering",
      jobTitle: "Staff Engineer",
    }),
  });
  assert.equal(regCreator.status, 201);
  const creatorJar = await signInWithCredentials(
    baseUrl,
    "alex@acme.test",
    "password123",
  );

  // Verify post-login routes new user to /onboarding
  const postLoginNew = await fetch(
    `${baseUrl}/api/auth/post-login?next=%2Fask`,
    {
      headers: { Cookie: creatorJar.header() },
      redirect: "manual",
    },
  );
  assert.equal(postLoginNew.status, 307);
  assert.match(
    postLoginNew.headers.get("location") || "",
    /\/onboarding\?next=%2Fask/,
  );

  // 4. Upload a ZIP containing a Claude SKILL.md, Claude projects.json, and ChatGPT conversations.json
  const zipBuf = buildTestZipBuffer([
    {
      name: "security-audit/SKILL.md",
      content: `---\nname: smart-contract-audit\ndescription: Run our 3-step vault security review before any upgrade.\n---\n\n1. Check 3-of-5 multisig.\n2. Verify 48h timelock.\n3. Confirm isolated vault address.`,
    },
    {
      name: "projects.json",
      content: JSON.stringify([
        {
          name: "Core Protocol Project",
          prompt_template:
            "Always cite the exact Solidity contract path and never approve pooled vaults.",
        },
      ]),
    },
    {
      name: "conversations.json",
      content: JSON.stringify([
        {
          title: "ChatGPT Setup",
          mapping: {
            node1: {
              message: {
                content: {
                  content_type: "user_editable_context",
                  user_profile: "Staff Engineer owning Vault contracts",
                  user_instructions:
                    "Answer concisely with bulleted risk checks.",
                },
              },
            },
          },
        },
      ]),
    },
  ]);

  const form = new FormData();
  form.set("sourceTool", "claude");
  form.append(
    "files",
    new Blob([zipBuf], { type: "application/zip" }),
    "ai-export.zip",
  );

  const importRes = await fetch(`${baseUrl}/api/connectors/ai-import`, {
    method: "POST",
    headers: { Cookie: creatorJar.header() },
    body: form,
  });
  assert.equal(importRes.status, 200);
  const importJson = await importRes.json();
  assert.equal(importJson.bundle.skills.length, 1);
  assert.equal(importJson.bundle.skills[0].name, "smart-contract-audit");
  assert.equal(importJson.bundle.systemPrompts.length, 2);

  // 5. Publish Card with imported Skills & System Prompts
  const cardRes = await fetch(`${baseUrl}/api/cards`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: creatorJar.header(),
    },
    body: JSON.stringify({
      title: "Protocol Security Card",
      department: "Engineering",
      tagline: "Vault architecture, skills, and upgrade rules",
      summary: "Everything needed to review protocol changes.",
      outOfScope: "Ping Alex for emergency pauses.",
      concepts: [
        {
          name: "Vault Isolation",
          summary: "Each bank gets its own isolated vault.",
          details: "Deployed from audited factory.",
          relatedConceptNames: [],
        },
      ],
      rules: [
        {
          title: "Upgrade Gate",
          instruction: "Requires 3-of-5 multisig + 48h timelock.",
          conceptNames: ["Vault Isolation"],
        },
      ],
      exampleQuestions: [
        {
          question: "How are vault upgrades approved?",
          whyItMatters: "Compliance check",
          investigationHint: "Check Upgrade Gate",
          conceptNames: ["Vault Isolation"],
        },
      ],
      toolConnectors: [
        {
          toolKey: "github",
          name: "GitHub",
          requirement: "optional",
          resources: ["acme/vault-contracts"],
          whyNeeded: "Live contract repo",
        },
      ],
      skills: importJson.bundle.skills,
      systemPrompts: importJson.bundle.systemPrompts,
    }),
  });
  assert.equal(cardRes.status, 201);
  const { card } = await cardRes.json();
  assert.equal(card.skills.length, 1);
  assert.equal(card.systemPrompts.length, 2);

  // Verify profile never leaks raw connection objects or tokens
  const profRes = await fetch(`${baseUrl}/api/profile`, {
    headers: { Cookie: creatorJar.header() },
  });
  const profJson = await profRes.json();
  assert.equal(profJson.user.connections, undefined);
  assert.equal(profJson.user.githubToken, undefined);
  assert.ok(Array.isArray(profJson.user.connectionsStatus));

  // 6. Invite Recipient & Verify 1-Click Zero-Setup Activation + MCP Access
  const invCreateRes = await fetch(`${baseUrl}/api/invitations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: creatorJar.header(),
    },
    body: JSON.stringify({
      cardId: card.id,
      invitedEmail: "sam@acme.test",
      invitedName: "Sam Legal",
    }),
  });
  assert.equal(invCreateRes.status, 201);
  const { invitation } = await invCreateRes.json();

  // Register Sam
  await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Sam Legal",
      email: "sam@acme.test",
      password: "password123",
      department: "Legal",
    }),
  });
  const samJar = await signInWithCredentials(
    baseUrl,
    "sam@acme.test",
    "password123",
  );

  // Sam accepts invite in 1 click — status is the only lifecycle bit.
  const acceptRes = await fetch(
    `${baseUrl}/api/invitations/${invitation.token}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: samJar.header(),
      },
      body: JSON.stringify({ accept: true }),
    },
  );
  assert.equal(acceptRes.status, 200);
  const acceptJson = await acceptRes.json();
  assert.equal(acceptJson.invitation.status, "accepted");
  assert.equal(acceptJson.invitation.activated, undefined);

  // Sam fetches invite details -> gets personalMcpToken + creator's skills & prompts with zero setup!
  const invGet = await (
    await fetch(`${baseUrl}/api/invitations/${invitation.token}`, {
      headers: { Cookie: samJar.header() },
    })
  ).json();
  assert.ok(invGet.personalMcpToken);
  assert.equal(invGet.cardPreview.skillsCount, 1);
  assert.equal(invGet.cardPreview.systemPromptsCount, 2);

  // Sam calls MCP `get_card_skills_and_prompts` using only their MCP token -> receives Alex's skills & prompts!
  const mcpSkillsRes = await fetch(
    `${baseUrl}/api/mcp?token=${invGet.personalMcpToken}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_card_skills_and_prompts",
          arguments: { cardId: card.id },
        },
      }),
    },
  );
  assert.equal(mcpSkillsRes.status, 200);
  const mcpSkillsJson = await mcpSkillsRes.json();
  const payload = JSON.parse(mcpSkillsJson.result.content[0].text);
  assert.equal(payload.length, 1);
  assert.equal(payload[0].skills[0].name, "smart-contract-audit");
  assert.equal(payload[0].systemPrompts.length, 2);

  // Alex pushes a new Skill directly via MCP `save_skill_or_prompt_to_card` -> Sam immediately sees 2 skills!
  const creatorMcpToken = profJson.user.personalMcpToken;
  const mcpPushRes = await fetch(
    `${baseUrl}/api/mcp?token=${creatorMcpToken}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "save_skill_or_prompt_to_card",
          arguments: {
            itemType: "skill",
            nameOrTitle: "incident-triage",
            description: "Run incident triage checklist",
            content: "1. Check logs\n2. Notify #incidents",
            sourceTool: "claude",
            cardId: card.id,
          },
        },
      }),
    },
  );
  assert.equal(mcpPushRes.status, 200);

  const samCheckAfterPush = await fetch(
    `${baseUrl}/api/mcp?token=${invGet.personalMcpToken}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "get_card_skills_and_prompts",
          arguments: { cardId: card.id },
        },
      }),
    },
  );
  const afterPushPayload = JSON.parse(
    (await samCheckAfterPush.json()).result.content[0].text,
  );
  assert.equal(afterPushPayload[0].skills.length, 2);
});
